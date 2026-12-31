/* global chrome, document, window, getComputedStyle, XMLHttpRequest, UpdateCheck -- used in functions that run in the browser */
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
   assert.ok(built.length < source.length * .35, `${built.length} of ${source.length} bytes`);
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
         return new Response(JSON.stringify(url.startsWith('https://api.') ? { tag_name: tag } : { version: tag.slice(1) }));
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
   // the version from GitHub Pages, and its notes from the API
   assert.deepEqual(await requests(), [
      'https://shayorforyou.github.io/supernova-youtube/latest.json',
      'https://api.github.com/repos/ShayorForYou/supernova-youtube/releases/tags/v99.0.1',
   ]);

   const page = await browser.context.newPage(), pageLog = watchPage(page);
   await page.goto(browser.optionsUrl);
   const chip = page.locator('#update_chip');
   await chip.waitFor();
   assert.equal((await chip.locator('a').textContent()).trim(), '99.0.1 is available');
   assert.equal(await chip.locator('a').getAttribute('href'), 'https://github.com/ShayorForYou/supernova-youtube/releases/latest');
   assert.equal((await requests()).length, 2, 'the saved answer is used');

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

test('update check: the API of GitHub only when it is needed, and not again before its limit ends', async () => {
   const result = await browser.worker.evaluate(async () => {
      await UpdateCheck.check(); // the one of the pages opened before
      const realFetch = globalThis.fetch, installed = chrome.runtime.getManifest().version, out = {};
      let requests, answers;
      globalThis.fetch = async url => {
         const name = url.includes('api.github.com') ? 'api' : 'pages';
         requests.push(name);
         const [body, status = 200, headers = {}] = answers[name];
         return new Response(JSON.stringify(body), { status, headers });
      };
      const run = async (name, newAnswers) => {
         requests = [];
         answers = newAnswers;
         const now = Date.now();
         await UpdateCheck.check();
         const { update_check: saved } = await chrome.storage.local.get('update_check');
         out[name] = { requests, version: saved.version, minutes: Math.round((saved.nextCheckAt - now) / 60_000) };
      };
      const
         clear = () => chrome.storage.local.remove(['update_check', 'update_notes']),
         missing = [{}, 404],
         limit = [{}, 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.round(Date.now() / 1000) + 20 * 60) }];

      await clear();
      await run('nothing new', { pages: [{ version: installed }] });
      await run('new', { pages: [{ version: '99.1' }], api: [{ tag_name: 'v99.1', body: 'text' }] });
      out.notes = await UpdateCheck.notes('99.1');
      await run('notes are saved', { pages: [{ version: '99.1' }] });
      await run('no file', { pages: missing, api: [{ tag_name: 'v99.2' }] });
      await run('damaged file', { pages: [{ version: '<b>' }], api: [{ tag_name: 'v99.2' }] });

      await clear();
      await run('limit', { pages: missing, api: limit });
      await run('limit is remembered', { pages: missing });
      await run('new during the limit', { pages: [{ version: '99.3' }] });
      await clear();
      await run('limit for the notes', { pages: [{ version: '99.3' }], api: [{}, 429, { 'retry-after': '120' }] });

      await clear();
      globalThis.fetch = realFetch;
      return out;
   });
   const DAY = 24 * 60, version = await browser.worker.evaluate(() => chrome.runtime.getManifest().version);
   assert.deepEqual(result, {
      'nothing new': { requests: ['pages'], version, minutes: DAY },
      'new': { requests: ['pages', 'api'], version: '99.1', minutes: DAY },
      notes: 'text',
      'notes are saved': { requests: ['pages'], version: '99.1', minutes: DAY },
      'no file': { requests: ['pages', 'api'], version: '99.2', minutes: DAY },
      'damaged file': { requests: ['pages', 'api'], version: '99.2', minutes: DAY },
      'limit': { requests: ['pages', 'api'], version: undefined, minutes: 20 },
      'limit is remembered': { requests: ['pages'], version: undefined, minutes: 20 },
      'new during the limit': { requests: ['pages'], version: '99.3', minutes: DAY },
      'limit for the notes': { requests: ['pages', 'api'], version: '99.3', minutes: DAY },
   });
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

