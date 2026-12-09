/* global movie_player -- globals of the YouTube page */
// for test:
// https://www.youtube.com/watch?v=Cm9YQVPNdB8 - 1:45
// https://www.youtube.com/watch?v=9xp1XWmJ_Wo - 1:00

window.nova_plugins.push({
   id: 'auto-buffer',
   title: 'Video preloading/buffering',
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
   run_on_pages: 'watch, embed',
   section: 'player',
   desc: 'Working while video is paused',
   // 'desc:zh': '',
   // 'desc:ja': '',
   // 'desc:ko': '',
   // 'desc:vi': '',
   // 'desc:id': '',
   // 'desc:es': '',
   // 'desc:pt': '',
   // 'desc:fr': '',
   // 'desc:it': '',
   // 'desc:tr': '',
   // 'desc:de': '',
   // 'desc:pl': '',
   // 'desc:ua': '',
   _runtime: user_settings => {

      const maxBufferSec = (+user_settings.auto_buffer_sec || 60); // 60sec

      const SELECTOR_CLASS_NAME = 'buffered';

      NOVA.css.push(
         `.${SELECTOR_CLASS_NAME} .ytp-swatch-background-color {
            background-color: ${user_settings.auto_buffer_color || '#ffa000'} !important;
         }`);

      let stopPreload = true;
      let saveCurrentTime = false;

      NOVA.waitSelector('#movie_player video')
         .then(video => {
            let isLive;

            // reset saveCurrentTime
            video.addEventListener('loadeddata', () => {
               saveCurrentTime = false;
               isLive = movie_player.getVideoData().isLive;
            });

            video.addEventListener('playing', function () {
               if (!this.paused && saveCurrentTime !== false) {
                  // console.debug('play', saveCurrentTime);
                  // console.debug('restore currentTime', saveCurrentTime);
                  this.currentTime = saveCurrentTime;
                  saveCurrentTime = false;
                  movie_player.classList.remove(SELECTOR_CLASS_NAME);
               }
            });

            // seek by hotkey
            // document.addEventListener('keyup', evt => {
            document.addEventListener('keydown', evt => {
               if (!video.paused || !saveCurrentTime) return;

               if (NOVA.currentPage != 'watch' && NOVA.currentPage != 'embed') return;
               if (NOVA.editableFocused(evt.target)) return;
               // if (evt.ctrlKey || evt.altKey || evt.shiftKey || evt.metaKey) return;

               if (evt.code == 'ArrowLeft' || evt.code == 'ArrowRight') reSaveTime();
            });

            // seek by mouse
            document.addEventListener('click', evt => {
               if (evt.isTrusted
                  && video.paused && saveCurrentTime
                  && evt.target.closest('.ytp-progress-bar')
               ) {
                  reSaveTime();
               }
            });

            function reSaveTime() {
               movie_player.classList.add(SELECTOR_CLASS_NAME);
               // if (video.paused && saveCurrentTime) {
               saveCurrentTime = video.currentTime;
               // }
            }

            // video.addEventListener('seeked', function () {
            //    if (this.paused
            //       && saveCurrentTime
            //       // && (this.currentTime > (saveCurrentTime + maxBufferSec))
            //       // && (this.currentTime < saveCurrentTime)
            //    ) {
            //       movie_player.classList.add(SELECTOR_CLASS_NAME);
            //       // console.debug('seeking');
            //       // saveCurrentTime = false;
            //    }
            // });

            // prevent update progressbar
            // video.addEventListener('timeupdate', function (evt) {
            //    console.debug('timeupdate', this.paused, saveCurrentTime);
            //    // save
            //    if (saveCurrentTime !== false) {
            //       if (el = document.body.querySelector('.ytp-chrome-bottom .ytp-swatch-background-color')) {
            //          // el.classList.add('a332');
            //          // restore
            //          // Object.assign(el.style, {
            //          //    position: 'absolute',
            //          //    left: 0,
            //          //    bottom: 0,
            //          //    width: '100%',
            //          //    height: '100%',
            //          //    'transform-origin': '0 0',
            //          //    'z-index': 34,
            //          // });
            //          el.classList.remove('ytp-play-progress');
            //          console.debug('saveCurrentTime / this.duration', saveCurrentTime / this.duration);
            //          // el.style.transform = `scaleX(${saveCurrentTime / this.duration})`;
            //       }
            //    }
            //    // restore
            //    else if (this.paused
            //       && saveCurrentTime === false
            //       // && document.body.querySelector('.ytp-play-progress').classList.contains('a332')
            //    ) {
            //       document.body.querySelector('.ytp-chrome-bottom .ytp-swatch-background-color[style]').classList.add('ytp-play-progress');
            //    }
            // });

            video.addEventListener('pause', recordBuffer.bind(video));
            video.addEventListener('progress', recordBuffer.bind(video));

            // autoBuffer
            function recordBuffer() {
               if (!this.paused || !this.buffered?.length) return; // not start buffered yet

               if (stopPreload) return;

               // Solution 1
               // for (let i = 0; i < this.buffered.length; i++) {
               //    if (this.currentTime > this.buffered.start(i)) {
               //       bufferedEnd = this.buffered.start(i);
               //       bufferedSeconds = this.currentTime - bufferedEnd;
               //       break;
               //    }
               // }
               // Solution 2
               const bufferedSeconds = this.buffered.end(this.buffered.length - 1);
               // const duration = player.getDuration();
               // movie_player.getVideoLoadedFraction() === (movie_player.getVideoBytesLoaded() / movie_player.getVideoBytesTotal());

               // save saveCurrentTime
               if (saveCurrentTime === false) {
                  movie_player.classList.add(SELECTOR_CLASS_NAME);
                  // movie_player.seekTo(bufferedSeconds);
                  // movie_player.pauseVideo();
                  // saveCurrentTime = movie_player.getCurrentTime();
                  saveCurrentTime = this.currentTime;
                  // console.debug('recordBuffer:', saveCurrentTime);
               }

               // buffered done
               if (saveCurrentTime && ((bufferedSeconds - saveCurrentTime) > maxBufferSec)) {
                  this.currentTime = saveCurrentTime;
                  movie_player.classList.remove(SELECTOR_CLASS_NAME);
                  return;
               }

               // duration aviable. Check max
               if (!isLive || !isNaN(this.duration)) {
                  // const bufferedPercent = movie_player.getDuration() * movie_player.getVideoLoadedFraction();
                  const bufferedPercent = bufferedSeconds / this.duration;
                  // percent = Math.min(1, Math.max(0, bufferedPercent) * 100;

                  // stop hit 90%
                  if (bufferedPercent > .9) {
                     movie_player.classList.remove(SELECTOR_CLASS_NAME); return;
                  }
               }

               this.currentTime = bufferedSeconds;
               // movie_player.seekTo(movie_player.getVideoLoadedFraction());

               // currentTime = this.currentTime;
               // bufferEl.style.transform = `scaleX(${this.buffered.end(i) / this.duration})`;
               // bufferEl.style.transform = `scaleX(${movie_player.getVideoLoadedFraction()})`;
               // }
            }
         });

      // insert button
      // A pill with the text "Preload" and a switch, after the time of the video. Looks like the time pill of the player:
      // the size comes from the variables of YouTube, so it changes with the player (theater, fullscreen, small window)
      NOVA.waitSelector('#movie_player .ytp-left-controls .ytp-time-display')
         .then(container => {
            const
               BTN_CLASS = 'nova-preload-button',
               btn = document.createElement('button');

            NOVA.css.push(
               `#movie_player .ytp-left-controls .${BTN_CLASS} {
                  position: relative;
                  display: inline-flex;
                  align-items: center;
                  gap: 10px;
                  flex-shrink: 0;
                  width: auto;
                  height: 36px;
                  margin-top: 6px;
                  padding: 0 12px 0 14px;
                  border-radius: 28px;
                  font: inherit;
                  font-size: 14px;
                  font-weight: 500;
                  line-height: 1;
                  color: #eee;
                  white-space: nowrap;
               }
               /* the switch of the settings page (css/options.css), dark theme: a slanted tab.
                  Off - an outline, on - filled, lit, with a glow around and "ON" */
               #movie_player .${BTN_CLASS} .${BTN_CLASS}-switch {
                  --w: 34px;
                  --h: 16px;
                  --accent: #3d9dff;
                  --glow: rgb(61 157 255 / .6);
                  position: relative;
                  flex: none;
                  width: var(--w);
                  height: var(--h);
                  border-radius: 4px;
                  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .45);
                  transform: skewX(-12deg);
                  transition: background-color .18s, box-shadow .28s;
               }
               /* knob */
               #movie_player .${BTN_CLASS} .${BTN_CLASS}-switch::before {
                  content: "";
                  position: absolute;
                  top: 3px;
                  left: 3px;
                  width: calc(var(--h) - 6px);
                  height: calc(var(--h) - 6px);
                  border-radius: 2px;
                  background-color: #fff;
                  opacity: .6;
                  transition: transform .26s cubic-bezier(.3, 1.45, .5, 1), opacity .18s;
               }
               #movie_player .${BTN_CLASS} .${BTN_CLASS}-switch::after {
                  content: "ON";
                  position: absolute;
                  top: 0;
                  left: 4px;
                  color: #fff;
                  font: 700 8px/var(--h) ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
                  letter-spacing: .04em;
                  text-shadow: none;
                  opacity: 0;
                  transform: translateX(8px);
                  transition: opacity .16s, transform .26s cubic-bezier(.3, 1.45, .5, 1);
               }
               #movie_player .${BTN_CLASS}:hover .${BTN_CLASS}-switch {
                  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .75);
               }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch {
                  background-color: var(--accent);
                  box-shadow: 0 0 0 1px var(--accent), 0 0 3px var(--glow), 0 0 12px var(--glow);
               }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch::before {
                  opacity: 1;
                  transform: translateX(calc(var(--w) - var(--h)));
               }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch::after {
                  opacity: 1;
                  transform: none;
               }
               #movie_player .${BTN_CLASS}[data-state="off"] .${BTN_CLASS}-label {
                  opacity: .7;
               }

               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS} {
                  height: var(--yt-delhi-pill-height, 48px);
                  margin-top: var(--yt-delhi-pill-top-height, 12px);
                  padding: 0 14px 0 16px;
                  background: var(--yt-sys-color-baseline--overlay-background-medium-light, rgba(0, 0, 0, .3));
                  backdrop-filter: var(--yt-frosted-glass-backdrop-filter-override, blur(16px));
                  text-shadow: rgba(0, 0, 0, .5) 0 0 2px;
               }
               #movie_player.ytp-delhi-modern.ytp-big-mode:not(.ytp-xsmall-width-mode) .ytp-left-controls .${BTN_CLASS} {
                  height: var(--yt-delhi-big-mode-pill-height, 56px);
                  margin-top: var(--yt-delhi-big-mode-pill-top-height, 20px);
                  font-size: 16px;
               }
               #movie_player.ytp-delhi-modern.ytp-xsmall-width-mode .ytp-left-controls .${BTN_CLASS} {
                  height: 40px;
               }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}::after {
                  content: "";
                  position: absolute;
                  inset: 4px;
                  border-radius: 28px;
                  pointer-events: none;
                  transition: background-color .2s cubic-bezier(.05, 0, 0, 1);
               }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}:hover::after {
                  background-color: var(--yt-sys-color-baseline--overlay-button-secondary, rgba(255, 255, 255, .1));
               }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}:active::after {
                  background-color: var(--yt-sys-color-baseline--overlay-tonal-hover, rgba(255, 255, 255, .2));
               }`);

            // "nova-right-custom-button": the same class as the buttons of other plugins (hidden in the pinned player)
            btn.classList.add('ytp-button', 'nova-right-custom-button', BTN_CLASS);
            btn.setAttribute('role', 'switch');

            const label = document.createElement('span');
            label.className = BTN_CLASS + '-label';
            label.textContent = 'Preload';

            const switchEl = document.createElement('span');
            switchEl.className = BTN_CLASS + '-switch';
            switchEl.setAttribute('aria-hidden', 'true');

            btn.append(label, switchEl);
            btn.addEventListener('click', togglePreload);

            container.after(btn);
            updateButton();

            // update the next video
            NOVA.waitSelector('#movie_player video')
               .then(video => {
                  video.addEventListener('loadeddata', () => {
                     // upd  state
                     stopPreload = movie_player.classList.contains('ad-showing') || !user_settings.auto_buffer_default;
                     updateButton();
                  });
               });

            function updateButton() {
               btn.dataset.state = stopPreload ? 'off' : 'on';
               btn.setAttribute('aria-checked', String(!stopPreload));
               btn.title = stopPreload
                  ? 'Preload is off. Click to load the video ahead while it is paused'
                  : 'Preload is on: the video loads ahead while it is paused';
            }

            function togglePreload() {
               stopPreload = !stopPreload;
               updateButton();

               NOVA.showOSD({
                  message: stopPreload ? 'Preload off' : 'Preload on',
                  source: 'auto-buffer',
               });

               if (stopPreload) {
                  // back to where the video was paused. "false": nothing was preloaded, the time is not changed
                  if (saveCurrentTime !== false) NOVA.videoElement.currentTime = saveCurrentTime;
                  movie_player.classList.remove(SELECTOR_CLASS_NAME);
               }

               // force reload state (UI fix)
               if (NOVA.videoElement.paused) {
                  NOVA.videoElement.play();
                  NOVA.videoElement.pause();
               }
            }
         });

   },
   options: {
      auto_buffer_sec: {
         _tagName: 'input',
         label: 'Sec',
         // 'label:zh': '',
         // 'label:ja': '',
         // 'label:ko': '',
         // 'label:vi': '',
         // 'label:id': '',
         // 'label:es': '',
         // 'label:pt': '',
         // 'label:fr': '',
         // 'label:it': '',
         // 'label:tr': '',
         // 'label:de': '',
         // 'label:pl': '',
         // 'label:ua': '',
         type: 'number',
         // type: 'time',
         // step: 1, // sec
         title: 'buffer time',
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
         placeholder: '10-300',
         step: 5,
         min: 30,
         max: 300, // 5min
         value: 60,
      },
      auto_buffer_default: {
         _tagName: 'select',
         label: 'Default state',
         // 'label:zh': '默认状态',
         // 'label:ja': 'デフォルト状態',
         // 'label:ko': '기본 상태',
         // 'label:vi': '',
         // 'label:id': 'Status default',
         // 'label:es': 'Estado predeterminado',
         // 'label:pt': 'Estado padrão',
         // 'label:fr': 'État par défaut',
         // 'label:it': 'Stato predefinito',
         // 'label:tr': 'Varsayılan',
         // 'label:de': 'Standardzustand',
         'label:pl': 'Stan domyślny',
         // 'label:ua': 'Cтан за замовчуваням',
         options: [
            {
               label: 'on', value: true, selected: true,
               // 'label:zh': '',
               // 'label:ja': '',
               // 'label:ko': '',
               // 'label:vi': '',
               // 'label:id': '',
               // 'label:es': '',
               // 'label:pt': '',
               // 'label:fr': '',
               // 'label:it': '',
               // 'label:tr': '',
               // 'label:de': '',
               // 'label:pl': '',
               // 'label:ua': 'грати',
            },
            {
               label: 'off', value: false,
               // 'label:zh': '',
               // 'label:ja': '',
               // 'label:ko': '',
               // 'label:vi': '',
               // 'label:id': '',
               // 'label:es': '',
               // 'label:pt': '',
               // 'label:fr': '',
               // 'label:it': '',
               // 'label:tr': '',
               // 'label:de': '',
               // 'label:pl': '',
               // 'label:ua': 'зупинити',
            },
         ],
      },
      auto_buffer_color: {
         _tagName: 'input',
         type: 'color',
         value: '#ffa000',
         label: 'Color',
         // 'label:zh': '颜色',
         // 'label:ja': '色',
         // 'label:ko': '색깔',
         // 'label:vi': '',
         // 'label:id': 'Warna',
         // 'label:es': 'Color',
         // 'label:pt': 'Cor',
         // 'label:fr': 'Couleur',
         // 'label:it': 'Colore',
         // 'label:tr': 'Renk',
         // 'label:de': 'Farbe',
         'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         // title: 'default - #ff0000',
      },
   }
});
