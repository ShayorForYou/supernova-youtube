/* global window -- used in functions that run in the browser */
// The built userscript (dist/supernova.user.js) and its settings page (dist/pages).
// The script manager is replaced by a small stand-in of its API (GM_*), youtube.com by a fixture: no network is used.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { getBuildInfo, getPluginList } from '../../scripts/build.mjs';
import { ROOT, watchPage } from '../helpers/browser.mjs';

const
   ENABLED = 'header-compact',
   MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

let browser, info, plugins, userscript, fixture;

before(async () => {
   [info, plugins, userscript, fixture] = await Promise.all([
      getBuildInfo(),
      getPluginList(),
      readFile(path.join(ROOT, 'dist/supernova.user.js'), 'utf8'),
      readFile(path.join(ROOT, 'tests/fixtures/youtube.html'), 'utf8'),
   ]);
   browser = await chromium.launch();
});

after(() => browser?.close());

/** A browser tab set with the userscript installed. "stored" is what the script manager keeps for it. */
async function install(stored) {
   const context = await browser.newContext();
   const settingsPage = new URL(info.settingsPage);

   await context.route(url => url.protocol.startsWith('http'), route => route.abort());
   await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: fixture }));
   await context.route(settingsPage.origin + '/**', async route => {
      const { pathname } = new URL(route.request().url());
      if (!pathname.startsWith(settingsPage.pathname)) return route.abort();

      const file = path.join(ROOT, 'dist/pages', pathname.slice(settingsPage.pathname.length) || 'index.html');
      try {
         await route.fulfill({ contentType: MIME[path.extname(file)] || 'application/octet-stream', body: await readFile(file) });
      } catch {
         await route.fulfill({ status: 404, body: 'not found' });
      }
   });

   await context.addInitScript(`
      window.__gm = { store: ${JSON.stringify({ user_settings: stored })}, menu: [], commands: {}, tabs: [] };
      (function () {
         const
            { store, menu, commands, tabs } = window.__gm,
            GM_info = { script: { name: 'Supernova for YouTube', version: ${JSON.stringify(info.version)} }, scriptHandler: 'test' },
            GM_getValue = (key, byDefault) => key in store ? JSON.parse(JSON.stringify(store[key])) : byDefault,
            GM_setValue = (key, value) => { store[key] = JSON.parse(JSON.stringify(value)); },
            GM_registerMenuCommand = (name, run) => { menu.push(name); commands[name] = run; },
            GM_openInTab = url => tabs.push(url),
            GM_xmlhttpRequest = () => { },
            unsafeWindow = window;
         ${userscript}
      })();`);
   return context;
}

test('the header of the userscript is complete', async () => {
   const meta = await readFile(path.join(ROOT, 'dist/supernova.meta.js'), 'utf8');

   assert.ok(userscript.startsWith(meta.trimEnd()), 'the script starts with the same header');
   assert.ok(!/\{\{\w+\}\}/.test(meta), 'unfilled placeholders');
   assert.match(meta, new RegExp(`@version\\s+${info.version.replaceAll('.', '\\.')}\\n`));
   assert.match(meta, /@match\s+https:\/\/www\.youtube\.com\/\*\n/);
   assert.ok(meta.includes(`@match           ${info.settingsPage}*`));
   assert.ok(meta.includes(`@downloadURL     ${info.homepage}/releases/latest/download/supernova.user.js`));
   assert.ok(meta.includes(`@updateURL       ${info.homepage}/releases/latest/download/supernova.meta.js`));
   for (const grant of ['GM_getValue', 'GM_setValue', 'GM_registerMenuCommand', 'GM_openInTab', 'GM_xmlhttpRequest', 'unsafeWindow']) {
      assert.match(meta, new RegExp(`@grant\\s+${grant}\\n`));
   }
});

