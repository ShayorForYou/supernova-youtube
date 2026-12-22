/* global movie_player -- globals of the YouTube page */

// Hides the picture and asks YouTube for the smallest one: there is no way to get a video without it.
// Nothing runs while it is off, except the listener of the hotkey.

window.nova_plugins.push({
   id: 'audio-only',
   title: 'Listen only button (saves battery and data)',
   desc: 'Hides the picture and keeps the sound, for music and podcasts. Uses much less battery and internet than watching',
   run_on_pages: 'watch, -mobile',
   section: 'player',
   _runtime: user_settings => {

      const
         CLASS = 'nova-audio-only',
         STORAGE = 'nova-audio-only', // of the tab: stays on after a reload
         QUALITY_STORAGE = 'yt-player-quality',
         hotkey = user_settings.audio_only_hotkey;

      let
         button,
         quality, // to restore
         isManual; // the button was used: it is not switched automatically after that

      NOVA.audioOnly = false; // read by the plugin "video-quality"

      NOVA.waitSelector('#movie_player .ytp-right-controls')
         .then(container => {
            NOVA.css.push(
               // as light as "display: none", but a click on the picture still pauses
               `#movie_player.${CLASS}:not(.ad-showing) video { content-visibility: hidden !important; }
               #movie_player.${CLASS}:not(.ad-showing)::before {
                  content: "";
                  position: absolute;
                  inset: 0;
                  background: linear-gradient(rgba(0, 0, 0, .5), rgba(0, 0, 0, .5)), #000 var(--nova-audio-poster) center / contain no-repeat;
               }
               .nova-audio-only-btn[aria-pressed=false] { opacity: .5; }`);
            NOVA.css.menu(); // the hint of the button
            NOVA.css.playerButtons();

            button = document.createElement('button');
            button.type = 'button';
            button.className = 'ytp-button nova-right-custom-button nova-audio-only-btn';
            button.append(createIcon());
            button.addEventListener('click', () => {
               isManual = true;
               toggle(!NOVA.audioOnly);
               NOVA.showOSD({ message: NOVA.audioOnly ? 'Listen only' : 'Picture is on', source: 'audio-only' });
            });
            container.prepend(button);

            let isSaved;
            try { isSaved = sessionStorage.getItem(STORAGE); }
            catch { /* no access */ }
            isManual = Boolean(isSaved);
            toggle(isSaved == 'on');

            // the next video: YouTube asks for the usual quality again
            movie_player.addEventListener('onStateChange', state => {
               if (NOVA.audioOnly && (state == 1 || state == 3)) apply();
            });
            if (user_settings.audio_only_for_music) {
               NOVA.runOnPageLoad(() => {
                  if (NOVA.currentPage != 'watch' || isManual) return;
                  NOVA.waitUntil(() => movie_player.getVideoData?.().video_id == NOVA.queryURL.get('v'), 500, 20)
                     .then(() => !isManual && toggle(Boolean(NOVA.isMusic())))
                     .catch(() => { });
               });
            }
            if (hotkey) {
               document.addEventListener('keyup', evt => {
                  if (NOVA.currentPage != 'watch' || NOVA.editableFocused(evt.target)) return;
                  if (evt.ctrlKey || evt.altKey || evt.shiftKey || evt.metaKey) return;
                  if ((hotkey.length === 1 ? evt.key : evt.code) === hotkey) button.click();
               });
            }
         });

      function toggle(is_on) {
         const wasOn = NOVA.audioOnly;
         NOVA.audioOnly = is_on;
         button.setAttribute('aria-pressed', is_on);
         button.setAttribute('aria-label', 'Listen only');
         button.setAttribute('tooltip', (is_on ? 'Show the picture' : 'Listen only: saves battery and data')
            + (hotkey ? ` (${hotkey.replace('Key', '')})` : ''));
         movie_player.classList.toggle(CLASS, is_on);

         if (is_on) apply();
         else if (wasOn) setQuality(quality || 'auto');

         if (!isManual) return;
         try { sessionStorage.setItem(STORAGE, is_on ? 'on' : 'off'); }
         catch { /* no access */ }
      }

      function apply() {
         const
            id = movie_player.getVideoData?.().video_id,
            current = movie_player.getPreferredQuality?.();
         if (id) movie_player.style.setProperty('--nova-audio-poster', `url("https://i.ytimg.com/vi/${id}/hqdefault.jpg")`);
         if (current == 'tiny') return;

         quality = user_settings['video-quality'] ? user_settings.video_quality : current;
         setQuality('tiny');
      }

      // YouTube remembers the quality for the next videos and tabs: the smallest one must not stay
      function setQuality(value) {
         let saved;
         try { saved = localStorage.getItem(QUALITY_STORAGE); }
         catch { /* no access */ }
         movie_player.setPlaybackQualityRange?.(value, value);
         try { saved === null ? localStorage.removeItem(QUALITY_STORAGE) : localStorage.setItem(QUALITY_STORAGE, saved); }
         catch { /* no access */ }
      }

      // headphones
      function createIcon() {
         const
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
            path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
         svg.setAttribute('viewBox', '-6 -6 36 36');
         svg.setAttribute('width', '100%');
         svg.setAttribute('height', '100%');
         path.setAttribute('fill', 'currentColor');
         path.setAttribute('d', 'M12 3a9 9 0 0 0-9 9v7a2 2 0 0 0 2 2h4v-8H5v-1a7 7 0 0 1 14 0v1h-4v8h4a2 2 0 0 0 2-2v-7a9 9 0 0 0-9-9z');
         svg.append(path);
         return svg;
      }

   },
   options: {
      audio_only_for_music: {
         _tagName: 'input',
         label: 'Turn on by itself for music',
         type: 'checkbox',
         title: 'Until you use the button in this tab',
      },
      audio_only_hotkey: {
         _tagName: 'select',
         label: 'Hotkey',
         options: [
            { label: 'none', /* value: false, */ }, // fill value if no "selected" mark another option
            // { label: 'none', value: false },
            // https://css-tricks.com/snippets/javascript/javascript-keycodes/
            // { label: 'ShiftL', value: 'ShiftLeft' },
            // { label: 'ShiftR', value: 'ShiftRight' },
            // { label: 'CtrlL', value: 'ControlLeft' },
            // { label: 'CtrlR', value: 'ControlRight' },
            // { label: 'AltL', value: 'AltLeft' },
            // { label: 'AltR', value: 'AltRight' },
            // { label: 'ArrowUp', value: 'ArrowUp' },
            // { label: 'ArrowDown', value: 'ArrowDown' },
            // { label: 'ArrowLeft', value: 'ArrowLeft' },
            // { label: 'ArrowRight', value: 'ArrowRight' },
            { label: 'A', value: 'KeyA' },
            { label: 'B', value: 'KeyB' },
            { label: 'C', value: 'KeyC' },
            { label: 'D', value: 'KeyD' },
            { label: 'E', value: 'KeyE' },
            { label: 'F', value: 'KeyF' },
            { label: 'G', value: 'KeyG' },
            { label: 'H', value: 'KeyH', selected: true },
            { label: 'I', value: 'KeyI' },
            { label: 'J', value: 'KeyJ' },
            { label: 'K', value: 'KeyK' },
            { label: 'L', value: 'KeyL' },
            { label: 'M', value: 'KeyM' },
            { label: 'N', value: 'KeyN' },
            { label: 'O', value: 'KeyO' },
            { label: 'P', value: 'KeyP' },
            { label: 'Q', value: 'KeyQ' },
            { label: 'R', value: 'KeyR' },
            { label: 'S', value: 'KeyS' },
            { label: 'T', value: 'KeyT' },
            { label: 'U', value: 'KeyU' },
            { label: 'V', value: 'KeyV' },
            { label: 'W', value: 'KeyW' },
            { label: 'X', value: 'KeyX' },
            { label: 'Y', value: 'KeyY' },
            { label: 'Z', value: 'KeyZ' },
            0, 1, 2, 3, 4, 5, 6, 7, 8, 9,
            ']', '[', '+', '-', ',', '.', '/', '<', ';', '\\',
         ],
      },
   },
});
