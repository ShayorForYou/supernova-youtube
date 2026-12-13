/* global insertSettingsButton -- js/libs/settings-button.js */
/* global GM_openInTab -- API of script managers */
console.log('%c /• %s •/', 'color:#0096fa; font-weight:bold;', GM_info.script.name + ' v.' + GM_info.script.version);

const
   configPage = BUILD_INFO.settingsPage, // defined on build (see scripts/build.mjs)
   configStoreName = 'user_settings',
   // kept here: without isolation from the page (depends on the script manager) the settings page replaces "window.nova_plugins"
   registeredPlugins = window.nova_plugins,
   storedSettings = GM_getValue(configStoreName, {}),
   user_settings = (storedSettings && typeof storedSettings === 'object') ? storedSettings : {};

actualizeStorageVer();

// Disabled script if youtube is embedded (is iframe)
if (user_settings.exclude_iframe && (window.self !== window.top)) {
   return console.warn(GM_info.script.name + ': processed in the iframe disable');
}

registerMenuCommand();

// is configPage
if (location.href.startsWith(configPage)) setupConfigPage();
else {
   // Disabled the script if iframe in not "embed" (is frame)
   if ((window.self !== window.top)
      && (!location.pathname.startsWith('/embed') && !location.pathname.startsWith('/live_chat'))
   ) {
      return console.warn('iframe skiped:', location.pathname);
   }

   if (!user_settings.disable_setting_button) insertSettingsButton({ href: configPage }); // js/libs/settings-button.js

   // is user_settings empty ("ver" is always saved)
   if (!Object.keys(user_settings).some(key => key != 'ver')) {
      if (confirm('Active plugins undetected. Open the settings page now?')) openTab(configPage);

      // default plugins settings
      Object.assign(user_settings, SettingsMigration.firstInstall);
      user_settings['report_issues'] = true;
      GM_setValue(configStoreName, user_settings);
   }
   else {
      Plugins.runEarly({ 'user_settings': user_settings, 'issues_url': BUILD_INFO.issuesUrl });
      appLander();

      // export conf. For compatibility with other scripts (read only)
      const exportedSettings = Object.assign({}, user_settings);
      [
         'user-api-key',
         'sponsor_block',
         'sponsor_block_category',
         'sponsor_block_url',
         'thumbs_filter_title_blocklist',
         'search_filter_channels_blocklist',
         'thumbs_hide_live_channels_exception',
         'comments_sort_blocklist',
         'download_video_mode',
         'video_unblock_region_domain',
      ]
         .forEach(key => delete exportedSettings[key]);
      unsafeWindow.nova_settings = exportedSettings;
   }
}

// The settings page (see Userscript/settings-page.js). Data is passed as JSON in events
function setupConfigPage() {
   // save. The form is serialized by the page
   document.addEventListener('settings-save', evt => {
      let newSettings;
      try {
         newSettings = JSON.parse(evt.detail);
      } catch (err) {
         return console.error('settings are damaged:', err);
      }
      if (!newSettings || typeof newSettings !== 'object' || Array.isArray(newSettings)) return;

      newSettings.ver = GM_info.script.version;
      console.debug(`update ${configStoreName}:`, newSettings);
      GM_setValue(configStoreName, newSettings);
   });

   // send plugins and settings to build the form
   const sync = () => document.dispatchEvent(
      new CustomEvent('settings-sync', {
         detail: JSON.stringify({
            'plugins': registeredPlugins, // functions ("_runtime") are not passed
            'settings': user_settings,
            'version': GM_info.script.version,
         }),
      }));

   if (document.readyState == 'complete') sync();
   else window.addEventListener('load', sync, { once: true });
}

