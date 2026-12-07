/* global chrome, document -- used in functions that run in the browser */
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
 */
export async function launchWithExtension({ headless = true, audit = false } = {}) {
   if (!existsSync(path.join(EXTENSION_DIR, 'manifest.json'))) {
      throw new Error('dist/extension not found. Run "npm run build"');
   }
   const tempDir = await mkdtemp(path.join(os.tmpdir(), 'nova-test-'));
   const userDataDir = path.join(tempDir, 'profile');
   let extensionDir = EXTENSION_DIR;

   if (audit) {
      // a copy of the extension with one more script of the page
      extensionDir = path.join(tempDir, 'extension');
      await cp(EXTENSION_DIR, extensionDir, { recursive: true });
      await cp(path.join(ROOT, 'tests/live/instrument.js'), path.join(extensionDir, 'js/instrument.js'));

      const manifestPath = path.join(extensionDir, 'manifest.json');
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
      const scripts = manifest.content_scripts.find(script => script.world == 'MAIN').js;
      scripts.splice(scripts.indexOf('plugins/NOVA.js') + 1, 0, 'js/instrument.js');
      await writeFile(manifestPath, JSON.stringify(manifest));
   }

   const context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium', // the headless shell does not load extensions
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
      optionsUrl: `chrome-extension://${extensionId}/html/options.html?tabs=tab-plugins`,
      /** settings as the extension stores them */
      getSettings: () => worker.evaluate(async () => {
         const name = chrome.runtime.getManifest().short_name;
         const sync = (await chrome.storage.sync.get(name))[name];
         return sync?.__stored_in_local ? (await chrome.storage.local.get(name))[name] : sync;
      }),
      setSettings: settings => worker.evaluate(async settings => {
         await chrome.storage.sync.set({ [chrome.runtime.getManifest().short_name]: settings });
      }, settings),
      async close() {
         await context.close();
         await rm(tempDir, { recursive: true, force: true });
      },
   };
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

   await page.locator('#plugins').locator('xpath=..').locator('button[type=submit]').click();
   await page.waitForFunction(() => !document.querySelector('button[type=submit][disabled]'));
   return all;
}