test('Playables are hidden on the home page only, and other sections stay', async () => {
   const check = async () => {
      const page = await browser.context.newPage();
      const log = watchPage(page);
      await page.goto('https://www.youtube.com/');
      await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'thumbs-hide')?.was_init);
      const visible = await page.evaluate(() => {
         const
            game = '<ytd-rich-item-renderer><ytd-mini-game-card-view-model>game</ytd-mini-game-card-view-model></ytd-rich-item-renderer>',
            video = '<ytd-rich-item-renderer><yt-lockup-view-model><a href="/watch?v=playables">video</a></yt-lockup-view-model></ytd-rich-item-renderer>',
            section = (id, content) => `<ytd-rich-section-renderer id="${id}"><div id="content"><ytd-rich-shelf-renderer>${content}</ytd-rich-shelf-renderer></div></ytd-rich-section-renderer>`;
         document.querySelector('ytd-page-manager').innerHTML =
            `<ytd-browse page-subtype="home">${section('games', game + game)}${section('link', '<a href="/playables">All</a>')}${section('videos', video)}<div id="grid">${video}</div></ytd-browse>`
            + `<ytd-browse page-subtype="playables"><div id="page">${game}</div></ytd-browse>`;
         const state = () => Object.fromEntries(['games', 'link', 'videos', 'grid', 'page']
            .map(id => [id, document.getElementById(id).getClientRects().length > 0 && document.getElementById(id).innerText.trim() != '']));
         const normal = state();
         document.body.classList.add('nova-thumbs-unhide'); // the button that shows the hidden
         return { normal, unhidden: state() };
      });
      assert.deepEqual(log.errors.filter(({ text }) => /UNCAUGHT|PLUGIN/.test(text)), []);
      await page.close();
      return visible;
   };
   const all = { games: true, link: true, videos: true, grid: true, page: true };

   await browser.setSettings({ 'thumbs-hide': true, thumbs_hide_shorts: false });
   assert.deepEqual(await check(), { normal: all, unhidden: all });

   await browser.setSettings({ 'thumbs-hide': true, thumbs_hide_shorts: false, thumbs_hide_playables: 'on' });
   assert.deepEqual(await check(), { normal: { ...all, games: false, link: false }, unhidden: all });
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

test('"Smooth mode" drops the layers of the button ripple, and the effects only if asked', async () => {
   const check = async settings => {
      await browser.setSettings(settings);
      const page = await browser.context.newPage();
      await page.goto('https://www.youtube.com/watch?v=test');
      await page.waitForLoadState('load');
      const result = await page.evaluate(async () => {
         const style = document.createElement('style');
         style.textContent = '.ripple { will-change: opacity; opacity: 0; }'
            + 'html { --yt-sys-color-baseline--base-background: rgb(15, 15, 15); }'
            + '.test-header { background: rgba(15, 15, 15, 0.8); backdrop-filter: blur(48px); }';
         document.head.append(style);
         document.body.insertAdjacentHTML('beforeend',
            '<yt-touch-feedback-shape><div class="ripple"></div></yt-touch-feedback-shape><div id="cinematics-container"></div>'
            + '<div id="frosted-glass" class="test-header"></div>');
         await new Promise(resolve => setTimeout(resolve, 500));
         const header = getComputedStyle(document.querySelector('.test-header'));
         return {
            header: [header.backgroundColor, header.backdropFilter],
            willChange: getComputedStyle(document.querySelector('.ripple')).willChange,
            glow: getComputedStyle(document.querySelector('#cinematics-container')).display,
         };
      });
      await page.close();
      return result;
   };
   // without the blur the header has to be solid, or the page shows through it
   const blurred = ['rgba(15, 15, 15, 0.8)', 'blur(48px)'], solid = ['rgb(15, 15, 15)', 'none'];
   assert.deepEqual(await check({ 'header-compact': true }), { header: blurred, willChange: 'opacity', glow: 'block' });
   assert.deepEqual(await check({ 'smooth-mode': true }), { header: blurred, willChange: 'auto', glow: 'block' });
   assert.deepEqual(await check({ 'smooth-mode': true, smooth_mode_effects: true }), { header: solid, willChange: 'auto', glow: 'none' });
});

