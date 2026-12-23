// Installs a new release over the files of the extension loaded by "Load unpacked": the browser does not update it.
// An extension cannot write to its own folder, so the user chooses this folder once (File System Access API).
// The zip is taken from GitHub Pages: the files of a GitHub release cannot be read by a page (no CORS headers).
/* global UpdateCheck -- js/libs/update-check.js */
// eslint-disable-next-line no-unused-vars -- used by other scripts
const SelfUpdate = (() => {
   const
      DB = 'self-update', STORE = 'handles', KEY = 'folder',
      PROBE = 'update-probe.txt',
      ACCESS = { mode: 'readwrite' },
      manifest = browser.runtime.getManifest();

   /** An error with a text for the user */
   class UpdateError extends Error { }

   // ---------- the chosen folder. Only IndexedDB can keep it ----------

   async function withStore(mode, action) {
      const wait = request => new Promise((resolve, reject) => {
         request.onsuccess = () => resolve(request.result);
         request.onerror = () => reject(request.error);
      });
      const opening = indexedDB.open(DB, 1);
      opening.onupgradeneeded = () => opening.result.createObjectStore(STORE);
      const db = await wait(opening);
      try {
         return await wait(action(db.transaction(STORE, mode).objectStore(STORE)));
      }
      finally { db.close(); }
   }

   const
      savedFolder = () => withStore('readonly', store => store.get(KEY)).catch(() => null),
      // not critical: the folder is asked again the next time
      saveFolder = folder => withStore('readwrite', store => store.put(folder, KEY))
         .catch(err => console.debug('the folder is not saved:', err.message)),
      forgetFolder = () => withStore('readwrite', store => store.delete(KEY)).catch(() => { });

   // ---------- files ----------

   async function writeFile(folder, path, content) {
      const names = path.split('/'), fileName = names.pop();
      for (const name of names) folder = await folder.getDirectoryHandle(name, { create: true });
      const stream = await (await folder.getFileHandle(fileName, { create: true })).createWritable();
      await stream.write(content);
      await stream.close();
   }

   const exists = (folder, name) => folder.getFileHandle(name).then(() => true, () => false);

   /** Nothing is written to a folder that does not look like the extension */
   async function checkFolder(folder) {
      const wrong = new UpdateError('This is not the folder Supernova is loaded from. '
         + 'Its path is on chrome://extensions: Supernova, Details, "Loaded from".');
      let found;
      try {
         found = JSON.parse(await (await (await folder.getFileHandle('manifest.json')).getFile()).text());
      }
      catch { throw wrong; }
      if (found.name != manifest.name) throw wrong;
      if (await exists(folder, 'package.json')) {
         throw new UpdateError('This is the source code of Supernova. Update it with git.');
      }

      // it may be another copy: a file written there must appear in the running extension
      const token = crypto.randomUUID();
      await writeFile(folder, PROBE, token);
      try {
         const seen = await fetch(browser.runtime.getURL(PROBE), { cache: 'no-store' }).then(res => res.text(), () => '');
         if (seen != token) throw wrong;
      }
      finally { await folder.removeEntry(PROBE).catch(() => { }); }
   }

   // ---------- the release ----------

   async function get(url) {
      const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
         .catch(() => { throw new UpdateError('No connection to GitHub. Try again later.'); });
      if (!response.ok) throw new UpdateError(`GitHub answered ${response.status}. Try again later.`);
      return response;
   }

   /** The zip of the last release, compared with the checksum that GitHub has for it */
   async function download() {
      const
         [, owner, repo] = new URL(manifest.homepage_url).pathname.split('/'),
         release = await (await get(`https://api.github.com/repos/${owner}/${repo}/releases/latest`)).json(),
         version = String(release.tag_name).replace(/^v/, ''),
         name = `supernova-youtube-v${version}.zip`,
         digest = release.assets?.find(asset => asset.name == name)?.digest;

      if (!UpdateCheck.isNewer(version, manifest.version)) throw new UpdateError('The last version is already installed.');
      if (!/^sha256:[\da-f]{64}$/.test(digest)) throw new UpdateError('This release has no checksum. Install it from GitHub.');

      const
         zip = await (await get(`https://${owner.toLowerCase()}.github.io/${repo}/${name}`)).arrayBuffer(),
         hash = new Uint8Array(await crypto.subtle.digest('SHA-256', zip));
      if ('sha256:' + [...hash].map(byte => byte.toString(16).padStart(2, '0')).join('') != digest) {
         throw new UpdateError('The downloaded file differs from the release. Nothing is changed.');
      }

      const files = await unzip(zip);
      const next = files.has('manifest.json') && JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
      if (next?.version != version || next.name != manifest.name) throw new UpdateError('The release is damaged. Nothing is changed.');
      return files;
   }

   /**
    * Only what scripts/build.mjs makes: no encryption, no zip64
    * @return {Promise<Map<string, Uint8Array>>}
    */
   async function unzip(buffer) {
      const view = new DataView(buffer), files = new Map();
      let end = buffer.byteLength - 22;
      while (end >= 0 && view.getUint32(end, true) != 0x06054b50) end--;
      if (end < 0) throw new Error('not a zip');

      let pos = view.getUint32(end + 16, true);
      for (let left = view.getUint16(end + 10, true); left > 0; left--) {
         if (view.getUint32(pos, true) != 0x02014b50) throw new Error('damaged zip');
         const
            method = view.getUint16(pos + 10, true),
            packedSize = view.getUint32(pos + 20, true),
            size = view.getUint32(pos + 24, true),
            nameLength = view.getUint16(pos + 28, true),
            header = view.getUint32(pos + 42, true),
            name = new TextDecoder().decode(new Uint8Array(buffer, pos + 46, nameLength)),
            start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true),
            packed = new Uint8Array(buffer, start, packedSize);
         pos += 46 + nameLength + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);

         if (name.endsWith('/')) continue;
         if (name.includes('\\') || name.split('/').some(part => ['', '.', '..'].includes(part))) throw new Error('wrong path: ' + name);
         if (method != 0 && method != 8) throw new Error('unknown compression: ' + name);

         const content = method
            ? new Uint8Array(await new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
            : packed;
         if (content.length != size) throw new Error('damaged file: ' + name);
         files.set(name, content);
      }
      return files;
   }

   return {
      UpdateError,
      // where it is missing, the link to the release is left
      isSupported: UpdateCheck.isManualInstall && 'showDirectoryPicker' in window,
      // Brave has it turned off by a flag. The user can turn it on
      isOffInBrave: UpdateCheck.isManualInstall && !('showDirectoryPicker' in window) && 'brave' in navigator,

      /** A folder was chosen before. The browser may still ask to confirm the access */
      hasFolder: async () => !!await savedFolder(),

      /** The folder chosen before, if the user still allows to write to it. Call it from a click: the browser may ask */
      async getFolder() {
         const folder = await savedFolder();
         if (!folder) return null;
         try {
            return (await folder.queryPermission(ACCESS)) == 'granted' || (await folder.requestPermission(ACCESS)) == 'granted'
               ? folder : null;
         }
         catch { return null; }
      },

      /** Call it from a click. Null when the user has closed the window */
      chooseFolder: () => window.showDirectoryPicker({ id: 'supernova', ...ACCESS })
         .catch(err => {
            if (err.name == 'AbortError') return null;
            throw err;
         }),

      /** Installs the last release and restarts the extension: this page is closed and opened again (js/background.js) */
      async install(folder, onProgress) {
         try { await checkFolder(folder); }
         catch (err) {
            await forgetFolder();
            throw err;
         }
         await saveFolder(folder);

         onProgress('Downloading…');
         const files = await download();

         onProgress('Installing…');
         // the manifest is the last: if the writing breaks off, the old version stays and the update can be repeated
         const manifestFile = files.get('manifest.json');
         files.delete('manifest.json');
         for (const [path, content] of files) await writeFile(folder, path, content);
         await writeFile(folder, 'manifest.json', manifestFile);

         await browser.storage.local.set({ self_updated: true });
         browser.runtime.reload();
      },
   };
})();
