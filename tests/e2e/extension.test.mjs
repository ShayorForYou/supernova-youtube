/* global chrome, document, window, getComputedStyle, UpdateCheck -- used in functions that run in the browser */
// The built extension in Chromium. youtube.com is replaced by a fixture: no network is used.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PLUGINS_META, getPluginList, mainWorldScripts } from '../../scripts/build.mjs';
import { ROOT, enablePlugins, launchWithExtension, pageScriptsReady, watchPage } from '../helpers/browser.mjs';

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

test('the scripts of the page are small in the build', async () => {
   const
      dist = path.join(ROOT, 'dist/extension'),
      manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8')),
      total = async dir => (await Promise.all(mainWorldScripts(plugins).map(file => readFile(path.join(dir, file), 'utf8')))).join(''),
      [built, source] = [await total(dist), await total(ROOT)];

   // they are registered by the service worker, only for the enabled plugins
   assert.ok(manifest.content_scripts.every(script => script.world != 'MAIN'));
   assert.ok(manifest.permissions.includes('scripting'));
   assert.ok(built.length < source.length / 3, `${built.length} of ${source.length} bytes`);
   assert.ok(!/[^\x20-\x7e\n\t]/.test(built), 'only ASCII: one byte per character in memory');
   // the settings page does not load the plugins
   assert.ok(existsSync(path.join(dist, PLUGINS_META)));
});

test('after the first install only "video-codec" is on', async () => {
   const settings = await browser.worker.evaluate(async () => {
      for (let i = 0; i < 100; i++) { // written after the start of the service worker
         const name = chrome.runtime.getManifest().short_name;
         const saved = (await chrome.storage.sync.get(name))[name];
         if (saved) return saved;
         await new Promise(resolve => setTimeout(resolve, 50));
      }
   });
   assert.deepEqual(settings, { 'video-codec': true });
   assert.deepEqual(await pageScriptsReady(browser.worker), ['plugins/player/codec.js']);

   const page = await browser.context.newPage();
   await page.goto(browser.optionsUrl);
   await page.waitForSelector('body:not(.preload)');
   assert.deepEqual(await page.$$eval('#plugins li.item > .opt > input:checked', inputs => inputs.map(el => el.name)), ['video-codec']);
   await page.close();
});

