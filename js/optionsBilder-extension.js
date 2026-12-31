/* global UpdateCheck, SelfUpdate -- js/libs/update-check.js, js/libs/self-update.js */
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

// What is new in this version. Only headings and lists, and only as text: no HTML from the network.
// Returns false when there are no notes
async function showReleaseNotes(version, box) {
   const notes = await UpdateCheck.notes(version);
   let list;

   box.replaceChildren();
   for (const line of notes.replace(/<!--[\s\S]*?-->/g, '').split('\n').map(line => line.trim())) {
      if (!line || /full changelog/i.test(line)) continue;
      const
         [, marker, content] = line.match(/^([-*]\s|#+\s)?(.*)$/),
         isItem = /^[-*]/.test(marker),
         isHeading = marker?.startsWith('#') || /^\*\*[^*]+\*\*:?$/.test(line),
         el = document.createElement(isItem ? 'li' : isHeading ? 'b' : 'span');
      el.textContent = content.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '');

      if (!isItem) {
         list = null;
         box.append(el);
         continue;
      }
      if (!list) box.append(list = document.createElement('ul'));
      list.append(el);
   }
   box.hidden = !box.childElementCount;
   return !box.hidden;
}

// Installs a new release (js/libs/self-update.js). Returns the function that starts it, call it from a click
function initSelfUpdate() {
   const
      URL_PARAM = 'update',
      dialog = document.getElementById('update_dialog'),
      title = document.getElementById('update_title'),
      text = document.getElementById('update_text'),
      startBtn = document.getElementById('update_start'),
      closeBtn = document.getElementById('update_close');
   let isTab = false, isBusy = false, hasFolder = false;

   dialog.querySelector('a').href = UpdateCheck.releaseUrl;
   closeBtn.addEventListener('click', () => dialog.close());
   // Esc must not hide what is going on
   dialog.addEventListener('cancel', evt => isBusy && evt.preventDefault());

   async function run(getFolder) {
      if (isBusy) return;
      if (document.querySelector('.unSaved')) {
         text.textContent = 'You have unsaved changes. Save them first: the update closes this page.';
         return;
      }
      isBusy = startBtn.disabled = closeBtn.disabled = true;
      try {
         const folder = await getFolder();
         if (folder) await SelfUpdate.install(folder, status => text.textContent = status);
         else if (hasFolder) askFolder(false); // the access is not allowed anymore
      }
      catch (err) {
         console.warn('update failed:', err);
         text.textContent = err instanceof SelfUpdate.UpdateError
            ? err.message : `The update failed, try again. (${err.message})`;
         askFolder(await SelfUpdate.hasFolder(), text.textContent);
      }
      isBusy = startBtn.disabled = closeBtn.disabled = false;
   }

   function askFolder(isKnown, message) {
      hasFolder = isKnown;
      startBtn.textContent = hasFolder ? 'Update now' : 'Choose folder';
      text.textContent = message ?? (hasFolder ? 'Your settings are kept.'
         : 'Choose the folder you loaded Supernova from. This is needed only once. Your settings are kept.');
   }

   async function start(version) {
      // the popup closes when the window with folders opens, and a frame may not open it
      if (!isTab) {
         const url = new URL(browser.runtime.getURL(browser.runtime.getManifest().options_ui.page));
         url.searchParams.set(URL_PARAM, '');
         window.open(url.href);
         return;
      }
      title.textContent = `Update to ${version}`;
      askFolder(await SelfUpdate.hasFolder());
      await showReleaseNotes(version, document.getElementById('update_notes'));
      if (!dialog.open) dialog.showModal();
      startBtn.focus();
   }

   startBtn.addEventListener('click', () => run(hasFolder ? SelfUpdate.getFolder : SelfUpdate.chooseFolder));

   browser.tabs.getCurrent().then(async tab => {
      isTab = !!tab && window.top === window;
      const url = new URL(location.href);
      if (!isTab || !url.searchParams.has(URL_PARAM)) return;
      // once, not after a reload of the page
      url.searchParams.delete(URL_PARAM);
      history.replaceState(null, '', url.href);
      const version = await UpdateCheck.latest();
      if (version) start(version);
   });

   return start;
}

// Brave does not let a page write to a folder until its flag is on. Returns the function that tells about it
// and offers the zip to those who do not want the flag
function initBraveHint() {
   const
      dialog = document.getElementById('update_dialog'),
      text = document.getElementById('update_text'),
      openBtn = document.getElementById('update_start'),
      zipBtn = document.getElementById('update_zip');
   let address;

   // a link to "brave://" is blocked, a tab is not
   const offerToOpen = (label, url) => {
      openBtn.textContent = label;
      address = url;
   };

   dialog.querySelector('a').href = UpdateCheck.releaseUrl;
   openBtn.addEventListener('click', () => browser.tabs.create({ url: address }));
   document.getElementById('update_close').addEventListener('click', () => dialog.close());

   zipBtn.hidden = false;
   zipBtn.addEventListener('click', () => {
      const link = document.createElement('a');
      link.href = UpdateCheck.zipUrl;
      link.download = '';
      link.click();
      zipBtn.hidden = true;
      text.textContent = '1. Unpack the downloaded zip.\n'
         + '2. Replace the contents of the folder you loaded Supernova from. Keep the folder itself.\n'
         + '3. Open the extensions page and press the reload button of Supernova. Your settings are kept.';
      offerToOpen('Open extensions page', 'brave://extensions');
   });

   return async version => {
      await showReleaseNotes(version, document.getElementById('update_notes'));
      document.getElementById('update_title').textContent = `Update to ${version}`;
      text.textContent = 'Brave blocks one-click updates by default. To allow them, set "File System Access API" to Enabled and '
         + 'restart Brave. This is needed only once. Websites can then ask for access to your files too, and Brave will ask you each time.\n\n'
         + 'Or download the zip and replace the files yourself.';
      zipBtn.hidden = false;
      offerToOpen('Open Brave setting', 'brave://flags/#file-system-access-api');
      if (!dialog.open) dialog.showModal();
      openBtn.focus();
   };
}

// "Updates" in the tab "Other". Returns the function that shows the new version there, or null when there is none
function initUpdatesCard(startUpdate) {
   const
      status = document.getElementById('updates_status'),
      button = document.getElementById('updates_btn'),
      notesLink = document.getElementById('updates_notes'),
      notesDialog = document.getElementById('notes_dialog'),
      current = browser.runtime.getManifest().version;
   let version;

   document.getElementById('updates').hidden = false;
   notesLink.href = notesDialog.querySelector('a').href = UpdateCheck.releaseUrl;
   document.getElementById('notes_close').addEventListener('click', () => notesDialog.close());
   notesLink.addEventListener('click', async evt => {
      evt.preventDefault();
      const shown = version || current;
      if (!await showReleaseNotes(shown, document.getElementById('notes_text'))) return window.open(UpdateCheck.releaseUrl);
      document.getElementById('notes_title').textContent = `What's new in ${shown}`;
      notesDialog.showModal();
   });

   function show(newVersion) {
      version = newVersion;
      button.textContent = version ? `Update to ${version}` : 'Check for updates';
      button.classList.toggle('primary', !!version);
      if (version) status.textContent = `New version: ${version}`;
   }

   button.addEventListener('click', async () => {
      if (version) return startUpdate(version);
      button.disabled = true;
      status.textContent = 'Checking…';
      try {
         show(await UpdateCheck.checkNow());
         if (!version) status.textContent = 'You have the latest version';
      }
      catch (err) {
         console.debug('update check:', err.message);
         status.textContent = 'Could not reach GitHub. Try again later.';
      }
      button.disabled = false;
   });

   return show;
}

// send plugins form build
window.addEventListener('load', () => {
   document.dispatchEvent(new CustomEvent('settings-sync'));

   // links to the repository of this build
   const
      homepage = browser.runtime.getManifest().homepage_url,
      issuesLink = document.body.querySelector('a[href$="issues/new"]');

   document.querySelectorAll('[data-version]').forEach(el => el.textContent = browser.runtime.getManifest().version);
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
      const
         // the build for Firefox, which Ladybird uses, does not have js/libs/self-update.js
         { isSupported, isOffInBrave } = typeof SelfUpdate == 'undefined' ? {} : SelfUpdate,
         // without it the new version is downloaded by hand
         startUpdate = isSupported ? initSelfUpdate()
            : isOffInBrave ? initBraveHint()
               : () => window.open(UpdateCheck.releaseUrl),
         showInCard = initUpdatesCard(startUpdate);
      let version;

      link.href = UpdateCheck.releaseUrl;
      chip.querySelector('button').addEventListener('click', () => UpdateCheck.dismiss(version));

      UpdateCheck.watch(newVersion => {
         version = newVersion;
         if (version) text.textContent = i18n('update_available').replace('{version}', version);
         chip.hidden = !version;
         // there also when the reminder is hidden or turned off
         UpdateCheck.latest().then(showInCard);
      });

      if (isSupported || isOffInBrave) {
         link.addEventListener('click', evt => {
            evt.preventDefault();
            startUpdate(version);
         });
      }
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
