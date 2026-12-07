// Settings page of the userscript (see "buildSettingsPage" in scripts/build.mjs).
// The page has no access to the storage of the script manager.
// The userscript runs on this page too (see "setupConfigPage" in Userscript/user.js) and exchanges data by events:
//   "settings-sync" userscript => page. { plugins, settings, version } as JSON
//   "settings-save" page => userscript. Settings as JSON

let storeData = {};
let langCode = navigator.language.slice(0, 2);

// replaces the API of the extension
globalThis.browser = {
   i18n: {
      getMessage(key) {
         // names of directories in "_locales" differ from the codes used in plugins
         const locale = NOVA_LOCALES[{ 'ua': 'uk', 'zh': 'zh_CN' }[langCode] || langCode];
         return locale?.[key] ?? NOVA_LOCALES.en[key];
      },
   },
};

// eslint-disable-next-line no-unused-vars -- used by other scripts
const storageMethod = null;

// eslint-disable-next-line no-unused-vars -- used by other scripts
const Storage = {
   getParams: callback => callback(storeData),

   setParams(settings) {
      storeData = settings || {};
      document.dispatchEvent(new CustomEvent('settings-save', { detail: JSON.stringify(storeData) }));
   },
};

let isSynced;

// Registered before the same listener in "optionsBilder.js". Therefore it runs first
document.addEventListener('settings-sync', evt => {
   if (isSynced) return evt.stopImmediatePropagation(); // once
   isSynced = true;

   const { plugins, settings, version } = JSON.parse(evt.detail);

   // build the form
   window.nova_plugins = plugins.map(plugin => ({ ...plugin, _runtime() { } }));
   // fill form
   storeData = settings || {};
   if (storeData.lang_code) langCode = storeData.lang_code;

   localizePage();

   // add script info to open issues link
   document.body.querySelector('a[href$="issues/new"]')
      ?.addEventListener('click', ({ currentTarget }) => {
         const url = new URL(currentTarget.href);
         url.searchParams.set('body', version + ' | ' + navigator.userAgent);
         url.searchParams.set('labels', 'bug');
         url.searchParams.set('template', 'bug_report.md');
         currentTarget.href = url.href;
      });
}, { capture: true });

// the userscript did not respond
window.addEventListener('load', () => setTimeout(() => {
   if (isSynced) return;

   localizePage();
   document.body.classList.remove('preload');

   const notice = document.createElement('p');
   notice.textContent = 'The userscript "Supernova for YouTube" is not detected. Install or enable it in your script manager and reload this page.';
   notice.className = 'notice';
   (document.body.querySelector('.wrapper') || document.body).prepend(notice);
}, 2000));
