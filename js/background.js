/* global PAGE_SCRIPTS, UpdateCheck -- js/plugins-index.js, js/libs/update-check.js */
// Background script (Manifest V3). A service worker in Chromium. In Firefox, which has no service workers
// for extensions, a background page that is unloaded when idle: there the manifest lists these scripts
// (see "buildFirefoxManifest" in scripts/build.mjs)
if (typeof importScripts == 'function') {
   importScripts(
      '/js/libs/browser-support.js', '/js/libs/storage.js', '/js/libs/settings-migration.js', '/js/libs/update-check.js', '/js/plugins-index.js',
   );
}

// The scripts of the page (MAIN world) are not listed in manifest.json. Only the enabled plugins are loaded into
// YouTube pages: a plugin that is off costs nothing. The browser keeps this registration between sessions,
// but not when the extension is updated. It is checked every time the background script starts and when the settings change.
const PAGE_SCRIPT_ID = 'page';

let syncQueue = Promise.resolve();

// one at a time: two registrations with the same id fail
function syncPageScripts() {
   return syncQueue = syncQueue
      .then(() => new Promise(resolve => Storage.getParams(resolve, storageMethod)))
      .then(registerPageScripts)
      .catch(err => console.error('page scripts are not registered:', err));
}

async function registerPageScripts(settings) {
   const
      // as "Plugins.run" (js/plugins.js) decides: the setting exists
      enabled = Object.keys(PAGE_SCRIPTS.plugins).filter(id => Object.hasOwn(settings, id)),
      [current] = await browser.scripting.getRegisteredContentScripts({ ids: [PAGE_SCRIPT_ID] });

   if (!enabled.length) {
      if (current) await browser.scripting.unregisterContentScripts({ ids: [PAGE_SCRIPT_ID] });
      return;
   }

   const
      // the same pages as the bridge (js/bridge.js) that gives the settings to these scripts
      { matches, exclude_matches } = browser.runtime.getManifest().content_scripts[0],
      script = {
         id: PAGE_SCRIPT_ID,
         js: [...PAGE_SCRIPTS.head, ...enabled.map(id => PAGE_SCRIPTS.plugins[id]), ...PAGE_SCRIPTS.tail],
         matches,
         excludeMatches: exclude_matches,
         runAt: 'document_start',
         allFrames: true,
         world: 'MAIN',
         persistAcrossSessions: true,
      };

   if (!current) return browser.scripting.registerContentScripts([script]);
   if (current.js.join() !== script.js.join()) return browser.scripting.updateContentScripts([script]);
}

browser.storage.onChanged.addListener(syncPageScripts);

browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
   switch (message?.action) {
      // the button in the top bar of YouTube (js/libs/settings-button.js)
      case 'open-options':
         browser.runtime.openOptionsPage();
         break;

      // the button "Reload YouTube tabs" of the settings page. Answers how many tabs are reloaded
      case 'reload-tabs':
         reloadYouTubeTabs()
            .then(sendResponse, err => {
               console.error('tabs are not reloaded:', err);
               sendResponse(0);
            });
         return true; // the answer comes later

      // a page is opened and the last check is old (js/libs/update-check.js)
      case 'check-update':
         UpdateCheck.check().then(() => sendResponse());
         return true; // keeps this script running until then
   }
});

async function reloadYouTubeTabs() {
   // the reloaded page gets the scripts of the plugins that are on now
   await syncPageScripts();
   const tabs = await browser.tabs.query({ url: ['https://www.youtube.com/*', 'https://m.youtube.com/*'] });
   await Promise.all(tabs.map(tab => browser.tabs.reload(tab.id)));
   return tabs.length;
}

syncPageScripts();

browser.runtime.onInstalled.addListener(details => {
   const manifest = browser.runtime.getManifest();
   console.debug(`app ${details.reason} ${details.previousVersion} to ${manifest.version}`);

   Storage.getParams(async settings => {
      // to a new user everything is new: the settings page does not show "What's new" (js/optionsBilder.js)
      if (details.reason == 'install') await browser.storage.local.set({ fresh_install: true });
      else await browser.storage.local.remove('fresh_install');

      switch (details.reason) {
         case 'install':
            // settings are not empty if the browser has synced them from another device
            if (!Object.keys(settings).length) {
               await Storage.setParams({ ...SettingsMigration.firstInstall }, storageMethod);
               browser.runtime.openOptionsPage();
            }
            break;

         case 'update': {
            const { settings: migrated, renamed, keptOff } = SettingsMigration.apply(settings);
            if (renamed.length || keptOff.length) {
               renamed.forEach(([oldKey, newKey]) => console.log('store key rename:', oldKey, '=>', newKey));
               await Storage.setParams(migrated, storageMethod);
            }
            break;
         }
      }
      // the update removed the registration
      syncPageScripts();

      // updated from the settings page (js/libs/self-update.js), which was closed by it
      const { self_updated } = await browser.storage.local.get('self_updated');
      if (self_updated) {
         await browser.storage.local.remove('self_updated');
         browser.runtime.openOptionsPage();
      }
   }, storageMethod);
});
