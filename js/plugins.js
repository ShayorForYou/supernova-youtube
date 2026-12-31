// eslint-disable-next-line no-unused-vars -- used by other scripts
const Plugins = {
   list: [
      // 'plugins/_blank_plugin.js', // for example

      'player/auto-stop.js',
      'player/auto-pause.js',
      'player/embed-popup.js',
      'player/background-pause.js',
      'player/quality.js',
      'player/codec.js',
      'player/audio-only.js',
      'player/volume.js',
      'player/speed.js',
      'player/osd.js',
      'player/shorts-redirect.js',
      'player/resume-playback.js',
      'player/theater-mode.js',
      'player/auto-buffer.js',
      'player/resize-ratio.js',
      'player/pin.js',
      'player/pip-subtitles.js',
      'player/no-sleep.js',
      'player/unblock-region.js',
      'player/unblock-warn-content.js',
      'player/fullscreen-scroll.js',
      'player/sponsor-block.js',
      'player/zoom.js',
      // 'player/ad-skip-button.js',
      // 'player/fullscreen-on-playback.js',
      // 'player/-thumb-pause.js',
      // 'player/subtitle-lang.js',
      // 'player/next-autoplay.js',
      // 'player/block-embed.js',

      // 'player/subtitle-style.js',
      'player-control/subtitle.js',
      'player-control/control-below.js',
      'player-control/control-autohide.js',
      'player-control/progress-bar-color.js',
      'player-control/progress-bar-float.js',
      'player-control/embed-control.js',
      'player-control/hotkeys.js',
      'player-control/extra-hotkeys.js',
      'player-control/time-jump.js',
      'player-control/loop.js',
      'player-control/hide-elements.js',
      'player-control/quick-buttons.js',
      'player-control/save-for-channel.js',
      'player-control/time-remaining.js',
      'player-control/live-duration.js',
      'player-control/download-video.js',

      'thumbs/filter.js',
      'thumbs/block-title.js',
      'thumbs/block-channels.js',
      'thumbs/preview-clear.js',
      'thumbs/title-full.js',
      'thumbs/title-normalize.js',
      'thumbs/watched.js',
      'thumbs/not-interested.js',
      'thumbs/watch-later.js',
      'thumbs/row-count.js',
      'thumbs/title-lang.js',
      // 'thumbs/shorts-time.js',
      // 'thumbs/quality.js',
      // 'thumbs/rating.js',
      // 'thumbs/preview-stop.js',
      // 'thumbs/sort.js',
      // 'thumbs/sort.js',

      'other/smooth-mode.js',
      'other/scrollbar-hide.js',
      'other/title-time.js',
      'other/channel-trailer-stop.js',
      'other/channel-tab.js',
      'other/channel-play-all.js',
      'other/miniplayer-disable.js',
      'other/pages-clear.js',
      'other/rss.js',
      'other/scroll-to-top.js',
      'other/copy-url.js',
      'other/collapse-navigation-panel.js',
      // 'other/channel-thumbs-row.js',
      // 'other/dark-theme.js',
      // 'other/lang.js',

      'details/show-date.js',
      'details/videos-count.js',
      'details/description-expand.js',
      'details/buttons-hide.js',
      'details/ad-state.js',
      'details/auto-likes.js',
      'details/return-dislike.js',
      'details/description-dropdown.js',
      'details/transcript.js',
      'details/video-title-hashtag.js',
      'details/metadata-hide.js',
      'details/timestamps-scroll.js',
      'details/redirect-clear.js',
      'details/save-to-playlist.js',

      'comments/visibility.js',
      'comments/square-avatars.js',
      'comments/dropdown.js',
      'comments/expand.js',
      'comments/sort.js',

      'sidebar/related-visibility.js',
      'sidebar/livechat-visibility.js',
      'sidebar/toggle-mode.js',
      'sidebar/move-to-sidebar.js',
      'sidebar/channel-link.js',
      // 'sidebar/livechat-filter.js',

      'playlist/collapse.js',
      'playlist/extended.js',
      'playlist/auto-play-next.js',
      'playlist/duration.js',
      'playlist/reverse.js',
      'playlist/sort.js',
      // 'playlist/skip-liked.js',

      'header/search.js',
      'header/compact.js',
      'header/unfixed.js',
      'header/logo.js',
      'header/subscriptions-home.js',
   ],

   // Once per page load, as soon as the settings are known: before the page is loaded and before "run".
   // For the enabled plugins that have to change the page before its own scripts use it ("_document_start"),
   // on every page: the site changes pages without loading them
   runEarly: ({ user_settings, issues_url }) => {
      window.nova_plugins?.forEach(plugin => {
         if (typeof plugin?._document_start != 'function'
            || plugin.was_early_init
            || !user_settings?.hasOwnProperty(plugin.id)
         ) {
            return;
         }
         plugin.was_early_init = true;
         try {
            plugin._document_start(user_settings);
         } catch (err) {
            console.error(`[ERROR PLUGIN] ${plugin.id}\n${err.stack}\n\nPlease report the bug: ${issues_url || ''}`);
         }
      });
   },

   // The mobile site has its own navigation events, and none of the "yt-navigate-*" of the desktop site.
   // They are repeated under the desktop names: the plugins and the loader listen to one set of events
   followMobileNavigation() {
      if (location.host != 'm.youtube.com') return;

      const
         // "#searching", "#dialog": a panel over the same page
         pageURL = () => document.URL.split('#')[0],
         send = name => document.dispatchEvent(new CustomEvent(name));
      let prevURL = pageURL();

      const sendStart = () => {
         if (prevURL == pageURL()) return;
         prevURL = pageURL();
         send('yt-navigate-start');
      };
      window.addEventListener('state-change', sendStart); // the address is new, the page is not drawn yet
      window.addEventListener('state-navigateend', () => {
         sendStart();
         send('yt-navigate-finish');
      });
   },

   run: ({ user_settings, app_ver, issues_url }) => {
      // console.debug('plugins.run', ...arguments);
      if (!window.nova_plugins?.length) return console.error('nova_plugins empty', window.nova_plugins);
      if (!user_settings) return console.error('user_settings empty', user_settings);

      // alt - DetectPageType() (https://greasyfork.org/en/scripts/6034-youtube-hd-override)

      // error 404. Open the channel and refresh page (press F5)
      // https://www.youtube.com/@glp (https://www.youtube.com/channel/UCM8XzXipyTsylZ_WsGKmdKQ)
      // https://www.youtube.com/@divr (https://www.youtube.com/channel/UC7tD6Ifrwbiy-BoaAHEinmQ)

      NOVA.currentPage = (function () {
         // Solution 1. Optimize
         const
            pathnameArray = location.pathname.split('/').filter(Boolean),
            { page, channelTab } = identifyCurrentPage(pathnameArray[0], pathnameArray.pop());

         NOVA.channelTab = channelTab;

         return page;
         // Solution 2. Clearly
         // const
         //    pathnameArray = location.pathname.split('/').filter(Boolean),
         //    [page, channelTab] = [pathnameArray[0], pathnameArray.pop()];
         // // https://www.youtube.com/@channel/search?query=11
         // // NOVA.channelTab = ['featured', 'videos', 'shorts', 'streams', 'podcasts', 'playlists', 'community', 'channels', 'about', 'search'].includes(channelTab) ? channelTab : false;

         // // Excluding channelId (https://www.youtube.com/channel/UCE5yTn9ljzSnC_oMp9Jnckg). Error in emdeb - https://www.youtube.com/embed/H-3fre7943U?enablejsapi=1&wmode=opaque&autoplay=1
         // // NOVA.channelTab = channelTab?.startsWith('UC') ? false : channelTab;

         // // fix for "/[A-Z\d_]/.test(page)" (https://www.youtube.com/live_chat, https://www.youtube.com/live_chat_replay)
         // if (page?.includes('live_chat')) return 'live_chat';

         // // fix non-standard link:
         // // https://www.youtube.com/pencilmation
         // // https://www.youtube.com/rhino
         // return (NOVA.channelTab
         //       || ['channel', 'c', 'user'].includes(page)
         //       || page?.startsWith('@') // https://www.youtube.com/@ALBO
         //       || /[A-Z\d_]/.test(page) // containsUppercase(without unicode) https://www.youtube.com/ProTradingSkills and number - https://www.youtube.com/deadp47, underline - https://www.youtube.com/live_games_it
         //       // https://www.youtube.com/clip/Ugkx2Z62NxoBfx_ZR2nIDpk3F2f90TV4_uht
         //    ) ? 'channel' : (page == 'clip') ? 'watch' : page || 'home';
      })();
      // console.debug('NOVA.currentPage:', NOVA.currentPage);

      NOVA.isMobile = location.host == 'm.youtube.com';

      let logTableArray = [],
         logTableStatus,
         logTableTime;

      // console.groupCollapsed('plugins status');

      window.nova_plugins?.forEach(plugin => {
         const pagesAllowList = plugin?.run_on_pages?.split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
         // reset logTable
         logTableTime = 0;
         logTableStatus = false;

         if (!pluginChecker(plugin)) {
            console.error('Plugin invalid\n', plugin);
            alert('Plugin invalid: ' + plugin?.id);
            logTableStatus = 'INVALID';
         }
         else if (plugin.was_init && !plugin.restart_on_location_change) {
            logTableStatus = 'skiped';
         }
         else if (!user_settings.hasOwnProperty(plugin.id)) {
            logTableStatus = 'off';
         }
         else if (
            (
               pagesAllowList?.includes(NOVA.currentPage)
               || (pagesAllowList?.includes('*') && !pagesAllowList?.includes('-' + NOVA.currentPage))
            )
            && (!NOVA.isMobile || (NOVA.isMobile && !pagesAllowList?.includes('-mobile')))
         ) {
            try {
               const startTableTime = performance.now();
               plugin.was_init = true;
               plugin._runtime(user_settings);
               // plugin._runtime.apply(plugin, [user_settings])
               logTableTime = +((performance.now() - startTableTime).toFixed(2));
               logTableStatus = true;

            } catch (err) {
               console.groupEnd('plugins status'); // out-of-group display
               console.error(`[ERROR PLUGIN] ${plugin.id}\n${err.stack}\n\nPlease report the bug: ${issues_url || ''}`);

               if (user_settings.report_issues && typeof _pluginsCaptureException === 'function') {
                  _pluginsCaptureException({
                     'trace_name': plugin.id,
                     'err_stack': err.stack,
                     'app_ver': app_ver,
                     'confirm_msg': `ERROR in Supernova for YouTube\n\nCrash plugin: "${plugin.title || plugin.id}"\nPlease report the bug or disable the plugin\n\nSend the bug report to developer?`,
                  });
               }

               console.groupCollapsed('plugins status'); // resume console group
               logTableStatus = 'ERROR';
            }
         }

         logTableArray.push({
            'launched': logTableStatus,
            'name': plugin?.id,
            'time init (ms)': logTableTime,
         });
      });
      console.table(logTableArray);
      console.groupEnd('plugins status');

      function identifyCurrentPage(page = 'home', channel_tab) {
         switch (page) {
            case '': page = 'home'; break;

            case 'live_chat':
            case 'live_chat_replay':
               page = 'live_chat'; break;

            // channel
            case 'channel':
            case 'c':
            case 'user':
               page = 'channel';
               break;

            // watch
            case 'watch':
            case 'clip':
            case 'live':
               page = 'watch';
               break;

            default:
               // if (page?.includes('live_chat')) page = 'live_chat';
               if (page?.startsWith('@') // https://www.youtube.com/@ALBO
                  || /[A-Z\d_]/.test(page) // containsUppercase(without unicode)) (skip - https://www.youtube.com/kansas)
               ) {
                  page = 'channel';
               }
               break;
         }

         switch (channel_tab) {
            case 'featured':
            case 'videos':
            case 'shorts':
            case 'streams':
            case 'podcasts':
            case 'releases':
            case 'playlists':
            case 'community':
            // case 'membership':
            // case 'store':
            // case 'courses':
            // falls through
            case 'channels':
            case 'about':
            case 'search': // https://www.youtube.com/@channel/search?query=11
               page = 'channel';
               break;
            default:
               if (channel_tab?.startsWith('UC')) page = 'channel';
               channel_tab = false;
               break;
         }

         return {
            'page': page,
            'channelTab': channel_tab,
         };
      }

      function pluginChecker(plugin) {
         const result = plugin?.id && plugin.run_on_pages && 'function' === typeof plugin._runtime;
         if (!result) {
            console.error('plugin invalid:\n', {
               'id': plugin?.id,
               'run_on_pages': plugin?.run_on_pages,
               '_runtime': 'function' === typeof plugin?._runtime,
            });
         }
         return result;
      }
   },
}
