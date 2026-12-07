// Service worker (Manifest V3)
importScripts('/js/libs/browser-support.js', '/js/libs/storage.js', '/js/libs/settings-migration.js');

browser.runtime.onInstalled.addListener(details => {
   const manifest = browser.runtime.getManifest();
   console.debug(`app ${details.reason} ${details.previousVersion} to ${manifest.version}`);

   Storage.getParams(async settings => {
      switch (details.reason) {
         case 'install':
            // settings are empty - no plugin is active
            if (!Object.keys(settings).length) browser.runtime.openOptionsPage();
            break;

         case 'update': {
            const { settings: migrated, renamed } = SettingsMigration.apply(settings);
            if (!renamed.length) break;

            renamed.forEach(([oldKey, newKey]) => console.log('store key rename:', oldKey, '=>', newKey));
            await Storage.setParams(migrated, storageMethod);
            break;
         }
      }
   }, storageMethod);
});
