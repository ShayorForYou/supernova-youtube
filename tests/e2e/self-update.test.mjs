/* global chrome, document, window, UpdateCheck, SelfUpdate -- used in functions that run in the browser */
// The update from the settings page: a copy of the built extension replaces its own files and restarts.
// The window with folders cannot be opened in a test: a stand-in writes to the disk. GitHub is replaced too.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { unzipSync, zipSync } from 'fflate';
import { ROOT, launchWithExtension } from '../helpers/browser.mjs';

const NEXT = '99.0.1';
const NOTES = '<!-- made by GitHub -->\r\n## New\r\n- **Bold** [link](https://example.com)\r\n* <img src=x onerror=alert(1)>\r\n\r\n**Fixed**\r\n- `code`\r\n**Full Changelog**: https://example.com';
let browser, zip, folder, digest, latest = NEXT, isOffline = false;

before(async () => {
   browser = await launchWithExtension({ copy: true });

   const { version } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));
   const files = unzipSync(await readFile(path.join(ROOT, `dist/supernova-youtube-v${version}.zip`)));
   const manifest = JSON.parse(Buffer.from(files['manifest.json']).toString());
   files['manifest.json'] = Buffer.from(JSON.stringify({ ...manifest, version: NEXT }));
   files['js/new/file.js'] = Buffer.from('// new');
   zip = Buffer.from(zipSync(files));

   const { context } = browser;
   // as it is for everyone who uses "Load unpacked": without it Chrome turns the extension off when it restarts
   // first the settings opened by the install: they would take the new empty tab
   for (let i = 0; i < 100 && !context.pages().some(page => page.url().startsWith(browser.optionsUrl)); i++) {
      await new Promise(resolve => setTimeout(resolve, 100));
   }
   const extensions = await context.newPage();
   await extensions.goto('chrome://extensions');
   await extensions.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
   await extensions.close();

   await context.exposeFunction('diskRead', async file => {
      const full = path.join(folder, file);
      return existsSync(full) ? readFile(full, 'base64') : null;
   });
   await context.exposeFunction('diskWrite', async (file, base64) => {
      const full = path.join(folder, file);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, Buffer.from(base64, 'base64'));
   });
   await context.exposeFunction('diskRemove', file => rm(path.join(folder, file)));
   await context.exposeFunction('github', url => {
      if (isOffline) return null;
      if (url == 'https://shayorforyou.github.io/supernova-youtube/latest.json') return { json: { version: latest } };
      if (url.startsWith('https://api.github.com/')) {
         return { json: { tag_name: 'v' + latest, body: NOTES, assets: [{ name: `supernova-youtube-v${NEXT}.zip`, digest }] } };
      }
      return url == `https://shayorforyou.github.io/supernova-youtube/supernova-youtube-v${NEXT}.zip` ? { base64: zip.toString('base64') } : null;
   });
   await context.addInitScript(() => {
      const
         toBase64 = bytes => window.btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')),
         fromBase64 = text => Uint8Array.from(window.atob(text), char => char.charCodeAt(0)),
         directory = base => ({
            getDirectoryHandle: async name => directory(base + name + '/'),
            getFileHandle: async (name, { create } = {}) => {
               const content = await window.diskRead(base + name);
               if (content == null && !create) throw new DOMException('no file', 'NotFoundError');
               let written;
               return {
                  getFile: async () => new Blob([fromBase64(content)]),
                  createWritable: async () => ({
                     write: async data => written = typeof data == 'string' ? new TextEncoder().encode(data) : data,
                     close: () => window.diskWrite(base + name, toBase64(written)),
                  }),
               };
            },
            removeEntry: name => window.diskRemove(base + name),
         });
      window.showDirectoryPicker = async () => directory('');

      const realFetch = window.fetch;
      window.fetch = async (url, options) => {
         if (!String(url).startsWith('https:')) return realFetch(url, options);
         const answer = await window.github(String(url));
         if (!answer) return new Response('', { status: 404 });
         return new Response(answer.json ? JSON.stringify(answer.json) : fromBase64(answer.base64));
      };
   });
});

after(() => browser?.close());

test('the build for Firefox does not have the self-update', async () => {
   const file = 'js/libs/self-update.js', page = 'html/options.html', dist = path.join(ROOT, 'dist');
   assert.ok(existsSync(path.join(dist, 'extension', file)));
   assert.ok(!existsSync(path.join(dist, 'firefox', file)));
   assert.ok((await readFile(path.join(dist, 'extension', page), 'utf8')).includes(file));
   assert.ok(!(await readFile(path.join(dist, 'firefox', page), 'utf8')).includes(file));
});

