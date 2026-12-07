/* global chrome, document, window, getComputedStyle -- used in functions that run in the browser */
// The built extension in Chromium. youtube.com is replaced by a fixture: no network is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { getPluginList } from '../../scripts/build.mjs';
import { ROOT, enablePlugins, launchWithExtension, watchPage } from '../helpers/browser.mjs';

const ENABLED = 'header-compact', DISABLED = 'video-rate';
let browser, plugins;

before(async () => {
   plugins = await getPluginList();
   browser = await launchWithExtension();
   const fixture = await readFile(path.join(ROOT, 'tests/fixtures/youtube.html'), 'utf8');
   await browser.context.route(url => url.protocol.startsWith('http'), route => route.abort());
   await browser.context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }));
});

after(() => browser?.close());

test('the service worker starts', () => {
   assert.match(browser.worker.url(), /^chrome-extension:\/\/\w+\/js\/background\.js$/);
});

test('the options page shows all plugins and saves the choice', async () => {
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto(browser.optionsUrl);

   const all = await enablePlugins(page, [ENABLED]);
   assert.equal(all.length, plugins.length);

   const settings = await browser.getSettings();
   assert.equal(settings[ENABLED], true);
   assert.ok(!settings[DISABLED]);
   assert.deepEqual(log.errors, []);
   await page.close();
});

test('the saved choice is shown again after reopening', async () => {
   const page = await browser.context.newPage();
   await page.goto(browser.optionsUrl);
   await page.waitForSelector('body:not(.preload)');
   assert.equal(await page.locator(`#plugins input[type=checkbox][name="${ENABLED}"]`).isChecked(), true);
   assert.equal(await page.locator(`#plugins input[type=checkbox][name="${DISABLED}"]`).isChecked(), false);
   await page.close();
});

test('on YouTube the enabled plugin runs, the disabled one does not', async () => {
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto('https://www.youtube.com/watch?v=test');
   await page.waitForFunction(() => window.nova_plugins?.some(plugin => plugin.was_init));

   const state = await page.evaluate(() => ({
      // eslint-disable-next-line no-undef -- global of the page
      currentPage: NOVA.currentPage,
      registered: window.nova_plugins.length,
      started: window.nova_plugins.filter(plugin => plugin.was_init).map(plugin => plugin.id),
      mastheadHeight: getComputedStyle(document.body).getPropertyValue('--ytd-masthead-height').trim(),
      extensionApi: typeof chrome?.storage, // the page must not get the extension API
   }));

   assert.equal(state.currentPage, 'watch');
   assert.equal(state.registered, plugins.length);
   assert.deepEqual(state.started, [ENABLED]);
   assert.equal(state.mastheadHeight, '36px'); // the plugin changed the page
   assert.equal(state.extensionApi, 'undefined');
   assert.deepEqual(log.errors, []);
   await page.close();
});

test('settings over the limit of the synced storage are kept locally', async () => {
   const big = { [ENABLED]: true, blocklist: 'x'.repeat(20_000) };

   await browser.worker.evaluate(settings => Storage.setParams(settings, 'sync'), big);
   const raw = await browser.worker.evaluate(async () => {
      const name = chrome.runtime.getManifest().short_name;
      return { sync: (await chrome.storage.sync.get(name))[name], local: (await chrome.storage.local.get(name))[name] };
   });
   assert.equal(raw.sync.__stored_in_local, true);
   assert.equal(raw.local.blocklist.length, 20_000);

   const read = await browser.worker.evaluate(() => new Promise(resolve => Storage.getParams(resolve, 'sync')));
   assert.equal(read.blocklist.length, 20_000);
   assert.equal(read[ENABLED], true);

   // and back
   await browser.worker.evaluate(settings => Storage.setParams(settings, 'sync'), { [ENABLED]: true });
   assert.deepEqual(await browser.worker.evaluate(() => new Promise(resolve => Storage.getParams(resolve, 'sync'))), { [ENABLED]: true });
});
