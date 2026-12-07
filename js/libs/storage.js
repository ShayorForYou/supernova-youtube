// const storageMethod = 'local';
// eslint-disable-next-line no-unused-vars -- used by other scripts
const storageMethod = 'sync';

// eslint-disable-next-line no-unused-vars -- used by other scripts
const Storage = (() => {
   const
      nameApp = browser.runtime.getManifest().short_name,
      // "storage.sync" limits one item to 8KB. Bigger settings (long blocklists) are kept in "storage.local",
      // and "storage.sync" keeps only this flag
      OVERFLOW_FLAG = '__stored_in_local';

   return {
      /**
       * @param  {object|null} settings
       * @param  {string*} sync_type
       * @return {Promise<void>}
      */
      async setParams(settings, sync_type) {
         if (sync_type != 'sync') {
            return browser.storage.local.set({ [nameApp]: settings });
         }

         try {
            await browser.storage.sync.set({ [nameApp]: settings });
            await browser.storage.local.remove(nameApp);
         } catch (err) {
            console.warn('settings do not fit in "storage.sync", saved to "storage.local":', err.message);
            await browser.storage.local.set({ [nameApp]: settings });
            await browser.storage.sync.set({ [nameApp]: { [OVERFLOW_FLAG]: true } });
         }
      },

      /**
       * @param  {function} callback
       * @param  {string*} sync_type
       * @return {Promise<void>}
      */
      async getParams(callback, sync_type) {
         let settings;

         try {
            if (sync_type == 'sync') {
               settings = (await browser.storage.sync.get(nameApp))[nameApp];
            }
            if (sync_type != 'sync' || settings?.[OVERFLOW_FLAG]) {
               settings = (await browser.storage.local.get(nameApp))[nameApp];
            }
         } catch (err) {
            return console.error('settings load failed:', err);
         }

         callback(settings || {});
      },
   };
})();