test('on YouTube the enabled plugin runs', async () => {
   const context = await install({ [ENABLED]: true, ver: info.version });
   const page = await context.newPage();
   const log = watchPage(page);

   await page.goto('https://www.youtube.com/watch?v=test');
   await page.waitForFunction(() => window.nova_plugins?.some(plugin => plugin.was_init));

   const state = await page.evaluate(() => ({
      registered: window.nova_plugins.length,
      started: window.nova_plugins.filter(plugin => plugin.was_init).map(plugin => plugin.id),
      menu: window.__gm.menu,
   }));
   assert.equal(state.registered, plugins.length);
   assert.deepEqual(state.started, [ENABLED]);
   assert.deepEqual(state.menu, ['Settings', 'Import / export settings']);
   // the commands of the menu open the settings page by the script manager (the browser blocks "window.open" from there)
   assert.deepEqual(
      await page.evaluate(() => { Object.values(window.__gm.commands).forEach(run => run()); return window.__gm.tabs; }),
      [info.settingsPage, info.settingsPage + '?tabs=tab-other']);
   assert.equal(await page.locator('#masthead #end > #nova_settings_button').getAttribute('href'), info.settingsPage);
   assert.deepEqual(log.errors, []);
   await context.close();
});

test('outdated setting names are renamed on update', async () => {
   const context = await install({ 'header-short': true, ver: '0.1.0' });
   const page = await context.newPage();

   await page.goto('https://www.youtube.com/watch?v=test');
   await page.waitForFunction(() => window.nova_plugins?.some(plugin => plugin.was_init));

   const stored = await page.evaluate(() => window.__gm.store.user_settings);
   assert.equal(stored[ENABLED], true);
   assert.ok(!('header-short' in stored));
   assert.equal(stored.ver, info.version);
   await context.close();
});

test('the settings page shows the plugins and saves the choice to the userscript', async () => {
   const context = await install({ [ENABLED]: true, ver: info.version });
   const page = await context.newPage();
   const log = watchPage(page);

   await page.goto(info.settingsPage + '?tabs=tab-plugins');
   await page.waitForSelector('body:not(.preload)');
   assert.equal(await page.locator('.brand [data-version]').textContent(), info.version);
   const checkbox = id => page.locator(`#plugins input[type=checkbox][name="${id}"]`);

   assert.equal(await page.locator('#plugins li.item > .opt > input[type=checkbox]').count(), plugins.length);
   assert.equal(await checkbox(ENABLED).isChecked(), true);
   assert.equal(await checkbox('pages-clear').isChecked(), false);

   await checkbox('pages-clear').check({ force: true });
   await page.locator('.toolbar button[type=submit]').click();
   await page.waitForFunction(() => window.__gm.store.user_settings['pages-clear'] === true);

   const stored = await page.evaluate(() => window.__gm.store.user_settings);
   assert.equal(stored[ENABLED], true);
   assert.equal(stored.ver, info.version);
   assert.deepEqual(log.errors, []);
   await context.close();
});

test('the settings page exports the settings to a file and imports them back', async () => {
   const context = await install({ [ENABLED]: true, ver: info.version });
   const page = await context.newPage();
   const log = watchPage(page);
   await page.goto(info.settingsPage + '?tabs=tab-other');
   await page.waitForSelector('body:not(.preload)');

   const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#settings_export').click()]);
   assert.equal(download.suggestedFilename(), 'supernova-backup.json');
   assert.equal(JSON.parse(await readFile(await download.path(), 'utf8'))[ENABLED], true);

   // a file from an old version: the name of the setting is outdated
   const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#settings_import').click()]);
   await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ 'header-short': true, 'pages-clear': true })) });
   await page.waitForFunction(() => window.__gm.store.user_settings['pages-clear'] === true);

   const stored = await page.evaluate(() => window.__gm.store.user_settings);
   assert.equal(stored[ENABLED], true);
   assert.ok(!('header-short' in stored));
   assert.equal(stored.ver, info.version);
   assert.deepEqual(log.dialogs, ['alert: Settings imported successfully!']);
   assert.deepEqual(log.errors, []);
   await context.close();
});

test('the settings page says when the userscript is not installed', async () => {
   const context = await browser.newContext();
   const page = await context.newPage();
   await context.route(url => url.protocol.startsWith('http'), route => route.abort());
   await context.route(new URL(info.settingsPage).origin + '/**', async route => {
      const file = new URL(route.request().url()).pathname.slice(new URL(info.settingsPage).pathname.length) || 'index.html';
      await route.fulfill({ contentType: MIME[path.extname(file)] || 'application/octet-stream', body: await readFile(path.join(ROOT, 'dist/pages', file)).catch(() => '') });
   });
   await page.goto(info.settingsPage);
   await page.getByText('The userscript "Supernova for YouTube" is not detected').waitFor({ timeout: 10_000 });
   await context.close();
});