// The player as far as the plugins need it. "duration": a video without a file
function addPlayer(page) {
   return page.evaluate(() => {
      const player = document.createElement('div');
      player.id = 'movie_player';
      player.className = 'ytp-autohide';
      player.style.cssText = 'position: fixed; left: 0; top: 0; width: 900px; height: 500px;';
      player.innerHTML = '<video></video><div class="ytp-chrome-bottom" style="position: absolute; bottom: 0; width: 100%; height: 50px">'
         + '<div class="ytp-progress-bar"></div><div class="ytp-chrome-controls"><div class="ytp-left-controls"><button class="ytp-play-button ytp-button"></button><div class="ytp-time-display"></div></div>'
         + '<div class="ytp-right-controls"><button class="ytp-subtitles-button ytp-button"></button></div></div></div>';
      const video = player.querySelector('video');
      Object.defineProperty(video, 'duration', { value: 100 });
      let time = 0;
      Object.defineProperty(video, 'currentTime', { get: () => time, set: value => { time = value; video.dispatchEvent(new Event('timeupdate')); } });
      Object.assign(player, { getVideoData: () => ({ video_id: 'test' }), isSubtitlesOn: () => true, getPlayerResponse: () => ({}), isMuted: () => false });
      document.body.append(player);
      window.movie_player = player;
   });
}

test('"Preload" asks the server for the next minutes, and never answers instead of it', async () => {
   // parts: type, size, data. 35 - the targets (15000, 15000, 60000 ms), 21 - the video
   const
      policy = [8, 152, 117, 16, 152, 117, 24, 224, 212, 3],
      video = Array.from({ length: 300 }, (_, i) => i % 251),
      videoPart = [21, 128 + 300 % 64, Math.floor(300 / 64), ...video],
      answer = [...videoPart, 35, policy.length, ...policy, ...videoPart],
      // field 1: { field 28: 2000 ms }, field 3: 7. And 9000 ms: far from the time of playback
      request = [10, 4, 224, 1, 208, 15, 24, 7],
      otherRequest = [10, 4, 224, 1, 168, 70, 24, 7],
      // the player is not known here: the targets are the chosen length, ms
      raisedTo = ms => [...videoPart, 35, 6 + 2 * ms.length, 8, ...ms, 16, ...ms, 24, 224, 212, 3, ...videoPart];

   const sent = [];
   const handler = route => {
      sent.push([...(route.request().postDataBuffer() || [])]);
      return route.fulfill({ contentType: 'application/vnd.yt-ump', body: Buffer.from(answer) });
   };
   await browser.context.route('https://www.youtube.com/videoplayback**', handler);

   const open = async settings => {
      await browser.setSettings({ 'auto-buffer': true, ...settings });
      const page = await browser.context.newPage();
      await page.goto('https://www.youtube.com/watch?v=test');
      await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'auto-buffer')?.was_init);
      await addPlayer(page);
      await page.locator('.nova-preload-button').waitFor();
      return page;
   };
   // "ahead": sec loaded after the time of playback (0)
   const load = async (page, ahead, query = 'sabr=1', body = request) => {
      sent.length = 0;
      const result = await page.evaluate(async ({ ahead, query, request }) => {
         Object.defineProperty(document.querySelector('#movie_player video'), 'buffered', {
            configurable: true, value: { length: ahead ? 1 : 0, start: () => 0, end: () => ahead },
         });
         const response = await fetch(new Request('/videoplayback?' + query, { method: 'POST', body: new Uint8Array(request) }));
         return { url: response.url, data: [...new Uint8Array(await response.arrayBuffer())] };
      }, { ahead, query, request: body });
      assert.ok(result.url.endsWith('/videoplayback?' + query));
      return { data: result.data, sent: sent[0] };
   };
   const minute = [224, 212, 3]; // 60000

   let page = await open({ auto_buffer_min: 1 });
   assert.deepEqual(await load(page, 0), { data: raisedTo(minute), sent: request }, 'nothing is loaded: the request is not changed');
   assert.deepEqual(await load(page, 50), { data: raisedTo(minute), sent: [10, 5, 224, 1, 192, 184, 2, 24, 7] }, 'asks from 40 sec');
   // the player tells what it has loaded: sound (251) 0-90 sec, picture in two qualities (398, 399) 0-30 and 30-80
   const
      range = (format, start, duration) => [26, 3 + 3 + 3 + 2 - 1 + 1, 10, 3, 8, ...format, 16, ...start, 24, ...duration],
      ranges = [
         ...range([251, 1], [128, 0], [144, 191, 5]),
         ...range([142, 3], [128, 0], [176, 234, 1]),
         ...range([143, 3], [176, 234, 1], [208, 134, 3]),
      ].map(Number);
   for (let pos = 0; pos < ranges.length; pos += 2 + ranges[pos + 1]) ranges[pos + 1] = ranges.indexOf(26, pos + 2) > 0 ? ranges.indexOf(26, pos + 2) - pos - 2 : ranges.length - pos - 2;
   assert.deepEqual((await load(page, 20, 'sabr=1', [...request, ...ranges])).sent, [10, 5, 224, 1, 240, 162, 4, 24, 7, ...ranges], 'asks from 70 sec');
   assert.deepEqual(await load(page, 61, 'sabr=1', otherRequest), { data: raisedTo(minute), sent: otherRequest }, 'the next video, loaded in advance');
   assert.deepEqual(await load(page, 61, 'itag=18'), { data: answer, sent: request }, 'another kind of request');

   // another length: works at once, and is kept for the next video
   await page.locator('.nova-preload-button').hover();
   await page.locator('.nova-preload-button li', { hasText: 'To the end' }).click();
   assert.deepEqual((await load(page, 61)).data, raisedTo([128, 184, 153, 41]), 'a day');
   await page.close();
   page = await open({ auto_buffer_min: 1 });
   assert.equal(await page.locator('.nova-preload-button-length').textContent(), 'to the end');

   const input = page.locator('.nova-preload-button input');
   await page.locator('.nova-preload-button').hover();
   await input.fill('3');
   await input.press('Enter');
   assert.equal(await page.locator('.nova-preload-button-length').textContent(), '3 min');

   // off: nothing is touched
   await page.locator('.nova-preload-button-toggle').click();
   assert.deepEqual(await load(page, 16), { data: answer, sent: request });

   // an ad: nothing is touched, also when it is on
   await page.locator('.nova-preload-button-toggle').click();
   await page.evaluate(() => document.querySelector('#movie_player').classList.add('ad-showing'));
   assert.deepEqual(await load(page, 16), { data: answer, sent: request });
   await page.close();
   await browser.context.unroute('https://www.youtube.com/videoplayback**', handler);
});