test('without the self-update (Ladybird) the settings work, and a new version opens the page of the release', async () => {
   const page = await browser.context.newPage(), errors = [];
   page.on('pageerror', err => errors.push(err.message));
   await page.route('**/js/libs/self-update.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
   await page.addInitScript(() => window.open = url => window.opened = url);
   latest = NEXT;
   await page.goto(browser.optionsUrl.replace('tab-plugins', 'tab-other'));
   await page.waitForSelector('body:not(.preload)');
   assert.equal(await page.evaluate(() => typeof SelfUpdate), 'undefined');
   const button = page.locator('#updates_btn');
   if (await button.textContent() == 'Check for updates') await button.click();
   await button.filter({ hasText: 'Update to ' + NEXT }).click();
   assert.equal(await page.evaluate(() => window.opened), 'https://github.com/ShayorForYou/supernova-youtube/releases/latest');
   assert.deepEqual(errors, []);
   await page.close();
});

test('"Check for updates" in the settings works when the reminder is turned off', async () => {
   const { context, worker, optionsUrl } = browser;
   const current = await worker.evaluate(() => chrome.runtime.getManifest().version);
   await browser.setSettings({ disable_update_check: true });
   await worker.evaluate(() => UpdateCheck.check()); // the one of the page opened by the install
   await worker.evaluate(() => chrome.storage.local.remove(['update_check', 'update_notes']));

   const page = await context.newPage();
   await page.goto(optionsUrl.replace('tab-plugins', 'tab-other'));
   await page.waitForSelector('body:not(.preload)');
   const status = page.locator('#updates_status'), button = page.locator('#updates_btn');
   assert.deepEqual(await page.locator('[data-version]').allTextContents(), [current, current, current]);
   assert.equal(await status.textContent(), '');

   isOffline = true;
   await button.click();
   await status.filter({ hasText: 'Could not reach GitHub' }).waitFor();

   isOffline = false;
   latest = current;
   await button.click();
   await status.filter({ hasText: 'You have the latest version' }).waitFor();
   assert.equal(await button.textContent(), 'Check for updates');

   // the notes of the installed version, in the settings and not on GitHub
   const notes = page.locator('#notes_dialog'), openNotes = page.locator('#updates_notes');
   await openNotes.click();
   await notes.waitFor();
   assert.equal(await page.locator('#notes_title').textContent(), "What's new in " + current);
   assert.equal(await page.locator('#notes_text li').count(), 3);
   await page.locator('#notes_close').click();
   assert.equal(await notes.isVisible(), false);

   latest = NEXT;
   await button.click();
   await button.filter({ hasText: 'Update to ' + NEXT }).waitFor();
   assert.equal(await page.locator('#update_chip').isVisible(), false, 'the reminder stays off');
   await openNotes.click();
   await page.locator('#notes_title', { hasText: NEXT }).waitFor();
   await page.locator('#notes_close').click();
   await button.click();
   await page.locator('#update_dialog[open]').waitFor();
   assert.equal(await page.locator('#update_title').textContent(), 'Update to ' + NEXT);

   // the release notes: as text, and not in what YouTube pages read
   assert.deepEqual(await page.locator('#update_notes').evaluate(box => [...box.querySelectorAll('b, li, span')].map(el => el.localName + ' ' + el.textContent)),
      ['b New', 'li Bold link', 'li <img src=x onerror=alert(1)>', 'b Fixed', 'li code']);
   assert.deepEqual(Object.keys(await worker.evaluate(async () => (await chrome.storage.local.get('update_check')).update_check)).sort(), ['nextCheckAt', 'version']);
   assert.equal(await page.locator('#update_start').textContent(), 'Choose folder');
   await page.locator('#update_close').click();

   // the folder is known: one button. When it is not the right one anymore, the folder is asked again
   await page.evaluate(async () => {
      const folder = await window.navigator.storage.getDirectory();
      await new Promise((resolve, reject) => {
         const opening = window.indexedDB.open('self-update', 1);
         opening.onupgradeneeded = () => opening.result.createObjectStore('handles');
         opening.onsuccess = () => {
            const saving = opening.result.transaction('handles', 'readwrite');
            saving.objectStore('handles').put(folder, 'folder');
            saving.oncomplete = () => resolve(opening.result.close());
            saving.onerror = reject;
         };
      });
   });
   await button.click();
   await page.locator('#update_start', { hasText: 'Update now' }).click();
   await page.locator('#update_text', { hasText: 'not the folder' }).waitFor();
   assert.equal(await page.locator('#update_start').textContent(), 'Choose folder');
   await page.close();
});

test('Brave with its flag off: the update tells how to turn it on', async () => {
   const { context, worker, optionsUrl } = browser;
   await worker.evaluate(version => chrome.storage.local.set({ update_check: { version, nextCheckAt: Date.now() + 3_600_000 } }), NEXT);
   const page = await context.newPage();
   await page.addInitScript(() => {
      delete window.showDirectoryPicker;
      window.navigator.brave = {};
   });
   await page.goto(optionsUrl.replace('tab-plugins', 'tab-other'));
   await page.locator('#updates_btn', { hasText: 'Update to ' + NEXT }).click();
   await page.locator('#update_text', { hasText: 'File System Access API' }).waitFor();
   assert.equal(await page.locator('#update_start').textContent(), 'Open Brave setting');

   // or by hand
   await page.evaluate(() => window.HTMLAnchorElement.prototype.click = function () { window.downloaded = this.href; });
   await page.locator('#update_zip').click();
   assert.equal(await page.evaluate(() => window.downloaded),
      'https://github.com/ShayorForYou/supernova-youtube/releases/latest/download/supernova-youtube.zip');
   await page.locator('#update_text', { hasText: 'Unpack the downloaded zip' }).waitFor();
   assert.equal(await page.locator('#update_start').textContent(), 'Open extensions page');
   assert.equal(await page.locator('#update_zip').isVisible(), false);
   await page.locator('#update_close').click();
   assert.equal(await page.locator('#update_dialog').isVisible(), false);
   await page.close();
});

test('one click installs the new version, a wrong folder or file changes nothing', async () => {
   const
      { context, worker, extensionDir, optionsUrl } = browser,
      installed = async () => JSON.parse(await readFile(path.join(extensionDir, 'manifest.json'), 'utf8')).version,
      current = await installed(),
      sha256 = 'sha256:' + createHash('sha256').update(zip).digest('hex');

   await browser.setSettings({ 'header-compact': true });
   await worker.evaluate(async version => {
      await UpdateCheck.check();
      await chrome.storage.local.set({ update_check: { version, nextCheckAt: Date.now() + 3_600_000 } });
   }, NEXT);

   const page = await context.newPage();
   // as the popup opens it
   await page.goto(optionsUrl + '&update');
   const text = page.locator('#update_text'), start = page.locator('#update_start');
   await page.locator('#update_dialog[open]').waitFor();
   assert.equal(await page.locator('#update_title').textContent(), 'Update to ' + NEXT);
   assert.ok(!page.url().includes('update'));

   const fails = async message => {
      await start.click();
      await text.filter({ hasText: message }).waitFor();
      assert.equal(await installed(), current);
   };

   // another copy of the extension, not the one that runs
   folder = path.join(ROOT, 'dist/extension');
   digest = sha256;
   await fails('not the folder');
   assert.ok(!existsSync(path.join(folder, 'update-probe.txt')));
   folder = path.join(ROOT, 'tests');
   await fails('not the folder');
   folder = ROOT;
   await fails('source code');

   folder = extensionDir;
   digest = 'sha256:' + '0'.repeat(64);
   await fails('differs from the release');
   assert.ok(!existsSync(path.join(extensionDir, 'js/new/file.js')));
   assert.ok(!existsSync(path.join(extensionDir, 'update-probe.txt')));

   // the extension restarts: this page is closed, a new one is opened
   digest = sha256;
   const closed = page.waitForEvent('close', { timeout: 10_000 });
   await start.click();
   await closed;
   // Chrome opens a new tab, or takes an empty one or the one that was opened by the install
   let next;
   for (let i = 0; i < 100 && !next; i++) {
      for (const other of context.pages().filter(other => other.url().startsWith(optionsUrl))) {
         // fails in a tab that is being closed
         const version = await other.evaluate(() => chrome.runtime.getManifest().version).catch(() => null);
         if (version == NEXT) next = other;
      }
      if (!next) await new Promise(resolve => setTimeout(resolve, 100));
   }
   assert.ok(next, 'the settings are opened again');
   await next.waitForSelector('body:not(.preload)');
   assert.equal(await next.evaluate(() => chrome.runtime.getManifest().version), NEXT);
   assert.equal(await installed(), NEXT);
   assert.equal(await readFile(path.join(extensionDir, 'js/new/file.js'), 'utf8'), '// new');
   assert.equal(await next.locator('#update_chip').isVisible(), false);
   assert.equal(await next.locator('input[name="header-compact"]').isChecked(), true, 'the settings are kept');
   assert.equal(await next.evaluate(() => document.querySelector('#update_dialog').open), false);
});
