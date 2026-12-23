// Tells that there is a new release on GitHub.
// Only for the extension installed from the zip: the stores of browsers and script managers update by themselves.
// The pages read the saved answer. The background script asks GitHub, at most once a day, and only while
// YouTube or the settings page is opened: there is no timer.
// eslint-disable-next-line no-unused-vars -- used by other scripts
const UpdateCheck = (() => {
   const
      STORE_KEY = 'update_check', // in "storage.local": { nextCheckAt, version, dismissed }
      NOTES_KEY = 'update_notes', // { version, text }. Apart: YouTube pages read the first one and do not need the text
      HOUR = 60 * 60 * 1000,
      DAY = 24 * HOUR,
      manifest = browser.runtime.getManifest(),
      // a store adds "update_url" to the manifest. In Firefox an add-on is installed only from its store
      isManualInstall = !manifest.update_url && !browser.runtime.getURL('').startsWith('moz-extension:');

   const load = async () => (await browser.storage.local.get(STORE_KEY))[STORE_KEY] || {};
   const save = async changes => browser.storage.local.set({ [STORE_KEY]: { ...await load(), ...changes } });

   /** "2.0.10" is newer than "2.0.9" */
   function isNewer(version, than) {
      const [a, b] = [version, than].map(text => text.split('.').map(Number));
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
         if ((a[i] || 0) != (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
      }
      return false;
   }

   async function request() {
      // the next try if this one fails: no network, the limit of GitHub
      await save({ nextCheckAt: Date.now() + HOUR });

      const response = await fetch(
         manifest.homepage_url.replace('https://github.com/', 'https://api.github.com/repos/') + '/releases/latest',
         { credentials: 'omit', referrerPolicy: 'no-referrer' },
      );
      if (!response.ok) throw new Error('GitHub answered ' + response.status);

      const release = await response.json(), version = String(release.tag_name).replace(/^v/, '');
      if (!/^\d+(\.\d+)*$/.test(version)) throw new Error('unknown version: ' + version);
      await browser.storage.local.set({ [NOTES_KEY]: { version, text: String(release.body || '').slice(0, 5000) } });
      await save({ nextCheckAt: Date.now() + DAY, version });
   }

   /** The saved version if it is newer than the installed one, even when its reminder is hidden */
   async function latest() {
      const { version } = await load();
      return version && isNewer(version, manifest.version) ? version : null;
   }

   let current;

   return {
      isManualInstall,
      isNewer,
      releaseUrl: manifest.homepage_url + '/releases/latest',
      // the name without version: see .github/workflows/release.yml
      zipUrl: manifest.homepage_url + '/releases/latest/download/supernova-youtube.zip',

      /** For the background script. Several pages opened at once make one request */
      check() {
         return current ??= request()
            .catch(err => console.debug('update check:', err.message))
            .finally(() => current = null);
      },

      latest,

      /** The release notes (Markdown) of this version, or an empty text */
      async notes(version) {
         const saved = (await browser.storage.local.get(NOTES_KEY))[NOTES_KEY];
         return saved?.version == version ? saved.text : '';
      },

      /** By the button of the settings page: at once, and it tells about an error. The same answer as "latest" */
      async checkNow() {
         await request();
         return latest();
      },

      /** No reminder about this version anymore. The next one is shown */
      dismiss: version => save({ dismissed: version }),

      /**
       * For the pages. Reports the new version, or null when there is none, now and after every change
       * @param {function} callback
       */
      watch(callback) {
         if (!isManualInstall) return;

         const refresh = () => Storage.getParams(async settings => {
            if (settings.disable_update_check) return callback(null);

            const { version, dismissed, nextCheckAt = 0 } = await load();
            callback(version && version != dismissed && isNewer(version, manifest.version) ? version : null);

            // later than in a day: the clock of the device was changed
            if (Date.now() >= nextCheckAt || nextCheckAt > Date.now() + DAY) {
               browser.runtime.sendMessage({ action: 'check-update' }).catch(() => { });
            }
         }, storageMethod);

         browser.storage.onChanged.addListener(refresh);
         refresh();
      },
   };
})();