test('nothing is loaded into the page while no plugin is enabled', async () => {
   await browser.setSettings({});
   assert.deepEqual(await pageScriptsReady(browser.worker), []);
   assert.deepEqual(await browser.worker.evaluate(() => chrome.scripting.getRegisteredContentScripts()), []);

   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await page.waitForLoadState('load');
   assert.equal(await page.evaluate(() => typeof window.nova_plugins), 'undefined');
   await page.close();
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

test('the settings page explains every plugin and is usable without a mouse', async () => {
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto(browser.optionsUrl);
   await page.waitForSelector('body:not(.preload)');

   const audit = await page.evaluate(() => {
      const ids = [...document.querySelectorAll('[id]')].map(el => el.id);
      return {
         withoutDescription: [...document.querySelectorAll('#plugins li.item')]
            .filter(item => !item.querySelector(':scope > .info > .desc')?.textContent.trim())
            .map(item => item.querySelector('input').id),
         duplicateIds: ids.filter((id, idx) => ids.indexOf(id) !== idx),
         withoutLabel: [...document.querySelectorAll('form :is(input, select, textarea)')]
            .filter(el => !el.labels?.length && !el.getAttribute('aria-label'))
            .map(el => el.id || el.name),
         brokenDescribedBy: [...document.querySelectorAll('[aria-describedby]')]
            .filter(el => !document.getElementById(el.getAttribute('aria-describedby')))
            .map(el => el.id),
         switches: document.querySelectorAll('#plugins li.item > .opt > input[role=switch]').length,
      };
   });
   assert.deepEqual(audit.withoutDescription, []);
   assert.deepEqual(audit.duplicateIds, []);
   assert.deepEqual(audit.withoutLabel, []);
   assert.deepEqual(audit.brokenDescribedBy, []);
   assert.equal(audit.switches, plugins.length);

   const visibleItems = () => page.locator('#plugins li.item:visible').count();

   // counters: one plugin was enabled by the test above
   assert.equal(await page.locator('#enabled_total').textContent(), '1');
   assert.match(await page.locator('#section-header .count').textContent(), /^1\/\d+$/);

   // what a plugin does: a note by default, a line under the title with "Details"
   const desc = page.locator('#plugins li.item .desc').first();
   assert.equal(await desc.isVisible(), false);
   await page.locator('#show_details').check({ force: true });
   assert.equal(await desc.isVisible(), true);
   await page.locator('#show_details').uncheck({ force: true });

   // search, from the keyboard
   await page.keyboard.press('/');
   await page.keyboard.type('sponsorblock');
   assert.equal(await visibleItems(), 1);
   assert.equal(await page.locator('#plugins mark').textContent(), 'SponsorBlock');
   assert.equal(await page.locator('#plugins .group:visible').count(), 1);

   await page.keyboard.type('zzzz');
   assert.equal(await visibleItems(), 0);
   assert.equal(await page.locator('.empty-state').isVisible(), true);

   await page.keyboard.press('Escape');
   assert.equal(await visibleItems(), plugins.length);

   // only enabled
   await page.locator('#filter_enabled').check({ force: true });
   assert.equal(await visibleItems(), 1);
   await page.locator('#filter_enabled').uncheck({ force: true });

   // fold a section
   const fold = page.locator('#section-comments h2 > button');
   await fold.focus();
   await page.keyboard.press('Enter');
   assert.equal(await fold.getAttribute('aria-expanded'), 'false');
   assert.equal(await page.locator('#section-comments li.item:visible').count(), 0);
   await page.keyboard.press('Enter');
   assert.equal(await fold.getAttribute('aria-expanded'), 'true');

   // map => section
   await page.locator('label[for=tab-map]').click();
   await page.locator('.appearance > [data-section=playlist]').click();
   assert.equal(await page.locator('#tab-plugins').isChecked(), true);
   assert.equal(await page.evaluate(() => document.activeElement.closest('.group')?.dataset.section), 'playlist');

   // a change is announced
   await page.locator('#plugins input[name="pages-clear"]').check({ force: true });
   assert.equal(await page.locator('#save_status').textContent(), 'Unsaved changes');
   assert.equal(await page.locator('#enabled_total').textContent(), '2');

   assert.deepEqual(log.errors, []);
   await page.close();
});

test('on YouTube the enabled plugin runs, the disabled one is not even loaded', async () => {
   assert.deepEqual(await pageScriptsReady(browser.worker), ['plugins/header/compact.js']);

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
   assert.equal(state.registered, 1);
   assert.deepEqual(state.started, [ENABLED]);
   assert.equal(state.mastheadHeight, '36px'); // the plugin changed the page
   assert.equal(state.extensionApi, 'undefined');
   assert.deepEqual(log.errors, []);
   await page.close();
});

test('after saving, a button reloads the open YouTube tabs', async () => {
   const youtube = await browser.context.newPage();
   await youtube.goto('https://www.youtube.com/watch?v=test');
   await youtube.waitForLoadState('load');
   await youtube.evaluate(() => window.nova_before_reload = true);

   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto(browser.optionsUrl);
   await page.waitForSelector('body:not(.preload)');
   const reload = page.locator('#reload_tabs');
   assert.equal(await reload.isVisible(), false);

   await page.locator('.toolbar button[type=submit]').click();
   await reload.waitFor();
   const reloaded = youtube.waitForEvent('load');
   await reload.click();
   await reloaded;
   assert.equal(await youtube.evaluate(() => window.nova_before_reload), undefined);
   await page.waitForFunction(() => /^Reloaded \d+ YouTube tabs?$/.test(document.getElementById('save_status').textContent));
   assert.equal(await reload.isVisible(), false);
   assert.deepEqual(log.errors, []);
   await page.close();
   await youtube.close();
});

test('the button in the top bar of YouTube opens the settings and can be hidden', async () => {
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto('https://www.youtube.com/watch?v=test');

   const button = page.locator('#masthead #end > #nova_settings_button');
   await button.waitFor();
   assert.equal(await button.getAttribute('aria-label'), 'Supernova settings');

   // the page redraws the bar: the button comes back
   await page.evaluate(() => document.querySelector('#nova_settings_button').remove());
   await button.waitFor();

   // an open settings page is brought forward instead of a new one (there is one from the first run)
   for (const open of browser.context.pages()) {
      if (open.url().startsWith('chrome-extension://')) await open.close();
   }
   const [options] = await Promise.all([browser.context.waitForEvent('page'), button.click()]);
   assert.match(options.url(), /^chrome-extension:\/\/\w+\/html\/options\.html/);
   await options.close();
   assert.deepEqual(log.errors, []);

   // hidden by the setting
   await browser.setSettings({ ...await browser.getSettings(), disable_setting_button: true });
   await page.reload();
   await page.waitForFunction(() => window.nova_plugins?.some(plugin => plugin.was_init));
   assert.equal(await button.count(), 0);
   await browser.setSettings({ [ENABLED]: true });
   await page.close();
});

test('a new release on GitHub: a dot on YouTube, a chip in the settings, one request a day', async () => {
   // GitHub is replaced in the service worker
   const release = tag => browser.worker.evaluate(async tag => {
      await UpdateCheck.check(); // the one of the pages opened before
      globalThis.requests = [];
      globalThis.fetch = async url => {
         globalThis.requests.push(url);
         if (!tag) throw new TypeError('Failed to fetch');
         return new Response(JSON.stringify({ tag_name: tag }));
      };
      await chrome.storage.local.remove('update_check');
   }, tag);
   const requests = () => browser.worker.evaluate(() => globalThis.requests);
   const stored = () => browser.worker.evaluate(async () => (await chrome.storage.local.get('update_check')).update_check);

   assert.deepEqual(
      await browser.worker.evaluate(() => [['2.0.10', '2.0.9'], ['3.0', '2.9.9'], ['2.0.1', '2.0.1'], ['2.0', '2.0.0'], ['1.9.9', '2.0.0']]
         .map(([a, b]) => UpdateCheck.isNewer(a, b))),
      [true, true, false, false, false]);

   const youtube = await browser.context.newPage(), log = watchPage(youtube);
   const button = youtube.locator('#nova_settings_button');

   // no network: nothing is shown, the next try is not at once
   await release(null);
   await youtube.goto('https://www.youtube.com/');
   await button.waitFor();
   await browser.worker.evaluate(() => UpdateCheck.check());
   assert.equal(await button.getAttribute('data-update'), null);
   assert.ok((await stored()).nextCheckAt > Date.now());

   await release('v99.0.1');
   await youtube.reload();
   await youtube.locator('#nova_settings_button[data-update]').waitFor();
   assert.equal(await button.getAttribute('aria-label'), 'Supernova settings: version 99.0.1 is available');
   assert.deepEqual(await requests(), ['https://api.github.com/repos/ShayorForYou/supernova-youtube/releases/latest']);

   const page = await browser.context.newPage(), pageLog = watchPage(page);
   await page.goto(browser.optionsUrl);
   const chip = page.locator('#update_chip');
   await chip.waitFor();
   assert.equal((await chip.locator('a').textContent()).trim(), '99.0.1 is available');
   assert.equal(await chip.locator('a').getAttribute('href'), 'https://github.com/ShayorForYou/supernova-youtube/releases/latest');
   assert.equal((await requests()).length, 1, 'the saved answer is used');

   // hidden for this version, on YouTube too, and shown for the next one
   await chip.locator('button').click();
   await chip.waitFor({ state: 'hidden' });
   await youtube.locator('#nova_settings_button:not([data-update])').waitFor();
   await browser.worker.evaluate(async () => {
      const { update_check } = await chrome.storage.local.get('update_check');
      await chrome.storage.local.set({ update_check: { ...update_check, version: '99.0.2' } });
   });
   await chip.waitFor();

   // turned off by the setting
   await browser.setSettings({ ...await browser.getSettings(), disable_update_check: true });
   await chip.waitFor({ state: 'hidden' });
   await release('v99.0.3');
   await page.reload();
   await page.waitForSelector('body:not(.preload)');
   assert.equal(await page.locator('#disable_update_check').isChecked(), true);
   assert.deepEqual(await requests(), []);

   // the installed version is the last one
   await release('v' + await browser.worker.evaluate(() => chrome.runtime.getManifest().version));
   await browser.setSettings({ [ENABLED]: true });
   await page.waitForFunction(async () => (await chrome.storage.local.get('update_check')).update_check?.version);
   assert.equal(await chip.isVisible(), false);

   assert.deepEqual([...log.errors, ...pageLog.errors], []);
   await page.close();
   await youtube.close();
});

test('what is new is marked after an update until it is seen, not after an install', async () => {
   const page = await browser.context.newPage(), log = watchPage(page);
   const chip = page.locator('#news_chip'), items = page.locator('#plugins li.item:visible');
   const open = async () => {
      await page.goto(browser.optionsUrl);
      await page.waitForSelector('body:not(.preload)');
   };
   await open();
   assert.equal(await chip.isVisible(), false, 'installed now');

   await browser.worker.evaluate(() => chrome.storage.local.remove('fresh_install')); // as an update does
   await page.evaluate(() => localStorage.removeItem('nova-news-seen'));
   await open();
   const all = await items.count(), tags = await page.locator('.info > em').count();
   assert.ok(tags > 0 && tags < all);

   await chip.locator('a').click();
   assert.equal(await items.count(), tags);
   await page.locator('input[type=search]').fill('sort'); // looks in all plugins
   assert.ok(await page.locator('#plugins li.item:not([data-news]):visible').count() > 0);
   await page.locator('#search_clear').click();
   assert.equal(await items.count(), all);

   await chip.locator('button').click();
   assert.equal(await chip.isVisible(), false);
   assert.equal(await page.locator('.info > em').count(), 0);
   await open();
   assert.equal(await chip.isVisible(), false);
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

test('the reverse playlist order changes only the playlist, and its button can be switched', async () => {
   await browser.setSettings({ 'playlist-reverse': true, playlist_reverse_auto_enabled: true });
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto('https://www.youtube.com/watch?v=b&list=PLtest');
   await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'playlist-reverse')?.was_init);

   await addPlaylist(page);
   const state = () => playlistState(page);
   const
      original = { order: 'a,b,c,d,message', index: [1, 1], next: ['c,c,a', 'd,d,'] },
      reversed = { order: 'd,c,b,a,message', index: [2, 2], next: ['a,a,c', 'd,d,'] },
      button = page.locator('#nova-playlist-reverse-btn');

   await button.waitFor({ state: 'attached' });
   assert.equal(await button.getAttribute('aria-pressed'), 'true');
   assert.deepEqual(await state(), reversed);

   await button.dispatchEvent('click');
   assert.equal(await button.getAttribute('aria-pressed'), 'false');
   assert.deepEqual(await state(), original);

   await button.dispatchEvent('click');
   assert.deepEqual(await state(), reversed);

   // YouTube builds its buttons again
   await page.evaluate(() => document.querySelector('#top-level-buttons-computed').replaceChildren());
   await button.waitFor({ state: 'attached' });

   assert.equal(await page.evaluate(() => window.pageDataSet), undefined, 'the data of the whole page is not set');

   // in a mix the button is shown, but does nothing
   const setMix = isInfinite => page.evaluate(isInfinite => {
      const manager = document.querySelector('yt-playlist-manager');
      manager.setPlaylistData({ ...manager.getPlaylistData(), isInfinite });
      document.dispatchEvent(new Event('yt-page-data-updated'));
   }, isInfinite);
   await setMix(true);
   await page.waitForFunction(() => document.querySelector('#nova-playlist-reverse-btn').ariaDisabled == 'true');
   assert.equal(await button.getAttribute('title'), 'Not available for mixes');
   assert.equal(await button.getAttribute('aria-pressed'), 'false');
   const { order } = await state();
   await button.dispatchEvent('click');
   assert.equal((await state()).order, order);

   await setMix(false);
   await page.waitForFunction(() => document.querySelector('#nova-playlist-reverse-btn').ariaDisabled == 'false');
   assert.equal(await button.getAttribute('title'), 'Reverse playlist order is ON');
   assert.deepEqual(log.errors.filter(({ text }) => /UNCAUGHT|PLUGIN/.test(text)), []);
   await page.close();
});

test('the playlist is sorted from the menu: by the page without a key, by the API with it, and the choice is kept', async () => {
   const day = { a: '03', b: '01', c: '04', d: '02' };
   let requests = 0;
   await browser.context.route('https://www.googleapis.com/youtube/v3/videos**', route => {
      requests++;
      return route.fulfill({
         headers: { 'access-control-allow-origin': '*' },
         json: { items: Object.entries(day).map(([id, day]) => ({ id, snippet: { publishedAt: `2020-01-${day}T00:00:00Z` } })) },
      });
   });
   const
      page = await browser.context.newPage(), log = watchPage(page),
      settings = { 'playlist-reverse': true, 'playlist-sort': true },
      order = async () => (await playlistState(page)).order,
      pressed = name => page.locator(`#nova-playlist-${name}-btn`).getAttribute('aria-pressed'),
      open = async url => {
         await page.goto(url);
         await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'playlist-sort')?.was_init);
         await addPlaylist(page);
         await page.locator('#nova-playlist-sort-btn').waitFor({ state: 'attached' });
      },
      choose = async label => {
         await page.locator('#nova-playlist-sort-btn').dispatchEvent('click');
         await page.locator('#nova-playlist-sort-menu button', { hasText: label }).click();
         await page.waitForFunction(() => document.querySelector('#nova-playlist-sort-btn').ariaBusy == 'false');
      };

   // a video without a playlist
   await browser.setSettings(settings);
   await page.goto('https://www.youtube.com/watch?v=b');
   await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'playlist-sort')?.was_init);

   await open('https://www.youtube.com/watch?v=b&list=PLtest');
   await page.waitForTimeout(300);
   assert.equal(await page.evaluate(() => window.playlistSetCount), undefined, 'not touched until an order is chosen');

   await choose('Title A to Z');
   assert.deepEqual(await playlistState(page), { order: 'd,b,a,c,message', index: [1, 1], next: ['a,a,d', 'd,d,'] });
   await choose('Title Z to A');
   assert.equal(await order(), 'c,a,b,d,message');
   await choose('Shortest first');
   assert.equal(await order(), 'c,b,d,a,message');
   await choose('Longest first');
   assert.equal(await order(), 'a,d,b,c,message');

   await page.locator('#nova-playlist-reverse-btn').dispatchEvent('click');
   assert.equal(await order(), 'd,c,b,a,message');
   assert.deepEqual([await pressed('reverse'), await pressed('sort')], ['true', 'false']);

   await choose('Newest first'); // no key: a message, nothing changes
   assert.equal(await order(), 'd,c,b,a,message');
   assert.equal(requests, 0);

   await browser.setSettings({ ...settings, 'user-api-key': 'AIzaSyTest' });
   await open('https://www.youtube.com/watch?v=b&list=PLtest');
   await choose('Newest first');
   assert.equal(await order(), 'c,a,d,b,message');
   await choose('Oldest first');
   assert.equal(await order(), 'b,d,a,c,message');
   assert.equal(requests, 1);

   await open('https://www.youtube.com/watch?v=b&list=PLtest');
   await page.waitForFunction(() => document.querySelector('yt-playlist-manager').getPlaylistData().contents[0].playlistPanelVideoRenderer.videoId == 'b');
   assert.equal(requests, 1, 'the dates are saved');

   await choose('Playlist order');
   assert.equal(await order(), 'a,b,c,d,message');
   assert.deepEqual(log.errors.filter(({ text }) => /UNCAUGHT|PLUGIN|playlist-sort/.test(text)), []);
   await page.close();
});

