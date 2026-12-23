/* global chrome, document, PAGE_SCRIPTS -- used in functions that run in the browser */
// Chromium with the built extension (dist/extension). Run "npm run build" before.
import { existsSync } from 'node:fs';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const EXTENSION_DIR = path.join(ROOT, 'dist', 'extension');

/**
 * @param {boolean} headless
 * @param {boolean} audit - record what the plugins expect from the page (see tests/live/instrument.js)
 * @param {boolean} copy - load a copy of the built extension, for a test that changes its files
 * @param {string} executablePath - another Chromium-based browser (Brave, Edge) instead of the Chromium of Playwright
 */
export async function launchWithExtension({ headless = true, audit = false, copy = false, executablePath } = {}) {
   if (!existsSync(path.join(EXTENSION_DIR, 'manifest.json'))) {
      throw new Error('dist/extension not found. Run "npm run build"');
   }
   const tempDir = await mkdtemp(path.join(os.tmpdir(), 'nova-test-'));
   const userDataDir = path.join(tempDir, 'profile');
   let extensionDir = EXTENSION_DIR;

   if (copy) {
      extensionDir = path.join(tempDir, 'extension');
      await cp(EXTENSION_DIR, extensionDir, { recursive: true });
   }

   if (audit) {
      // The source folder with one more script of the page. Not the built extension:
      // there all plugins are one file, and the audit finds a plugin by its file in the stack trace
      extensionDir = path.join(tempDir, 'extension');
      for (const item of ['_locales', 'css', 'html', 'icons', 'js', 'plugins', 'manifest.json']) {
         await cp(path.join(ROOT, item), path.join(extensionDir, item), { recursive: true });
      }
      await cp(path.join(ROOT, 'tests/live/instrument.js'), path.join(extensionDir, 'js/instrument.js'));

      // the list of scripts the service worker loads into the page
      const indexPath = path.join(extensionDir, 'js/plugins-index.js');
      const index = await readFile(indexPath, 'utf8');
      if (!index.includes('"plugins/NOVA.js"')) throw new Error('js/plugins-index.js: plugins/NOVA.js not found');
      await writeFile(indexPath, index.replace('"plugins/NOVA.js"', '"plugins/NOVA.js", "js/instrument.js"'));
   }

   const context = await chromium.launchPersistentContext(userDataDir, {
      // the headless shell does not load extensions
      ...(executablePath ? { executablePath } : { channel: 'chromium' }),
      headless,
      viewport: { width: 1366, height: 800 },
      args: [
         `--disable-extensions-except=${extensionDir}`,
         `--load-extension=${extensionDir}`,
         '--mute-audio',
      ],
   });

   const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 15_000 });
   const extensionId = new URL(worker.url()).host;

   return {
      context,
      worker,
      extensionId,
      extensionDir,
      optionsUrl: `chrome-extension://${extensionId}/html/options.html?tabs=tab-plugins`,
      /** settings as the extension stores them */
      getSettings: () => worker.evaluate(async () => {
         const name = chrome.runtime.getManifest().short_name;
         const sync = (await chrome.storage.sync.get(name))[name];
         return sync?.__stored_in_local ? (await chrome.storage.local.get(name))[name] : sync;
      }),
      async setSettings(settings) {
         await worker.evaluate(async settings => {
            await chrome.storage.sync.set({ [chrome.runtime.getManifest().short_name]: settings });
         }, settings);
         await pageScriptsReady(worker);
      },
      async close() {
         await context.close();
         await rm(tempDir, { recursive: true, force: true });
      },
   };
}

/**
 * Waits until the service worker has registered the page scripts of the enabled plugins, and only of them.
 * It follows the settings with a delay: a page opened at once would get the previous set.
 */
export function pageScriptsReady(worker) {
   return worker.evaluate(async () => {
      const
         name = chrome.runtime.getManifest().short_name,
         pluginFiles = Object.values(PAGE_SCRIPTS.plugins);

      for (let attempt = 0; attempt < 100; attempt++) {
         const
            sync = (await chrome.storage.sync.get(name))[name] || {},
            settings = (sync.__stored_in_local ? (await chrome.storage.local.get(name))[name] : sync) || {},
            expected = Object.keys(PAGE_SCRIPTS.plugins).filter(id => Object.hasOwn(settings, id)).map(id => PAGE_SCRIPTS.plugins[id]),
            [script] = await chrome.scripting.getRegisteredContentScripts(),
            registered = (script?.js || []).filter(file => pluginFiles.includes(file));

         if (registered.join() === expected.join()) return registered;
         await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error('the page scripts are not registered');
   });
}

/** Collects what the page reports: errors, uncaught exceptions and dialogs (dialogs are dismissed). */
export function watchPage(page) {
   const log = { errors: [], dialogs: [] };

   page.on('console', msg => {
      if (msg.type() != 'error') return;
      log.errors.push({ text: msg.text().slice(0, 600), url: msg.location().url });
   });
   page.on('pageerror', err => log.errors.push({ text: 'UNCAUGHT ' + (err.stack || err.message).slice(0, 600), url: '' }));
   page.on('dialog', async dialog => {
      log.dialogs.push(`${dialog.type()}: ${dialog.message().slice(0, 300)}`);
      await dialog.dismiss().catch(() => { });
   });
   return log;
}

/** Enables plugins on the options page as a user does, and saves. Empty list - all plugins. */
export async function enablePlugins(page, ids = []) {
   await page.waitForSelector('body:not(.preload)');
   const all = await page.$$eval('#plugins li.item > .opt > input[type=checkbox]', inputs => inputs.map(el => el.name));
   const unknown = ids.filter(id => id != 'none' && !all.includes(id));
   if (unknown.length) throw new Error('unknown plugins: ' + unknown.join(', '));

   if (ids[0] == 'none') return all; // nothing is enabled

   for (const id of (ids.length ? ids : all)) {
      const input = page.locator(`#plugins input[type=checkbox][name="${id}"]`);
      // disabled by a conflict with an already enabled plugin
      if (await input.isDisabled()) continue;
      await input.check({ force: true });
   }
   // required options without a default value: the user has to fill them
   await page.$$eval('form :invalid', fields => fields.forEach(field => {
      if (field.tagName == 'SELECT') {
         [...field.options].slice(0, 2).forEach(option => option.selected = true);
      }
      else {
         field.value = (field.list?.options[0]?.value) || field.placeholder || 'test';
      }
      field.dispatchEvent(new Event('change', { bubbles: true }));
   }));
   const invalid = await page.$$eval('form :invalid', fields => fields.map(field => field.id || field.name));
   if (invalid.length) throw new Error('the options form is invalid: ' + invalid.join(', '));

   await page.locator('.toolbar button[type=submit]').click();
   await page.waitForFunction(() => !document.querySelector('button[type=submit][disabled]'));
   await pageScriptsReady(page.context().serviceWorkers()[0]);
   return all;
}
