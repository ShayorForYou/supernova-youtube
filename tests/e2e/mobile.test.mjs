/* global document, window, NOVA, openVideo, startPlayback, playTo, innerWidth, history -- used in functions that run in the browser */
// The mobile site (m.youtube.com) and the settings page on a phone. No network is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { ROOT, launchWithExtension, watchPage } from '../helpers/browser.mjs';

const ANDROID = 'Mozilla/5.0 (Android 15; Mobile; rv:152.0) Gecko/152.0 Firefox/152.0';
let browser;

before(async () => {
   browser = await launchWithExtension();
   // the settings of the first install are saved a moment after the start: they would replace those of a test
   while (!(await browser.getSettings())?.['video-codec']) await new Promise(resolve => setTimeout(resolve, 50));
   const fixture = await readFile(path.join(ROOT, 'tests/fixtures/youtube-mobile.html'), 'utf8');
   await browser.context.route(url => url.protocol.startsWith('http'), route => route.abort());
   await browser.context.route('https://m.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }));
   await browser.context.route('https://sponsor.ajay.app/**', route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: [{ category: 'sponsor', actionType: 'skip', segment: [10, 20] }],
   }));
});

after(() => browser?.close());

async function newPhonePage() {
   const
      page = await browser.context.newPage(),
      cdp = await browser.context.newCDPSession(page);
   await cdp.send('Emulation.setUserAgentOverride', { userAgent: ANDROID });
   await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
   await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
   return page;
}

test('mobile: SponsorBlock works in a video opened from the list', async () => {
   await browser.setSettings({ 'sponsor-block': true });
   const page = await newPhonePage();
   const log = watchPage(page);

   await page.goto('https://m.youtube.com/results?search_query=test');
   await page.waitForFunction(() => typeof NOVA == 'object' && NOVA.currentPage == 'results');
   assert.equal(await page.evaluate(() => window.nova_plugins.find(plugin => plugin.id == 'sponsor-block').was_init), undefined);

   await page.evaluate(() => openVideo('test'));
   assert.equal(await page.evaluate(() => NOVA.currentPage), 'watch');
   await page.evaluate(() => startPlayback(1)); // failed to decode
   await page.waitForTimeout(500);
   await page.evaluate(() => startPlayback());

   // the segment on the bar, then the skip
   await page.waitForFunction(() => {
      playTo(1);
      return Boolean(document.querySelector('.ytPlayerProgressBarProgressBar > #nova-sponsorblock-seekbar > span'));
   }, null, { polling: 100, timeout: 10_000 });
   assert.equal(await page.evaluate(() => playTo(12)), 20);

   // "Undo" is over the controls and takes the click. There is no hint about the Enter key
   const toast = page.locator('#player-container-id > #nova-sponsorblock-undo.show');
   await toast.waitFor();
   assert.equal(await toast.locator('.nova-sb-hint').isVisible(), false);
   await toast.locator('button').click();
   assert.equal(await page.evaluate(() => document.querySelector('#movie_player video').currentTime), 10);

   assert.deepEqual(log.errors, []);
   await page.close();
});

test('mobile: the button in the top bar is before the search and comes back', async () => {
   const page = await newPhonePage();
   await page.goto('https://m.youtube.com/');
   const button = page.locator('#nova_settings_button + .topbar-button-search-button');
   await button.waitFor();
   await page.evaluate(() => document.querySelector('#nova_settings_button').remove());
   await button.waitFor();
   await page.close();
});

test('mobile: the settings page fits a phone, and SponsorBlock is saved with its default categories', async () => {
   await browser.setSettings({});
   const page = await newPhonePage();
   const log = watchPage(page);
   await page.goto(browser.optionsUrl);
   await page.waitForSelector('body:not(.preload)');

   for (const tab of ['tab-map', 'tab-plugins', 'tab-other']) {
      await page.locator(`label[for=${tab}]`).click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${tab} is wider than the screen`);
   }
   await page.locator('label[for=tab-plugins]').click();

   // what does not work on the mobile site is hidden until it is asked for
   const desktopOnly = page.locator('#plugins li.item:has([name="video-volume"])');
   assert.equal(await desktopOnly.isVisible(), false);
   await page.locator('#show_desktop_chip').click();
   assert.equal(await desktopOnly.isVisible(), true);
   await page.locator('#show_desktop_chip').click();

   await page.locator('[name="sponsor-block"]').check({ force: true });
   await page.locator('.toolbar button[type=submit]').click();
   await page.locator('#reload_tabs').waitFor();
   const saved = await browser.getSettings();
   assert.equal(saved['sponsor-block'], true);
   assert.deepEqual(saved.sponsor_block_category, ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro']);

   // a default that was turned off stays off
   await browser.setSettings({ ...saved, sponsor_block_category: ['sponsor'] });
   await page.reload();
   await page.waitForSelector('body:not(.preload)');
   assert.deepEqual(await page.$$eval('#sponsor_block_category option:checked', options => options.map(el => el.value)), ['sponsor']);

   assert.deepEqual(log.errors, []);
   await page.close();
});

test('mobile: the button opens the settings in a panel, "Back" closes it and unsaved changes stay', async () => {
   await browser.setSettings({ 'video-codec': true });
   const page = await newPhonePage();
   const log = watchPage(page);
   await page.goto('https://m.youtube.com/');
   await page.goto('https://m.youtube.com/watch?v=test');
   const button = page.locator('#nova_settings_button');
   // the root of the panel is closed for the page: it is found by its frame
   const panel = () => page.frames().find(frame => frame.url().startsWith('chrome-extension:'));
   const open = async () => {
      await button.click();
      for (let i = 0; i < 100 && !panel(); i++) await page.waitForTimeout(50);
      await panel().waitForSelector('body:not(.preload)');
      await page.waitForTimeout(400); // it slides up
   };
   const closed = async () => {
      for (let i = 0; i < 40 && panel(); i++) await page.waitForTimeout(50);
      assert.equal(panel(), undefined);
   };
   await page.evaluate(() => {
      window.pops = 0;
      window.addEventListener('popstate', () => window.pops++);
   });

   // "Back" closes the panel. The site does not notice it
   await open();
   await page.evaluate(() => history.back());
   await closed();
   assert.equal(page.url(), 'https://m.youtube.com/watch?v=test');
   assert.equal(await page.evaluate(() => window.pops), 0);

   // Esc closes it. What was not saved is there again
   await open();
   const input = panel().locator('[name="sponsor-block"]');
   await input.check({ force: true });
   await page.keyboard.press('Escape');
   await page.waitForTimeout(300);
   assert.equal(page.url(), 'https://m.youtube.com/watch?v=test');
   await open();
   assert.equal(await input.isChecked(), true);

   // saved, then the page is reloaded with the new settings
   await panel().locator('.toolbar button[type=submit]').click();
   const reloaded = page.waitForEvent('load');
   await panel().locator('#reload_tabs').click();
   await reloaded;
   assert.equal((await browser.getSettings())['sponsor-block'], true);
   assert.equal(panel(), undefined);
   assert.equal(page.url(), 'https://m.youtube.com/watch?v=test');

   // the extra step of the panel is not left in the history
   await page.evaluate(() => history.back());
   await page.waitForURL('https://m.youtube.com/');

   assert.deepEqual(log.errors, []);
   await page.close();
});
