/* global movie_player -- globals of the YouTube page */
// for test:
// https://www.youtube.com/watch?v=eB6txyhHFG4 - many dislike count

window.nova_plugins.push({
   id: 'return-dislike',
   title: 'Show dislike count',
   // 'title:zh': '显示不喜欢计数',
   // 'title:ja': '嫌いな数を表示',
   // 'title:ko': '',
   // 'title:vi': '',
   // 'title:id': '',
   // 'title:es': '',
   // 'title:pt': '',
   // 'title:fr': '',
   // 'title:it': '',
   // 'title:tr': '',
   // 'title:de': '',
   // 'title:pl': '',
   // 'title:ua': '',
   run_on_pages: 'watch, -mobile',
   // restart_on_location_change: true,
   section: 'details-buttons',
   // opt_api_key_warn: true,
   desc: 'via by returnyoutubedislike.com',
   // 'title:zh': '',
   // 'title:ja': '',
   // 'title:ko': '',
   // 'title:vi': '',
   // 'title:id': '',
   // 'title:es': '',
   // 'title:pt': '',
   // 'title:fr': '',
   // 'title:it': '',
   // 'title:tr': '',
   // 'title:de': '',
   // 'title:pl': '',
   // 'title:ua': '',
   // 'plugins-conflict': 'details-buttons',
   _runtime: user_settings => {


      // alt1 - https://greasyfork.org/en/scripts/436115-return-youtube-dislike
      // alt2 - https://greasyfork.org/en/scripts/480949-show-youtube-like-dislike-ratios-in-video-descriptions
      // alt3 - https://greasyfork.org/en/scripts/473533-return-youtube-dislike-on-mobile
      // alt4 - https://greasyfork.org/en/scripts/483626-youtube-pro

      // fix conflict with [details-buttons] plugin
      if (user_settings.details_buttons_label_hide
         || user_settings.details_buttons_hide?.includes('like_dislike')
      ) {
         return;
      }

      const
         CACHE_PREFIX = 'nova-dislikes-count:',
         SELECTOR_ID = 'nova-dislikes-count',
         // the visible button under the video. There are other (hidden) dislike buttons: in the player and in an old layout
         SELECTOR_BTN = 'ytd-watch-metadata #actions dislike-button-view-model button';

      let shown; // { videoId, text, fullText } of the open video
      let metadataObserver;

      NOVA.runOnPageLoad(async () => {
         if (NOVA.currentPage != 'watch') return;

         const videoId = NOVA.queryURL.get('v') || movie_player.getVideoData().video_id;
         if (!videoId) return console.error('return-dislike videoId: empty', videoId);

         // the count of the previous video
         shown = null;
         document.querySelectorAll(`[id="${SELECTOR_ID}"]`).forEach(el => el.remove());

         const data = getFromCache(videoId) || await getDislikeCount(videoId);
         // another video was opened meanwhile, or no answer
         if (!data || videoId !== (NOVA.queryURL.get('v') || movie_player.getVideoData().video_id)) return;

         const
            // "abbr" gives a number (not a string) below 1000: compared with textContent in "render", it never matched and the observer looped forever
            number = String(NOVA.numberFormat.abbr(data.dislikes) || 0),
            percent = Math.trunc(data.dislikes * 100 / ((data.likes + data.dislikes) || 1)), // disliked
            fullText = `${number} (${percent}%)`;

         shown = {
            videoId,
            fullText,
            text: user_settings.return_dislike_percent_hide ? number : fullText,
         };
         render();
         keepRendered();
      });

      // YouTube draws the buttons again for a new video and after some actions: the count is put back.
      // The observer looks only at the block under the video
      function keepRendered() {
         if (metadataObserver) return;

         NOVA.waitSelector('ytd-watch-metadata')
            .then(metadata => {
               if (metadataObserver) return;
               metadataObserver = new MutationObserver(render);
               metadataObserver.observe(metadata, { childList: true, subtree: true });
               render(); // the buttons may be there already
            });
      }

      function render() {
         if (!shown || NOVA.currentPage != 'watch') return;

         const btn = document.body.querySelector(SELECTOR_BTN);
         if (!btn) return;

         let el = btn.querySelector(`#${SELECTOR_ID}`);
         if (!el) {
            // left in another button
            document.querySelectorAll(`[id="${SELECTOR_ID}"]`).forEach(old => old.remove());

            el = document.createElement('span');
            el.id = SELECTOR_ID;
            el.classList.add('style-scope', 'yt-formatted-string', 'bold');
            Object.assign(el.style, {
               'text-overflow': 'ellipsis',
               overflow: 'visible',
               'white-space': 'nowrap',
               'padding-left': '3px',
            });
            btn.append(el);
            btn.style.width = 'auto'; // fix width
         }
         // only real changes: a write changes the page and calls this observer again
         if (el.textContent !== shown.text) el.textContent = shown.text;
         if (btn.title !== shown.fullText) btn.title = shown.fullText; // the percentage stays in the tooltip
      }

      function getFromCache(videoId) {
         try {
            return JSON.parse(sessionStorage.getItem(CACHE_PREFIX + videoId));
         } catch {
            return null;
         }
      }

      async function getDislikeCount(videoId) {
         // https://www.returnyoutubedislike.com/docs/fetching
         // "NOVA.fetch" gives the parsed answer (or nothing if the request failed), not a Response
         const json = await NOVA.fetch(`https://returnyoutubedislikeapi.com/votes?videoId=${videoId}`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
         }).catch(() => null);

         if (!Number.isFinite(json?.dislikes)) return;

         const result = { 'likes': json.likes, 'dislikes': json.dislikes };
         sessionStorage.setItem(CACHE_PREFIX + videoId, JSON.stringify(result));
         return result;
      }

   },
   options: {
      return_dislike_percent_hide: {
         _tagName: 'input',
         label: 'Hide percentage',
         type: 'checkbox',
         title: 'Show only the number of dislikes',
      },
   },
});
