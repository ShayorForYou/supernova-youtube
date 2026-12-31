// Tells that there is a new release on GitHub.
// Only for the extension installed from the zip: the stores of browsers and script managers update by themselves.
// The pages read the saved answer. The background script asks GitHub, at most once a day, and only while
// YouTube or the settings page is opened: there is no timer.
// The version is in a file on GitHub Pages (.github/workflows/release.yml writes it). The API of GitHub allows 60 requests
// per hour for one IP address, which a VPN or an office shares: it is asked only for the notes of a new version,
// and for the version when the file is not available.
// eslint-disable-next-line no-unused-vars -- used by other scripts
const UpdateCheck = (() => {
   const
      STORE_KEY = 'update_check', // in "storage.local": { nextCheckAt, version, dismissed, apiBlockedUntil }
      NOTES_KEY = 'update_notes', // { version, text }. Apart: YouTube pages read the first one and do not need the text
      HOUR = 60 * 60 * 1000,
      DAY = 24 * HOUR,
      manifest = browser.runtime.getManifest(),
      [, OWNER, REPO] = new URL(manifest.homepage_url).pathname.split('/'),
      API_URL = `https://api.github.com/repos/${OWNER}/${REPO}/releases`,
      PAGES_URL = `https://${OWNER.toLowerCase()}.github.io/${REPO}`,
      FETCH_OPTIONS = { credentials: 'omit', referrerPolicy: 'no-referrer' },
      TIMEOUT = 15 * 1000,
      // a store adds "update_url" to the manifest. In Firefox an add-on is installed only from its store.
      // Ladybird runs the build for Firefox, but installs it from a file and does not update it
      isManualInstall = !manifest.update_url
         && (!browser.runtime.getURL('').startsWith('moz-extension:') || navigator.userAgent.includes('Ladybird'));

   const load = async () => (await browser.storage.local.get(STORE_KEY))[STORE_KEY] || {};
   const save = async changes => browser.storage.local.set({ [STORE_KEY]: { ...await load(), ...changes } });

   const loadNotes = async () => (await browser.storage.local.get(NOTES_KEY))[NOTES_KEY];

   /** "2.0.10" is newer than "2.0.9" */
   function isNewer(version, than) {
      const [a, b] = [version, than].map(text => text.split('.').map(Number));
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
         if ((a[i] || 0) != (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
      }
      return false;
   }

   /** When the API may be asked again, if this answer tells about its limit. Otherwise 0 */
   function getBlockedUntil({ status, headers }) {
      if (status != 403 && status != 429) return 0;
      const
         now = Date.now(),
         seconds = +headers.get('retry-after'),
         reset = headers.get('x-ratelimit-remaining') === '0' && +headers.get('x-ratelimit-reset') * 1000,
         until = seconds ? now + seconds * 1000 : reset || now + HOUR;
      // the clock of the device may be wrong
      return Math.min(Math.max(until, now + 60 * 1000), now + DAY);
   }

   /** @param {string} path - "latest" or "tags/v1.2.3" */
   async function askApi(path, timeout = TIMEOUT) {
      const { apiBlockedUntil = 0 } = await load();
      if (Date.now() < apiBlockedUntil && apiBlockedUntil <= Date.now() + DAY) {
         await save({ nextCheckAt: apiBlockedUntil });
         throw new Error('the limit of GitHub');
      }

      const response = await fetch(`${API_URL}/${path}`, { ...FETCH_OPTIONS, signal: AbortSignal.timeout(timeout) });
      if (!response.ok) {
         const until = getBlockedUntil(response);
         if (until) await save({ apiBlockedUntil: until, nextCheckAt: until });
         throw new Error('GitHub answered ' + response.status);
      }
      const release = await response.json(), version = parseVersion(release.tag_name);
      await browser.storage.local.set({ [NOTES_KEY]: { version, text: String(release.body || '').slice(0, 5000) } });
      return version;
   }

   function parseVersion(text) {
      const version = String(text).replace(/^v/, '');
      if (!/^\d+(\.\d+)*$/.test(version)) throw new Error('unknown version: ' + version);
      return version;
   }

   async function askPages() {
      // "no-cache": asks whether the file is changed, the answer without changes is empty
      const response = await fetch(`${PAGES_URL}/latest.json`, { ...FETCH_OPTIONS, cache: 'no-cache', signal: AbortSignal.timeout(TIMEOUT) });
      if (!response.ok) throw new Error('GitHub Pages answered ' + response.status);
      return parseVersion((await response.json()).version);
   }

   async function request() {
      // the next try if this one fails, for example without network. The limit of GitHub sets its own time
      await save({ nextCheckAt: Date.now() + HOUR });

      const version = await askPages().catch(err => {
         console.debug('update check:', err.message);
         return askApi('latest');
      });
      await save({ nextCheckAt: Date.now() + DAY, version });

      // once for a new version. Without the notes the update is offered too
      if (isNewer(version, manifest.version) && (await loadNotes())?.version != version) {
         await askApi('tags/v' + version).catch(err => console.debug('release notes:', err.message));
         await save({ nextCheckAt: Date.now() + DAY });
      }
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

      /** The release notes (Markdown) of this version, or an empty text. Not saved yet: asks for them, after a click */
      async notes(version) {
         if ((await loadNotes())?.version != version) {
            // short: without the notes the click opens a tab, which the browser allows only for some seconds
            await askApi('tags/v' + version, 4000).catch(err => console.debug('release notes:', err.message));
         }
         const saved = await loadNotes();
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
