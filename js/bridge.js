/* global insertSettingsButton, createSettingsPanel, UpdateCheck -- js/libs/ */
// Content script in the ISOLATED world.
// The plugins run in the page (MAIN world, see js/main.js) and have no access to the extension API.
// This script gives them the user settings.
(() => {
   const
      EVENT_REQUEST = 'nova-settings-request',
      EVENT_RESPONSE = 'nova-settings-response',
      manifest = browser.runtime.getManifest();

   // The mobile site: the settings open in a panel over the page, elsewhere in a tab.
   // Made at once, not after the settings are loaded: it must be ready before the scripts of the site
   const panel = window.self === window.top && location.host == 'm.youtube.com' && createSettingsPanel({
      src: browser.runtime.getURL('/html/options.html?tabs=tab-plugins'),
      onReload: () => browser.runtime.sendMessage({ action: 'reload-tabs' }).catch(() => location.reload()),
   });

   let payload;

   // objects in "detail" do not pass between worlds in all browsers. Use string
   const send = () => document.dispatchEvent(new CustomEvent(EVENT_RESPONSE, { detail: payload }));

   // the page script started after the settings were loaded
   document.addEventListener(EVENT_REQUEST, () => payload && send());

   Storage.getParams(settings => {
      payload = JSON.stringify({
         'user_settings': settings,
         'app_name': manifest.name,
         'app_ver': manifest.version,
         'issues_url': manifest.homepage_url + '/issues/new',
         'script_origin': browser.runtime.getURL(''), // to detect own errors by stack trace
      });
      send();

      // The button that opens the settings: in the top bar of the site, not in embedded players and the chat.
      // Added here, not by the page scripts: it is there when no plugin is enabled too
      if (window.self === window.top
         && ['www.youtube.com', 'm.youtube.com'].includes(location.host)
         && !/^\/(embed|live_chat)/.test(location.pathname)
         && !settings.disable_setting_button
      ) {
         const button = insertSettingsButton({
            onClick() {
               try {
                  if (panel && browser.runtime.getManifest()) return panel.open(); // throws as "sendMessage" below
                  browser.runtime.sendMessage({ action: 'open-options' }).catch(() => { });
               } catch {
                  // the extension was updated or removed while the page is open
                  alert('Supernova was updated. Reload this page.');
               }
            },
         });
         // a new release: a dot on the button. The settings page has the link
         UpdateCheck.watch(button.setUpdate);
      }
   }, storageMethod);
})();