test('"Preload" steers the player from its start, and leaves half of its requests for the user', async () => {
   await browser.setSettings({ 'auto-buffer': true });
   const answer = [35, 3, 8, 152, 117];
   const videoHandler = route => route.fulfill({ body: Buffer.from(answer) });
   const playerHandler = async route => {
      await new Promise(resolve => setTimeout(resolve, 300)); // the settings come before it
      return route.fulfill({
         contentType: 'text/javascript',
         body: 'window._yt_player = { a: class { constructor() { this.x = 1; } }, b: class { constructor() { var b = 0; this.q=20971520;this.a=8388608;this.w=120;this.o=b; } } }; var $r;$r=function(s){ return { noreadahead:1, sound: s.a, bytes: s.q }; }; window.askNext = $r;',
      });
   };
   // the page is loading while its scripts run: as on YouTube
   const pageHandler = route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><body><script src="/s/player/0/player.vflset/en_US/base.js"></script>
         <script>
            const settings = new _yt_player.b(), read = () => [settings.w, settings.q];
            const before = read();
            settings.q = 104857600;
            window.result = { state: document.readyState, before, after: read(), other: new _yt_player.a().x };
            const request = () => fetch(new Request('/videoplayback?sabr=1', { method: 'POST', body: new Uint8Array([10, 0]) })).then(r => r.arrayBuffer()).then(data => [...new Uint8Array(data)]);
            window.first = request();
            window.usedUp = (async () => {
               await window.first;
               // all in one period of 10 sec
               const left = 10_000 - Date.now() % 10_000;
               if (left < 3000) await new Promise(resolve => setTimeout(resolve, left + 50));
               for (let i = 0; i < 10; i++) await request();
               const ten = settings.w;
               await new Promise(resolve => setTimeout(resolve, 10_050 - Date.now() % 10_000));
               const asked = window.askNext(settings), given = [settings.a, settings.q];
               return { ten, next: settings.w, asked: [asked.sound, asked.bytes], given };
            })();
         </script></body>`,
   });
   await browser.context.route('https://www.youtube.com/watch?v=early', pageHandler);
   await browser.context.route('https://www.youtube.com/s/player/**', playerHandler);
   await browser.context.route('https://www.youtube.com/videoplayback**', videoHandler);
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=early');
   const MB = 1024 * 1024;
   assert.deepEqual(await page.evaluate(() => window.result), {
      state: 'loading', before: [300, 90 * MB], after: [300, 100 * MB], other: 1,
   });
   assert.deepEqual(await page.evaluate(() => window.first), [35, 5, 8, 128, 184, 153, 41]);
   const { ten, next, asked, given } = await page.evaluate(() => window.usedUp);
   assert.deepEqual({ asked, given }, { asked: [500 * MB, 500 * MB], given: [8 * MB, 100 * MB] }, 'more is loaded than given to the browser');
   assert.deepEqual({ ten, next }, { ten: 15, next: 300 }, 'the target of the server for the rest of the period');
   await page.close();
   await browser.context.unroute('https://www.youtube.com/watch?v=early', pageHandler);
   await browser.context.unroute('https://www.youtube.com/s/player/**', playerHandler);
   await browser.context.unroute('https://www.youtube.com/videoplayback**', videoHandler);
});

test('a menu of the player stays open while the mouse goes to it, and closes after', async () => {
   await browser.setSettings({ 'auto-buffer': true });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   const menu = page.locator('.nova-preload-button .nova-player-menu');
   await page.locator('.nova-preload-button-toggle').hover();
   await menu.waitFor();
   await page.mouse.move(700, 100); // outside of both for a moment
   await page.waitForTimeout(300);
   assert.ok(await menu.isVisible());
   await menu.locator('li', { hasText: '2 min' }).hover();
   await page.waitForTimeout(1000);
   assert.ok(await menu.isVisible(), 'the mouse came to the menu in time');
   await page.mouse.move(700, 100);
   await menu.waitFor({ state: 'hidden' });
   // a click outside closes it at once
   await page.locator('.nova-preload-button-toggle').hover();
   await page.mouse.move(700, 100);
   await page.mouse.down();
   assert.equal(await menu.isVisible(), false);
   await page.close();
});

test('the buttons of the player tell what they do, also those with a menu', async () => {
   await browser.setSettings({ 'player-loop': true, 'auto-buffer': true });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   const hint = page.locator('#nova-player-hint.show');

   await page.locator('.nova-preload-button').hover();
   assert.match(await page.locator('.nova-preload-button .nova-player-menu').innerText(), /^Loads the video ahead/);
   await page.locator('.nova-preload-button-toggle').click();
   await page.mouse.move(400, 100);
   await page.locator('.nova-preload-button .nova-player-menu').waitFor({ state: 'hidden' }); // the click does not keep it open
   await page.locator('.nova-right-custom-button:not(.nova-preload-button)').hover();
   assert.equal(await hint.textContent(), 'Repeat the video');
   const box = await hint.boundingBox();
   assert.ok(box.x >= 0 && box.y >= 0, 'inside the player');
   await page.mouse.move(400, 100);
   assert.equal(await hint.count(), 0);
   await page.close();
});

test('SponsorBlock marks the segments on the bar that stays while the controls are hidden', async () => {
   const handler = route => route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: [{ category: 'sponsor', actionType: 'skip', segment: [10, 30] }, { category: 'intro', actionType: 'skip', segment: [50, 55] }],
   });
   await browser.context.route('https://sponsor.ajay.app/**', handler);
   await browser.setSettings({ 'sponsor-block': true, 'player-float-progress-bar': true, sponsor_block_category: ['sponsor', 'intro'] });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   await page.waitForSelector('#nova-player-float-progress-bar', { state: 'attached' });
   await page.evaluate(() => document.querySelector('video').dispatchEvent(new Event('loadeddata')));
   await page.waitForSelector('#nova-player-float-progress-bar .nova-sponsorblock-seekbar', { state: 'attached' });
   const marks = await page.$$eval('#nova-player-float-progress-bar .nova-sponsorblock-seekbar > span',
      list => list.map(el => [el.style.left, el.style.width, getComputedStyle(el).visibility]));
   assert.deepEqual(marks, [['10%', '20%', 'visible'], ['50%', '5%', 'visible']]);
   await browser.context.unroute('https://sponsor.ajay.app/**', handler);
   await page.close();
});

test('Float progress bar is hidden while YouTube shows its own bar for a seek', async () => {
   for (const settings of [{}, { 'player-control-autohide': true, player_control_autohide_container: 'player' }, { 'player-control-autohide': true, player_control_autohide_container: 'control' }]) {
      await browser.setSettings({ 'player-float-progress-bar': true, ...settings });
      const page = await browser.context.newPage();
      await page.goto('https://www.youtube.com/watch?v=test');
      await addPlayer(page);
      await page.evaluate(() => {
         const player = document.getElementById('movie_player');
         if (!player.querySelector(':scope > .ytp-chrome-bottom')) {
            player.insertAdjacentHTML('beforeend', '<div class="ytp-chrome-bottom"></div>');
         }
         player.classList.add('ytp-autohide');
      });
      const isVisibility = value => page.waitForFunction(
         value => (el => el && getComputedStyle(el).visibility == value)(document.getElementById('nova-player-float-progress-bar')), value, { timeout: 5000 });
      const setSeek = on => page.evaluate(on => document.getElementById('movie_player').classList.toggle('ytp-unified-seek-active', on), on);
      await isVisibility('visible');
      await setSeek(true);
      await isVisibility('hidden');
      await setSeek(false);
      await isVisibility('visible');
      await page.close();
   }
});

test('Pinned player: a seek shows only the float bar', async () => {
   await browser.setSettings({ 'player-float-progress-bar': true, 'player-pin-scroll': true, player_float_scroll_size_ratio: 2.5, player_float_scroll_position: 'top-right' });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   await page.waitForSelector('#nova-player-float-progress-bar', { state: 'attached' });
   const result = await page.evaluate(async () => {
      const player = document.getElementById('movie_player');
      const bar = document.getElementById('nova-player-float-progress-bar');
      if (!player.querySelector(':scope > .ytp-chrome-bottom')) player.insertAdjacentHTML('beforeend', '<div class="ytp-chrome-bottom"></div>');
      const bottom = player.querySelector(':scope > .ytp-chrome-bottom');
      const look = () => [getComputedStyle(bar).visibility, getComputedStyle(bottom).opacity];
      const out = {};
      player.classList.remove('ytp-autohide');
      player.classList.add('nova-player-pin', 'paused-mode');
      out.paused = look();
      player.classList.add('ytp-unified-seek-active');
      out.seek = look();
      bar.style.display = 'none';
      out.live = look();
      return out;
   });
   assert.deepEqual(result, { paused: ['hidden', '1'], seek: ['visible', '0'], live: ['hidden', '1'] });
   await page.close();
});

test('Pinned player: end cards and other overlays are hidden only while pinned', async () => {
   await browser.setSettings({ 'player-pin-scroll': true, player_float_scroll_size_ratio: 2.5, player_float_scroll_position: 'top-right' });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   await page.evaluate(() => {
      const player = document.getElementById('movie_player');
      const add = className => player.insertAdjacentHTML('beforeend', `<div data-overlay="${className}" class="${className}"></div>`);
      ['ytp-ce-element ytp-ce-video', 'html5-endscreen ytp-player-content videowall-endscreen', 'ytp-cards-teaser', 'iv-branding', 'ytp-paid-content-overlay', 'ytp-suggested-action']
         .forEach(className => add(className));
      add('ytp-autonav-endscreen-countdown-overlay');
      add('ytp-ad-skip-button');
      // the plugin pins the player when its usual place is scrolled out of the window
      const video = player.querySelector('video');
      Object.defineProperty(video, 'videoWidth', { value: 1280 });
      Object.defineProperty(video, 'videoHeight', { value: 720 });
      video.dispatchEvent(new Event('play')); // the core remembers the video by its events
      if (!document.getElementById('ytd-player')) {
         const place = document.createElement('div');
         place.id = 'ytd-player';
         place.style.cssText = 'height: 400px; width: 600px';
         player.before(place);
         place.append(player);
      }
      document.body.insertAdjacentHTML('beforeend', '<div style="height: 5000px"></div>');
   });
   const shown = () => page.evaluate(() => [...document.querySelectorAll('[data-overlay]')]
      .filter(el => getComputedStyle(el).display != 'none').map(el => el.dataset.overlay));
   assert.equal((await shown()).length, 8);

   await page.evaluate(() => window.scrollTo(0, 3000));
   await page.waitForSelector('#movie_player.nova-player-pin .nova-player-pin-unpin-btn', { state: 'attached', timeout: 5000 });
   assert.deepEqual(await shown(), ['ytp-autonav-endscreen-countdown-overlay', 'ytp-ad-skip-button']);

   await page.evaluate(() => window.scrollTo(0, 0));
   await page.waitForSelector('#movie_player:not(.nova-player-pin)', { state: 'attached' });
   assert.equal((await shown()).length, 8);
   await page.close();
});

for (const [name, settings, color] of [
   ['the subtitles of YouTube', {}, 'white'],
   ['"Custom subtitle" in its own style', { subtitle: true, subtitle_langs: ['en'], subtitle_color: '#00ff00' }, 'green'],
]) test(`Popup player: a copy of the video with ${name} replaces it, and follows it`, async () => {
   const handler = route => route.fulfill({ json: { events: [{ tStartMs: 0, dDurationMs: 50_000, segs: [{ utf8: 'MMMMMM' }] }] } });
   await browser.context.route('https://www.youtube.com/api/timedtext**', handler);
   await browser.setSettings({ 'player-pip-subtitles': true, ...settings });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await page.waitForFunction(() => window.nova_plugins?.find(plugin => plugin.id == 'player-pip-subtitles')?.was_init);
   await addPlayer(page);
   await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      Object.assign(canvas, { width: 640, height: 360 });
      const ctx = canvas.getContext('2d');
      let count = 0;
      setInterval(() => { // blue, never the white of the text
         ctx.fillStyle = count++ % 2 ? '#0000ff' : '#0000f0';
         ctx.fillRect(0, 0, 640, 360);
      }, 40);
      const video = window.player = document.querySelector('#movie_player video');
      video.muted = true;
      video.srcObject = canvas.captureStream();
      window.subtitles = true;
      window.movie_player.isSubtitlesOn = () => window.subtitles;
      await video.play();
      document.addEventListener('keydown', () => video.requestPictureInPicture(), { once: true });
   });
   const inPopup = name => page.waitForFunction(name => {
      const popup = document.pictureInPictureElement;
      return name == (!popup ? 'nothing' : popup === window.player ? 'video' : 'copy');
   }, name, { timeout: 5000 });
   const hasText = isExpected => page.waitForFunction(([isExpected, color]) => {
      const ctx = Object.assign(document.createElement('canvas'), { width: 640, height: 360 }).getContext('2d');
      ctx.drawImage(document.pictureInPictureElement, 0, 0, 640, 360);
      const { data } = ctx.getImageData(0, 180, 640, 180);
      const isText = { white: (r, g) => r > 200 && g > 200, green: (r, g) => r < 80 && g > 200 }[color];
      let count = 0;
      for (let i = 0; i < data.length; i += 4) if (isText(data[i], data[i + 1])) count++;
      return isExpected == count > 50;
   }, [isExpected, color], { timeout: 5000 });

   await page.keyboard.press('F9');
   await inPopup('video'); // no subtitles yet: nothing to copy for

   await page.evaluate(() => new Promise(resolve => {
      const request = new XMLHttpRequest();
      request.open('GET', '/api/timedtext?v=test&lang=en&fmt=json3', true);
      request.onloadend = resolve;
      request.send();
   }));
   await inPopup('copy');
   await hasText(true);
   const isCovered = () => page.evaluate(() => getComputedStyle(window.movie_player, '::before').content != 'none');
   assert.equal(await isCovered(), true, 'the picture is only in the popup');

   // the buttons of the popup work with the copy
   await page.evaluate(() => document.pictureInPictureElement.pause());
   await page.waitForFunction(() => window.player.paused, null, { timeout: 5000 });
   await page.evaluate(() => document.pictureInPictureElement.play());
   await page.waitForFunction(() => !window.player.paused, null, { timeout: 5000 });

   await page.evaluate(() => {
      window.subtitles = false;
      document.querySelector('.ytp-subtitles-button').setAttribute('aria-pressed', 'false'); // as the player does
   });
   await hasText(false);

   await page.evaluate(() => document.exitPictureInPicture());
   await inPopup('nothing');
   await page.waitForFunction(() => document.querySelectorAll('video').length == 1, null, { timeout: 5000 });
   assert.equal(await isCovered(), false);
   await browser.context.unroute('https://www.youtube.com/api/timedtext**', handler);
   await page.close();
});

test('"Custom subtitle": codes of subtitle files are not shown, other text in brackets is', async () => {
   const cases = [
      ['<b>So how does the sound get out?</b>', 'So how does the sound get out?'],
      ['<i>one</i> <u>two</U> < b >three</ b>', 'one two three'],
      ['<b>two\nrows</b>', 'two\nrows'],
      ['<font color="#ff0000" size=2>red</font><span style="x">!</span>', 'red!'],
      ['one<br>two<br/>three', 'one\ntwo\nthree'],
      ['<v Bob>Hi</v> <c.yellow.bg_blue>there</c> <00:00:01.500>now', 'Hi there now'],
      ['{\\an8}{\\i1}top{\\i0}', 'top'],
      ['Tom &amp; Jerry&nbsp;it&#39;s &quot;5 &lt; 6&quot; &#x41;', 'Tom & Jerry it\'s "5 < 6" A'],
      ['&lt;b&gt; &amp;lt; &#99999999; &copyright', '<b> &lt; &#99999999; &copyright'],
      ['<laughs> I <3 you, a < b and c > d {x} <I think so>', '<laughs> I <3 you, a < b and c > d {x} <I think so>'],
      ['<b></b>', ''],
   ];
   const handler = route => route.fulfill({ json: { events: cases.map(([utf8], i) => ({ tStartMs: i * 5000, dDurationMs: 5000, segs: utf8.match(/^.|[^]+/g).map(utf8 => ({ utf8 })) })) } });
   await browser.context.route('https://www.youtube.com/api/timedtext**', handler);
   await browser.setSettings({ subtitle: true, subtitle_langs: ['en'] });
   const page = await browser.context.newPage();
   await page.goto('https://www.youtube.com/watch?v=test');
   await addPlayer(page);
   await page.waitForSelector('#nova-subtitle-wrapper', { state: 'attached' });
   await page.evaluate(() => new Promise(resolve => {
      const request = new XMLHttpRequest();
      request.open('GET', '/api/timedtext?lang=en&fmt=json3', true);
      request.onloadend = resolve;
      request.send();
   }));
   await page.waitForSelector('.nova-subtitle-card', { state: 'attached' });
   const shown = [];
   for (let i = 0; i < cases.length; i++) {
      await page.evaluate(time => {
         const video = document.querySelector('video');
         video.currentTime = time;
         video.dispatchEvent(new Event('timeupdate'));
      }, i * 5 + 1);
      shown.push(await page.locator('.nova-subtitle-lines').textContent());
   }
   assert.deepEqual(shown, cases.map(([, text]) => text));
   await browser.context.unroute('https://www.youtube.com/api/timedtext**', handler);
   await page.close();
});

test('"Custom subtitle": the text is safe, is dragged, and its place is remembered', async () => {
   const events = [
      { tStartMs: 0, dDurationMs: 5000, segs: [{ utf8: 'first' }, { utf8: ' line' }] },
      { tStartMs: 5000, dDurationMs: 5000, segs: [{ utf8: '<img src=x onerror="window.hacked = 1"> (music)' }] },
   ];
   const handler = route => route.fulfill({ json: { events } });
   await browser.context.route('https://www.youtube.com/api/timedtext**', handler);
   await browser.setSettings({ subtitle: true, subtitle_draggable: true, subtitle_langs: ['en'] });

   const open = async () => {
      const page = await browser.context.newPage();
      await page.goto('https://www.youtube.com/watch?v=test');
      await addPlayer(page);
      await page.waitForSelector('#nova-subtitle-wrapper', { state: 'attached' });
      await page.evaluate(() => new Promise(resolve => {
         const request = new XMLHttpRequest();
         request.open('GET', '/api/timedtext?lang=en&fmt=json3', true);
         request.onloadend = resolve;
         request.send();
      }));
      await page.waitForSelector('.nova-subtitle-card');
      return page;
   };
   const place = page => page.locator('.nova-subtitle-card').boundingBox();

   let page = await open();
   assert.equal(await page.locator('.nova-subtitle-lines').textContent(), 'first line');
   await page.evaluate(() => { document.querySelector('video').currentTime = 6; });
   assert.equal(await page.locator('.nova-subtitle-lines').textContent(), '<img src=x onerror="window.hacked = 1"> (music)');
   assert.equal(await page.locator('.nova-subtitle-lines img').count(), 0);
   assert.equal(await page.locator('.nova-subtitle-lines i.note').textContent(), '(music)');
   await page.evaluate(() => { document.querySelector('video').currentTime = 1; });

   const before = await place(page);
   await page.mouse.move(before.x + 20, before.y + 10);
   await page.mouse.down();
   await page.mouse.move(before.x - 180, before.y - 290, { steps: 5 });
   await page.mouse.up();
   const moved = await place(page);
   assert.ok(Math.abs(moved.x - before.x + 200) < 3 && Math.abs(moved.y - before.y + 300) < 3, JSON.stringify({ before, moved }));
   await page.close();

   page = await open();
   const again = await place(page);
   assert.ok(Math.abs(again.x - moved.x) < 3 && Math.abs(again.y - moved.y) < 3, 'the same place after a reload');

   // typing in the search does not reach the hotkeys
   await page.locator('.nova-subtitle-card').hover();
   await page.getByLabel('Show the whole text').click();
   await page.evaluate(() => document.addEventListener('keydown', () => window.gotKey = true));
   await page.locator('.nova-subtitle-search').pressSequentially('first');
   assert.equal(await page.locator('.nova-subtitle-row:visible').count(), 1);
   assert.equal(await page.evaluate(() => window.gotKey || window.hacked), undefined);
   await browser.context.unroute('https://www.youtube.com/api/timedtext**', handler);
   await page.close();
});