function appLander() {
   // on page init
   if (document.readyState == 'loading') {
      document.addEventListener('DOMContentLoaded', appRun, { once: true });
   }
   else {
      appRun();
   }

   let prevURL = document.URL;
   const isURLChanged = () => prevURL == document.URL ? false : prevURL = document.URL;

   // on page updated url
   // Solution 1 (HTML). Skip first page transition
   if (location.host == 'm.youtube.com') {
      window.addEventListener('transitionend', ({ target }) => target.id == 'progress' && isURLChanged() && appRun());
   }
   // Solution 2 (API)
   else {
      document.addEventListener('yt-navigate-start', () => isURLChanged() && appRun());
      window.addEventListener('popstate', () => isURLChanged() && appRun());

      // miniplayer fix (issue #145 of the original project)
      document.addEventListener('yt-action', evt => {
         if (location.pathname == '/watch'
            && (evt.detail?.actionName == 'yt-cache-miniplayer-page-action')
            && isURLChanged()
         ) {
            appRun();
         }
      });
   }

   function appRun() {
      console.groupCollapsed('plugins status');

      Plugins.run({
         'user_settings': user_settings,
         'app_ver': GM_info.script.version,
         'issues_url': BUILD_INFO.issuesUrl,
      });
   }
}

function registerMenuCommand() {
   // A click in the menu of the script manager is not a click on the page: the browser blocks "window.open"
   // and file dialogs from it. Therefore the commands only open the settings page; import and export are its buttons
   GM_registerMenuCommand('Settings', () => openTab(configPage));
   GM_registerMenuCommand('Import / export settings', () => openTab(configPage + '?tabs=tab-other'));
}

// By the script manager: it is not stopped by the popup blocker
function openTab(url) {
   if (typeof GM_openInTab === 'function') GM_openInTab(url, { active: true });
   else window.open(url, '_blank');
}

// on update this script ver.
function actualizeStorageVer() {
   // skip same ver.
   if (GM_info.script.version == user_settings.ver) return;

   const { settings: migrated, renamed } = SettingsMigration.apply(user_settings);
   renamed.forEach(([oldKey, newKey]) => console.log('store key rename:', oldKey, '=>', newKey));

   Object.keys(user_settings).forEach(key => delete user_settings[key]);
   // save this ver. number
   Object.assign(user_settings, migrated, { 'ver': GM_info.script.version });

   GM_setValue(configStoreName, user_settings);
}

// used in "Plugins.run"
function _pluginsCaptureException({ trace_name, err_stack, confirm_msg, app_ver }) {
   if (confirm(confirm_msg || `Error in ${GM_info.script.name}. Open tab to report the bug?`)) {
      const url = new URL(BUILD_INFO.issuesUrl);
      url.searchParams.set('labels', 'bug');
      url.searchParams.set('template', 'bug_report.md');
      url.searchParams.set('title', trace_name);
      url.searchParams.set('body', [
         (app_ver || GM_info.script.version) + ' | ' + navigator.userAgent + ' [' + navigator.language + ']',
         document.URL,
         '```\n' + err_stack + '\n```',
      ].join('\n\n'));
      openTab(url.href);
   }
}

// Address of this script in a stack trace ("...userscript.html?name=...&id=...", depends on the script manager).
// Errors of the page and of other userscripts are not ours.
const ownSource = (() => {
   const frame = (new Error().stack || '').split('\n').find(line => /:\d+:\d+\)?\s*$/.test(line));
   return frame?.trim().replace(/^at\s+/, '').replace(/^.*?\(/, '').replace(/^.*@/, '').replace(/:\d+:\d+\)?$/, '') || null;
})();

let asyncErrorReported;
user_settings.report_issues && window.addEventListener('unhandledrejection', err => {
   const stack = (err.reason?.stack || err.stack)?.toString();

   if (ownSource && stack?.includes(ownSource) && !stack.includes('movie_player is not defined')) {
      console.error('[ERROR PROMISE]\n', err.reason, '\nPlease report the bug:', BUILD_INFO.issuesUrl);

      // the dialog blocks the page: ask once per page load, the rest is in the console
      if (asyncErrorReported) return;
      asyncErrorReported = true;

      _pluginsCaptureException({
         'trace_name': 'unhandledRejection',
         'err_stack': stack,
         // what failed and where: the user sees it without opening the console
         'confirm_msg': `Failure when async-call of one "${GM_info.script.name}" plugin (userscript ${GM_info.script.version}).\n\n`
            + stack.split('\n').slice(0, 4).map(line => line.trim().slice(0, 200)).join('\n')
            + '\n\nOpen tab to report the bug?',
      });
   }
});
