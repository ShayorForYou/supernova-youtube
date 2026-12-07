// Content script in the MAIN world (the page itself). Starts the plugins.
// Loaded last: after "plugins/NOVA.js", all plugins and "js/plugins.js".
(() => {
   const
      EVENT_REQUEST = 'nova-settings-request',
      EVENT_RESPONSE = 'nova-settings-response',
      isFrame = window.self !== window.top,
      isMobile = location.host == 'm.youtube.com';

   // Disabled the script if iframe in not "embed"
   if (isFrame && !location.pathname.startsWith('/embed') && !location.pathname.startsWith('/live_chat')) {
      return console.debug('iframe skiped:', location.pathname);
   }

   let app, prevURL = document.URL;

   const isURLChanged = () => (prevURL == document.URL) ? false : prevURL = document.URL;

   document.addEventListener(EVENT_RESPONSE, evt => {
      if (app) return; // once
      try {
         app = JSON.parse(evt.detail);
      } catch (err) {
         return console.error('settings are damaged:', err);
      }
      init();
   });
   // the settings may be loaded before this script was started (see js/bridge.js)
   document.dispatchEvent(new CustomEvent(EVENT_REQUEST));

   function init() {
      console.log('%c /* %s */', 'color:#0096fa; font-weight:bold;', app.app_name + ' v.' + app.app_ver);

      // Disabled the script if youtube is embedded
      if (isFrame && app.user_settings?.exclude_iframe) {
         return console.debug('processed in the iframe disable');
      }

      if (window.nova_plugins.length !== Plugins.list.length) {
         console.error(`plugins loaded: ${window.nova_plugins.length}/${Plugins.list.length}`);
      }

      if (app.user_settings?.report_issues) reflectException();

      // on page init
      if (document.readyState == 'loading') {
         document.addEventListener('DOMContentLoaded', run, { once: true });
      }
      else run();

      // on page updated url
      // Solution 1 (HTML). Skip first page transition
      if (isMobile) {
         window.addEventListener('transitionend', ({ target }) => target.id == 'progress' && isURLChanged() && run());
      }
      // Solution 2 (API)
      else {
         document.addEventListener('yt-navigate-start', () => isURLChanged() && run());

         // miniplayer fix (issue #145 of the original project)
         document.addEventListener('yt-action', evt => {
            if (location.pathname == '/watch'
               && (evt.detail?.actionName == 'yt-cache-miniplayer-page-action')
               && isURLChanged()
            ) {
               run();
            }
         });
      }

      window.addEventListener('popstate', () => isURLChanged() && run());
   }

   function run() {
      console.groupCollapsed('plugins status');

      Plugins.run({
         'user_settings': app.user_settings,
         'app_ver': app.app_ver,
         'issues_url': app.issues_url,
      });
   }

   function reflectException() {
      // used in "Plugins.run"
      window._pluginsCaptureException = ({ trace_name, err_stack, confirm_msg, app_ver }) => {
         const alertMsg = `Failure when async-call of one "${app.app_name}" plugin.\nDetails in the console\n\nOpen tab to report the bug?`;

         if (confirm(confirm_msg || alertMsg)) {
            const url = new URL(app.issues_url);
            url.searchParams.set('labels', 'bug');
            url.searchParams.set('template', 'bug_report.md');
            url.searchParams.set('title', trace_name);
            url.searchParams.set('body', [
               (app_ver || app.app_ver) + ' | ' + navigator.userAgent + ' [' + navigator.language + ']',
               document.URL,
               '```\n' + err_stack + '\n```',
            ].join('\n\n'));
            window.open(url.href, '_blank');
         }
      };

      // capture promise exception
      let asyncErrorReported;
      window.addEventListener('unhandledrejection', err => {
         const stack = err.reason?.stack?.toString();
         if (!stack?.includes(app.script_origin)) return; // not own error

         console.error('[PLUGIN ERROR]\n', err.reason, '\nPlease report the bug:', app.issues_url);

         // the dialog blocks the page: ask once per page load, the rest is in the console
         if (asyncErrorReported) return;
         asyncErrorReported = true;

         window._pluginsCaptureException({
            'trace_name': 'unhandledRejection',
            'err_stack': stack,
            // what failed and where: the user sees it without opening the console
            'confirm_msg': `Failure when async-call of one "${app.app_name}" plugin (extension ${app.app_ver}).\n\n`
               + stack.split('\n').slice(0, 4).map(line => line.trim().replace(app.script_origin, '')).join('\n')
               + '\n\nOpen tab to report the bug?',
         });
      });
   }
})();