test('a playlist is not touched while the reverse order is off, and its autoplay can be turned off', async () => {
   await browser.setSettings({ 'playlist-reverse': true, 'playlist-toggle-autoplay': true, playlist_autoplay: false });
   const page = await browser.context.newPage();
   const log = watchPage(page);
   await page.goto('https://www.youtube.com/watch?v=b&list=PLtest');
   await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'playlist-reverse')?.was_init);
   await addPlaylist(page);
   await page.locator('#nova-playlist-reverse-btn').waitFor({ state: 'attached' });

   await page.waitForTimeout(300);
   assert.equal(await page.evaluate(() => window.playlistSetCount), undefined);
   assert.equal((await playlistState(page)).order, 'a,b,c,d,message');
   assert.equal(await page.evaluate(() => document.querySelector('yt-playlist-manager').polymerController.canAutoAdvance_), false);
   assert.deepEqual(log.errors.filter(({ text }) => /UNCAUGHT|PLUGIN/.test(text)), []);
   await page.close();
});

test('"Watch together" is hidden on the home page only, and other sections stay', async () => {
   const options = await browser.context.newPage();
   await browser.setSettings({ 'thumbs-hide': true, thumbs_hide_shorts: false });
   await options.goto(browser.optionsUrl);
   await options.waitForSelector('body:not(.preload)');
   const input = options.locator('[name="thumbs_hide_watch_together"]');
   assert.equal(await input.isChecked(), false, 'off by default');

   // [section => is visible]
   const check = async () => {
      const page = await browser.context.newPage();
      const log = watchPage(page);
      await page.goto('https://www.youtube.com/');
      await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'thumbs-hide')?.was_init);
      const visible = await page.evaluate(() => {
         const
            badge = live => `<badge-shape class="ytBadgeShapeHost ${live ? 'ytBadgeShapeThumbnailLive' : 'ytBadgeShapeThumbnailDefault'}">x</badge-shape>`,
            card = (stack, live) => `<ytd-rich-item-renderer><yt-lockup-view-model>${stack ? `<yt-collections-stack>${badge(live)}</yt-collections-stack>` : badge(live)}</yt-lockup-view-model></ytd-rich-item-renderer>`,
            section = (id, cards) => `<ytd-rich-section-renderer id="${id}"><div id="content"><ytd-rich-shelf-renderer><div id="contents">${cards}</div></ytd-rich-shelf-renderer></div></ytd-rich-section-renderer>`,
            station = card(true, true);
         document.querySelector('ytd-page-manager').innerHTML =
            `<ytd-browse page-subtype="home">${section('stations', station + station)}${section('live', card(false, true))}`
            + `${section('mixes', card(true, false))}${section('videos', card(false, false))}<div id="single">${station}</div></ytd-browse>`
            + `<ytd-browse page-subtype="channels">${section('channel', station)}</ytd-browse>`;
         const state = () => Object.fromEntries(['stations', 'live', 'mixes', 'videos', 'single', 'channel']
            .map(id => [id, document.getElementById(id).getClientRects().length > 0]));
         const normal = state();
         document.body.classList.add('nova-thumbs-unhide'); // the button that shows the hidden
         return { normal, unhidden: state() };
      });
      assert.deepEqual(log.errors.filter(({ text }) => /UNCAUGHT|PLUGIN/.test(text)), []);
      await page.close();
      return visible;
   };
   const all = { stations: true, live: true, mixes: true, videos: true, single: true, channel: true };

   assert.deepEqual(await check(), { normal: all, unhidden: all });

   await input.check({ force: true });
   await options.locator('.toolbar button[type=submit]').click();
   await options.waitForFunction(() => !document.querySelector('button[type=submit][disabled]'));
   await pageScriptsReady(browser.worker);
   assert.ok((await browser.getSettings()).thumbs_hide_watch_together);
   await options.close();

   assert.deepEqual(await check(), { normal: { ...all, stations: false }, unhidden: all });
});

