/* global UpdateCheck -- js/libs/update-check.js */
console.debug('init optionsBilder-extension.js');

// The form is built from "window.nova_plugins".
// In the built extension it is already here: "js/plugins-meta.js" holds the description of plugins without their code
// (see scripts/build.mjs). When the source folder is loaded as an extension, all plugins are loaded to register themselves.
// Created here: a plugin may be executed before "js/optionsBilder.js" (when the files are cached)
if (!window.nova_plugins) {
   window.nova_plugins = [];
   Plugins.list.forEach(plugin => {
      const script = document.createElement('script');
      script.src = browser.runtime.getURL('/plugins/' + plugin);
      script.async = false; // keep the order of the list
      script.addEventListener('error', () => console.error('plugin loading failed:', plugin));
      document.head.append(script);
   });
}

document.addEventListener('DOMContentLoaded', localizePage, { capture: true, once: true });

// send plugins form build
window.addEventListener('load', () => {
   document.dispatchEvent(new CustomEvent('settings-sync'));

   // links to the repository of this build
   const
      homepage = browser.runtime.getManifest().homepage_url,
      issuesLink = document.body.querySelector('a[href$="issues/new"]');

   document.getElementById('link_repo').href = homepage;
   document.getElementById('link_home').href = homepage;
   // add script info to open issues link
   issuesLink.href = homepage + '/issues/new';
   issuesLink.addEventListener('click', ({ currentTarget }) => {
      const url = new URL(currentTarget.href);
      url.searchParams.set('body', browser.runtime.getManifest().version + ' | ' + navigator.userAgent);
      url.searchParams.set('labels', 'bug');
      url.searchParams.set('template', 'bug_report.md');
      currentTarget.href = url.href;
   });

   // a new release on GitHub (js/libs/update-check.js)
   if (UpdateCheck.isManualInstall) {
      const
         chip = document.getElementById('update_chip'),
         link = chip.querySelector('a'),
         text = link.querySelector('span');
      let version;

      document.getElementById('update_check_row').hidden = false;
      link.href = UpdateCheck.releaseUrl;
      chip.querySelector('button').addEventListener('click', () => UpdateCheck.dismiss(version));

      UpdateCheck.watch(newVersion => {
         version = newVersion;
         if (version) text.textContent = i18n('update_available').replace('{version}', version);
         chip.hidden = !version;
      });
   }

   // export setting
   document.getElementById('settings_export')
      ?.addEventListener('click', () => {
         const manifest = browser.runtime.getManifest();

         Storage.getParams(user_settings => {
            const d = document.createElement('a');
            d.style.display = 'none';
            d.setAttribute('download', `${manifest.short_name || manifest.name}-backup.json`);
            d.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(JSON.stringify(user_settings)));
            document.body.append(d);
            d.click();
            console.debug('Settings file exported:', d.download);
            d.remove();
         }, storageMethod);
      });

   // import setting
   document.getElementById('settings_import')
      ?.addEventListener('click', () => {
         // check in popup
         if (document.body.clientWidth < 350) {
            if (confirm(i18n('opt_prompt_import_settings'))) {
               const urlOptionsPage = new URL(browser.runtime.getURL(browser.runtime.getManifest().options_ui.page));
               urlOptionsPage.searchParams.set('tabs', 'tab-other');
               window.open(urlOptionsPage.href);
            }
            return;
         }
         const f = document.createElement('input');
         f.type = 'file';
         f.accept = 'application/JSON';
         f.style.display = 'none';
         f.addEventListener('change', ({ target }) => {
            if (f.files.length !== 1) return alert('file empty');
            const rdr = new FileReader();
            rdr.addEventListener('load', async () => {
               try {
                  const imported = JSON.parse(rdr.result);
                  if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
                     throw new TypeError('settings must be an object');
                  }
                  // the file may be from an old version
                  await Storage.setParams(SettingsMigration.apply(imported).settings, storageMethod);
                  alert(i18n('opt_alert_import_successfully'));
                  Opt.openTab('tab-plugins', 'reload_page');
               }
               catch (err) { alert('Error parsing settings\n' + err.name + ': ' + err.message); }
            });
            rdr.addEventListener('error', () => alert('Error loading file\n' + rdr.error));
            rdr.readAsText(target.files[0]);
         });
         document.body.append(f);
         f.click();
         f.remove();
      });

   // reset setting
   document.getElementById('settings_reset')
      ?.addEventListener('click', async () => {
         if (confirm(i18n('opt_prompt_reset_settings'))) {
            await Storage.setParams({}, storageMethod);
            Opt.openTab('tab-plugins', 'reload_page');
         }
      });
}, { capture: true, once: true });