// The parts of the watch page the playlist plugins work with
function addPlaylist(page) {
   return page.evaluate(() => {
      const
         video = (videoId, title, length) => ({ playlistPanelVideoRenderer: { videoId, title: { simpleText: title }, lengthText: { simpleText: length } } }),
         endpoint = videoId => ({ watchEndpoint: { videoId } }),
         watch = document.createElement('ytd-watch-flexy'),
         manager = document.createElement('yt-playlist-manager'),
         player = document.createElement('div');
      watch.innerHTML = '<div id="playlist"><div id="playlist-action-menu"><div id="top-level-buttons-computed"></div></div></div>';
      watch.updatePageData_ = () => window.pageDataSet = true;
      player.id = 'ytd-player';

      let playlist = {
         playlistId: 'PLtest',
         contents: [
            video('a', 'Part 10', '1:00:00'), video('b', 'Part 2', '9:59'), video('c', 'zebra', '0:30'), video('d', 'Alpha', '10:00'),
            { messageRenderer: {} },
         ],
         totalVideos: 4, currentIndex: 1, localCurrentIndex: 1,
      };
      manager.getPlaylistData = () => playlist;
      manager.setPlaylistData = data => {
         playlist = data;
         window.playlistSetCount = (window.playlistSetCount || 0) + 1;
         manager.dispatchEvent(new Event('yt-playlist-data-updated', { bubbles: true }));
      };
      manager.polymerController = {
         canAutoAdvance_: true,
         autoplayData: {
            sets: [
               { mode: 'NORMAL', autoplayVideo: endpoint('c'), nextButtonVideo: endpoint('c'), previousButtonVideo: endpoint('a') },
               { mode: 'SHUFFLE', autoplayVideo: endpoint('d'), nextButtonVideo: endpoint('d') },
            ],
         },
      };
      manager.setAutoplayRenderer = data => manager.polymerController.autoplayData = data;
      document.body.append(watch, manager, player);
      document.dispatchEvent(new Event('yt-page-data-updated'));
   });
}

function playlistState(page) {
   return page.evaluate(() => {
      const
         manager = document.querySelector('yt-playlist-manager'),
         { contents, currentIndex, localCurrentIndex } = manager.getPlaylistData(),
         id = endpoint => endpoint?.watchEndpoint.videoId;
      return {
         order: contents.map(item => item.playlistPanelVideoRenderer?.videoId || 'message').join(),
         index: [currentIndex, localCurrentIndex],
         next: manager.polymerController.autoplayData.sets.map(set => [id(set.autoplayVideo), id(set.nextButtonVideo), id(set.previousButtonVideo)].join()),
      };
   });
}
