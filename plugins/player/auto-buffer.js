/* global movie_player, unsafeWindow -- globals of the YouTube page, of the userscript */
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
   desc: 'Loads the next minutes of the video at once, also while it is paused. The video and the progress bar are not moved',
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
   _document_start(user_settings) {

      // The video is never moved: the player itself is made to load further. It asks for the next part while less is loaded than
      // the smallest of: the seconds and the bytes of its settings, and the target that the server sends with every answer.
      // 1. The settings are changed while it works ("steerPlayer"): the length chosen by the user. The player reads them
      //    again and again, so a click on "Preload" works at once, also while the video is paused.
      // 2. The targets of the server (about 15-40 sec) are raised in its answers ("editPolicy").
      //    The browser holds only 150 MB of video (Firefox 100 MB). The player keeps what is loaded further in its memory
      //    and gives it to the browser during the playback.
      // 3. The server sends only what is needed near the time of playback. In the requests this time is changed
      //    to the end of the loaded part, and the next minutes come at once ("setTimeMs").
      // The player sends 20 requests in 10 sec at most, then a seek waits for the next 10 sec: half of them is left for it.
      // Do not answer the player instead of the server: after an answer without video it waits, and freezes after a seek.
      // The first request is sent before the page is loaded: "_runtime" is too late for all of this.
      const
         STORAGE = 'nova-preload', // the choice made in the player
         TO_THE_END = 0,
         REQUESTS_MAX = 10, // in REQUESTS_MS
         REQUESTS_MS = 10 * 1000, // counted by the clock, as the player does
         MARGIN_SEC = 10, // so much of the loaded part the server does not know about
         SOUND_FORMATS = [139, 140, 141, 171, 172, 249, 250, 251, 256, 258, 325, 327, 328, 338, 380, 599, 600, 773, 774],
         NO_LIMIT_SEC = 24 * 60 * 60,
         BROWSER_BYTES = 90 * 1024 * 1024, // given to the browser, the player: 20-35 MB
         TOTAL_BYTES = 500 * 1024 * 1024, // with what waits in the memory of the player
         page = (typeof unsafeWindow === 'object') ? unsafeWindow : window, // userscript: the player uses the objects of the page
         defaults = {
            isOn: user_settings.auto_buffer_default !== false, // not saved yet: on
            minutes: toMinutes(user_settings.auto_buffer_min) ?? 5,
         };

      let
         { isOn, minutes } = getSaved(),
         serverTargetSec = 15, // of the last answer: works while Preload is off
         isSteered = false, // the settings of the player are found
         lastRequestAt = 0,
         requests = { period: 0, count: 0 },
         downloaded; // { start, end, video }, sec: with what waits in the memory of the player

      function toMinutes(value) {
         return (value === '' || value == null || !(+value >= 0)) ? undefined : Math.min(+value, 24 * 60);
      }

      // The choice in the player is remembered until the settings of the plugin are changed
      function getSaved() {
         try {
            const saved = JSON.parse(localStorage.getItem(STORAGE));
            if (saved?.defaults === JSON.stringify(defaults)) return { isOn: Boolean(saved.isOn), minutes: toMinutes(saved.minutes) ?? defaults.minutes };
         }
         catch { /* no access */ }
         return defaults;
      }

      function save() {
         try { localStorage.setItem(STORAGE, JSON.stringify({ isOn, minutes, defaults: JSON.stringify(defaults) })); }
         catch { /* no access */ }
      }

      const originalFetch = page.fetch;
      page.fetch = async function (input, options) {
         const url = String(input?.url || input);
         if (!url.includes('/videoplayback') || !url.includes('sabr=1') || !isVideo()) return originalFetch.apply(this, arguments);

         let request = input;
         try {
            if (isOn && input instanceof page.Request) {
               const
                  body = new Uint8Array(await input.clone().arrayBuffer()),
                  time = getVideo()?.currentTime || 0,
                  timeMs = getTimeMs(body);
               // not the time of this video: the player loads the next one in advance, or has just been moved
               if (Math.abs(timeMs - time * 1000) < 3000) {
                  downloaded = getDownloaded(body, timeMs);
                  const end = downloaded?.end || getLoaded().end;
                  if (end - time > MARGIN_SEC) request = new page.Request(input, { body: setTimeMs(body, Math.round((end - MARGIN_SEC) * 1000)) });
               }
            }
         } catch (err) {
            console.error('[auto-buffer] request', err);
            request = input;
         }

         lastRequestAt = Date.now();
         const period = Math.floor(lastRequestAt / REQUESTS_MS);
         if (period !== requests.period) requests = { period, count: 0 };
         requests.count++;

         const response = await originalFetch.call(this, request, options);
         try {
            if (response.ok && response.body) return editResponse(response);
         } catch (err) {
            console.error('[auto-buffer] response', err);
         }
         return response;
      };

      // not an ad, not a live stream, not a preview in a list of videos.
      // The first request is sent before "movie_player" is on the page
      function isVideo() {
         if (location.pathname !== '/watch' && !location.pathname.startsWith('/embed/')) return false;
         const player = page.movie_player;
         if (!player?.getVideoData) return !page.ytInitialPlayerResponse?.videoDetails?.isLive;
         return !player.classList.contains('ad-showing') && !player.getVideoData()?.isLive;
      }

      function getVideo() {
         return document.querySelector('#movie_player video');
      }

      /** @returns {{ahead: number, end: number}} sec: how much is loaded after the time of playback, where it ends */
      function getLoaded() {
         const
            video = getVideo(),
            time = video?.currentTime || 0;
         let end = 0;
         for (let i = 0; i < (video?.buffered.length || 0); i++) {
            if (video.buffered.start(i) <= time + .3 && video.buffered.end(i) >= time) end = video.buffered.end(i);
         }
         if (downloaded && downloaded.video === getVideoId() && downloaded.start <= time + .3 && downloaded.end > time) end = Math.max(end, downloaded.end);
         return { ahead: Math.max(0, end - time), end };
      }

      function getVideoId() {
         return page.movie_player?.getVideoData?.()?.video_id;
      }

      // chosen by the user
      function getLimitSec() {
         if (!isOn) return serverTargetSec;
         return minutes === TO_THE_END ? NO_LIMIT_SEC : Math.max(minutes * 60, serverTargetSec);
      }

      // for now: when the requests for loading ahead are used up, only what the server wants, until the next period
      function getLimitNowSec() {
         const isUsedUp = requests.count >= REQUESTS_MAX && requests.period === Math.floor(Date.now() / REQUESTS_MS);
         return isUsedUp ? serverTargetSec : getLimitSec();
      }

      steerPlayer();

      // A class of the player keeps its settings: "this.xy=20971520" (bytes) and "this.yz=120" (sec). The names are other
      // in every version of the player, the numbers are not. If they are not found, only the targets of the server are changed
      function steerPlayer() {
         const find = () => {
            try {
               for (const name in page._yt_player) steer(page._yt_player, name);
            } catch (err) {
               console.error('[auto-buffer] player', err);
            }
         };
         find(); // the script of the player has already run

         // right after the script of the player, before it is used
         document.addEventListener('load', ({ target }) => {
            if (target.tagName !== 'SCRIPT' || !/\/player\/.+\/base\.js/.test(target.src)) return;
            find();
            findRequester(target.src);
         }, { capture: true });

         function steer(player, name) {
            if (typeof player[name] !== 'function') return;
            const
               source = Function.prototype.toString.call(player[name]),
               bytesField = source.match(/\bthis\.([\w$]+)\s*=\s*20971520\b/)?.[1],
               audioField = source.match(/\bthis\.([\w$]+)\s*=\s*8388608\b/)?.[1],
               secondsField = source.match(/\bthis\.([\w$]+)\s*=\s*120\b/)?.[1];
            if (!bytesField || !secondsField) return;

            const change = (settings, field, edit) => {
               let value = settings[field];
               Object.defineProperty(settings, field, {
                  configurable: true,
                  enumerable: true,
                  get: () => isVideoNow() ? edit(value) : value,
                  set: newValue => { value = newValue; }, // the player changes it with the quality
               });
            };
            player[name] = new page.Proxy(player[name], {
               construct() {
                  const settings = page.Reflect.construct(...arguments);
                  change(settings, secondsField, getLimitNowSec);
                  change(settings, bytesField, bytes => !isOn ? bytes : isRequest() ? TOTAL_BYTES : Math.max(bytes, BROWSER_BYTES));
                  if (audioField) change(settings, audioField, bytes => (isOn && isRequest()) ? TOTAL_BYTES : bytes);
                  isSteered = true;
                  return settings;
               },
            });
         }
      }

      // The player reads the same settings in two places: to ask for the next part, and to give the loaded parts to the browser.
      // The first is a function with the words "noreadahead:1". Its name is found in the text of the script (it is in the cache).
      // If it is not found, not more is loaded than the browser holds
      let requester;
      async function findRequester(url) {
         try {
            const text = await (await originalFetch.call(page, url)).text();
            const names = text.slice(0, text.search(/\bnoreadahead:\s*1\b/)).slice(-15_000).match(/(?<=[;,}\n]\s*)[\w$]+(?==function\()/g);
            // "at name (" or "at name [as other] (" in Chromium, "name@" in Firefox
            if (names) requester = new RegExp(`(^|[\\s.])${names.at(-1).replace(/\$/g, '\\$&')}(@| )`, 'm');
         } catch (err) {
            console.error('[auto-buffer] script', err);
         }
      }

      function isRequest() {
         return Boolean(requester) && requester.test(new Error().stack);
      }

      // the player reads its settings hundreds of times per second
      let checkedAt = 0, wasVideo;
      function isVideoNow() {
         if (Date.now() - checkedAt > 100) {
            checkedAt = Date.now();
            wasVideo = isVideo();
         }
         return wasVideo;
      }

      // ---------- the format of YouTube ----------

      function createResponse(body, { url, status = 200, statusText, headers }) {
         const response = new page.Response(body, { status, statusText, headers });
         Object.defineProperty(response, 'url', { value: url }); // a new Response has no address
         return response;
      }

      function editResponse(response) {
         return createResponse(response.body.pipeThrough(new page.TransformStream(createEditor())), response);
      }

      // The answer is a row of parts: type, size, data. Only the part with the targets is changed,
      // the video itself goes through as it is
      function createEditor() {
         const PART_POLICY = 35; // NextRequestPolicy

         let
            rest = new Uint8Array(0), // the beginning of a part that has not come whole
            skip = 0, // bytes left of the part that goes through
            isBroken = false; // not the format we know: nothing more is touched

         return {
            transform(chunk, controller) {
               if (isBroken) return controller.enqueue(chunk);

               if (skip) {
                  const size = Math.min(skip, chunk.length);
                  controller.enqueue(chunk.subarray(0, size));
                  skip -= size;
                  if (size === chunk.length) return;
                  chunk = chunk.subarray(size);
               }

               const data = new Uint8Array(rest.length + chunk.length);
               data.set(rest);
               data.set(chunk, rest.length);

               let pos = 0;
               while (pos < data.length) {
                  const type = readSize(data, pos);
                  const size = type && readSize(data, type.next);
                  if (!size) break; // the header has not come whole
                  const end = size.next + size.value;

                  if (type.value === PART_POLICY) {
                     if (size.value > 10_000) { // it is about 100 bytes
                        isBroken = true;
                        break;
                     }
                     if (end > data.length) break; // wait for the whole part
                     const policy = editPolicy(data.subarray(size.next, end));
                     controller.enqueue(policy ? Uint8Array.from([PART_POLICY, ...writeSize(policy.length), ...policy]) : data.slice(pos, end));
                     pos = end;
                     continue;
                  }

                  controller.enqueue(data.slice(pos, Math.min(end, data.length)));
                  skip = Math.max(0, end - data.length);
                  pos = Math.min(end, data.length);
               }

               rest = data.slice(pos);
               if (isBroken) {
                  controller.enqueue(rest);
                  rest = new Uint8Array(0);
               }
            },
            flush(controller) {
               if (rest.length) controller.enqueue(rest);
            },
         };
      }

      // fields 1 and 2: how many ms of the sound and of the picture to keep ahead
      function editPolicy(data) {
         const targets = [];
         editMessage(data, (field, value) => { if (typeof value === 'number' && (field === 1 || field === 2)) targets.push(value); });
         if (!targets.length) return;
         serverTargetSec = Math.min(...targets) / 1000;
         if (!isSteered && !isOn) return;

         const limitMs = (isSteered ? NO_LIMIT_SEC : getLimitSec()) * 1000;
         return editMessage(data, (field, value) => (typeof value === 'number' && (field === 1 || field === 2)) ? limitMs : undefined);
      }

      // field 1: the state of the player, in it field 28: the time of playback, ms
      const editTime = (data, edit) => editMessage(data, (field, state) => {
         if (field !== 1 || typeof state === 'number') return;
         return editMessage(state, (stateField, value) => (stateField === 28 && typeof value === 'number') ? edit(value) : undefined);
      });

      /**
       * Fields 3: the loaded ranges: 1 - format (in it field 1 - its number), 2 - start, 3 - duration, ms.
       * The quality changes during the playback: the ranges of the picture are of several formats
       * @returns {{start: number, end: number, video: string}|undefined} around this time, both the sound and the picture
      */
      function getDownloaded(data, timeMs) {
         const
            ranges = [],
            getFields = message => {
               const fields = {};
               editMessage(message, (field, value) => { fields[field] = value; });
               return fields;
            };
         editMessage(data, (field, value) => {
            if (field !== 3 || typeof value === 'number') return;
            const { 1: format, 2: start = 0, 3: duration = 0 } = getFields(value);
            if (format) ranges.push({ isSound: SOUND_FORMATS.includes(getFields(format)[1]), start, end: start + duration });
         });
         ranges.sort((a, b) => a.start - b.start);

         const [sound, picture] = [true, false].map(isSound => {
            let loaded;
            for (const { start, end } of ranges.filter(range => range.isSound === isSound)) {
               if (loaded && start <= loaded.end + 300) loaded.end = Math.max(loaded.end, end);
               else if (!loaded || loaded.end < timeMs) loaded = { start, end };
            }
            return (loaded && loaded.start <= timeMs + 300 && loaded.end >= timeMs) ? loaded : undefined;
         });
         if (!sound || !picture) return;
         return {
            start: Math.max(sound.start, picture.start) / 1000,
            end: Math.min(sound.end, picture.end) / 1000,
            video: getVideoId(),
         };
      }

      function getTimeMs(data) {
         let time = NaN;
         editTime(data, value => { time = value; });
         return time;
      }

      function setTimeMs(data, timeMs) {
         return Uint8Array.from(editTime(data, value => Math.max(value, timeMs)));
      }

      /**
       * Protocol buffers
       * @param {function(number, number|Uint8Array): (number|number[]|undefined)} edit - gets a field, returns the new value
       * @returns {number[]|undefined} nothing if it is not this format
      */
      function editMessage(data, edit) {
         const out = [];
         const copy = (from, to) => { for (let i = from; i < to; i++) out.push(data[i]); };
         let pos = 0;

         while (pos < data.length) {
            const start = pos;
            const tag = readVarint(data, pos);
            if (!tag) return;
            const field = Math.floor(tag.value / 8), kind = tag.value % 8;

            if (kind === 0) { // number
               const number = readVarint(data, tag.next);
               if (!number) return;
               pos = number.next;
               const value = edit(field, number.value);
               if (value !== undefined) {
                  copy(start, tag.next);
                  out.push(...writeVarint(value));
                  continue;
               }
            }
            else if (kind === 2) { // bytes
               const size = readVarint(data, tag.next);
               if (!size || size.next + size.value > data.length) return;
               pos = size.next + size.value;
               const value = edit(field, data.subarray(size.next, pos));
               if (value !== undefined) {
                  copy(start, tag.next);
                  out.push(...writeVarint(value.length));
                  for (const byte of value) out.push(byte);
                  continue;
               }
            }
            else if (kind === 5) pos = tag.next + 4;
            else if (kind === 1) pos = tag.next + 8;
            else return;

            if (pos > data.length) return;
            copy(start, pos);
         }
         return out;
      }

      function readVarint(data, pos) {
         for (let value = 0, scale = 1; pos < data.length && scale < 2 ** 53; scale *= 128) {
            const byte = data[pos++];
            value += (byte & 127) * scale;
            if (byte < 128) return { value, next: pos };
         }
      }

      function writeVarint(value) {
         const out = [];
         while (value > 127) {
            out.push(value % 128 + 128);
            value = Math.floor(value / 128);
         }
         return [...out, value];
      }

      // sizes of the parts: the first bits of the first byte tell how many bytes follow
      function readSize(data, pos) {
         const first = data[pos];
         const length = first < 128 ? 1 : first < 192 ? 2 : first < 224 ? 3 : first < 240 ? 4 : 5;
         if (pos + length > data.length) return;
         const next = pos + length;
         if (length === 5) {
            return { next, value: data[pos + 1] + data[pos + 2] * 2 ** 8 + data[pos + 3] * 2 ** 16 + data[pos + 4] * 2 ** 24 };
         }
         const bits = 8 - length;
         let value = first & (2 ** bits - 1);
         for (let i = 1; i < length; i++) value += data[pos + i] * 2 ** (bits + 8 * (i - 1));
         return { next, value };
      }

      function writeSize(value) { // up to 16383 is enough here
         return value < 128 ? [value] : [128 + value % 64, Math.floor(value / 64)];
      }

      // for the button
      this.preload = {
         TO_THE_END, MARGIN_SEC, toMinutes, isVideo, getLoaded, getLimitSec,
         get isOn() { return isOn; },
         get minutes() { return minutes; },
         get lastRequestAt() { return lastRequestAt; },
         choose(change) {
            ({ isOn, minutes } = { isOn, minutes, ...change });
            save();
            lastRequestAt = Date.now(); // "not more" is told after the player has tried
         },
      };
   },
   _runtime() {
      const
         { preload } = this,
         { TO_THE_END, MARGIN_SEC, toMinutes, getLoaded, getLimitSec } = preload;

      // ---------- the button ----------

      const formatMinutes = value => value === TO_THE_END ? 'To the end' : value < 1 ? `${Math.round(value * 60)} sec` : `${+value.toFixed(1)} min`;

      // A pill with the text "Preload", a switch and the chosen length, after the time of the video. Under the pointer: a menu
      // with the lengths. Looks like the time pill of the player: the size comes from the variables of YouTube,
      // so it changes with the player (theater, fullscreen, small window)
      NOVA.waitSelector('#movie_player .ytp-left-controls .ytp-time-display')
         .then(container => {
            const
               BTN_CLASS = 'nova-preload-button',
               btn = document.createElement('div'),
               create = (tag, className, text) => {
                  const el = document.createElement(tag);
                  if (className) el.className = className;
                  if (text) el.textContent = text;
                  return el;
               };

            NOVA.css.menu();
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
               #movie_player .${BTN_CLASS}-switch {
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
               #movie_player .${BTN_CLASS}-switch::before {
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
               #movie_player .${BTN_CLASS}-switch::after {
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
               #movie_player .${BTN_CLASS}:hover .${BTN_CLASS}-switch { box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .75); }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch {
                  background-color: var(--accent);
                  box-shadow: 0 0 0 1px var(--accent), 0 0 3px var(--glow), 0 0 12px var(--glow);
               }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch::before { opacity: 1; transform: translateX(calc(var(--w) - var(--h))); }
               #movie_player .${BTN_CLASS}[data-state="on"] .${BTN_CLASS}-switch::after { opacity: 1; transform: none; }
               #movie_player .${BTN_CLASS}[data-state="off"] .${BTN_CLASS}-label { opacity: .7; }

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
               #movie_player.ytp-delhi-modern.ytp-xsmall-width-mode .ytp-left-controls .${BTN_CLASS} { height: 40px; }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}::before {
                  content: "";
                  position: absolute;
                  inset: 4px;
                  border-radius: 28px;
                  pointer-events: none;
                  transition: background-color .2s cubic-bezier(.05, 0, 0, 1);
               }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}:hover::before {
                  background-color: var(--yt-sys-color-baseline--overlay-button-secondary, rgba(255, 255, 255, .1));
               }
               #movie_player.ytp-delhi-modern .ytp-left-controls .${BTN_CLASS}:active::before {
                  background-color: var(--yt-sys-color-baseline--overlay-tonal-hover, rgba(255, 255, 255, .2));
               }
               #movie_player .${BTN_CLASS}-toggle { all: unset; display: inline-flex; align-items: center; gap: 10px; height: 100%; cursor: pointer; }
               #movie_player .${BTN_CLASS}-toggle:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 4px; border-radius: 6px; }
               #movie_player .${BTN_CLASS}-bar { position: absolute; left: 0; bottom: 0; height: 100%; max-height: 5px; background: rgba(255, 255, 255, .35); pointer-events: none; }
               #movie_player .${BTN_CLASS}-length { font-size: .9em; opacity: .8; }
               #movie_player .${BTN_CLASS}[data-state="off"] .${BTN_CLASS}-length,
               #movie_player.ytp-xsmall-width-mode .${BTN_CLASS}-length { display: none; }
               /* YouTube cuts what is outside of the left controls. The rest of them is cut only while the menu is closed */
               #movie_player .ytp-left-controls:has(.${BTN_CLASS}:is(:hover, :focus-within, .nova-menu-open)) { overflow: visible !important; contain: none; }
               #movie_player .${BTN_CLASS} .nova-player-menu { left: 0; right: auto; min-width: 230px; z-index: 72; }
               #movie_player .${BTN_CLASS} .nova-player-menu li.note { color: rgba(255, 255, 255, .6); }
               #movie_player .${BTN_CLASS} .nova-player-menu li.note:first-child { margin: 0; padding-bottom: 2px; border: 0; color: #eee; }
               #movie_player .${BTN_CLASS} .nova-player-menu input {
                  width: 58px;
                  box-sizing: border-box;
                  margin-right: 6px;
                  padding: 4px 6px;
                  border: 0;
                  border-radius: 6px;
                  outline: 0;
                  background: rgba(255, 255, 255, .14);
                  color: #fff;
                  color-scheme: dark;
                  font: inherit;
               }
               #movie_player .${BTN_CLASS} .nova-player-menu input:focus { box-shadow: 0 0 0 2px #3ea6ff; }`);

            // "nova-right-custom-button": the same class as the buttons of other plugins (hidden in the pinned player)
            btn.classList.add('nova-right-custom-button', 'nova-player-menu-btn', BTN_CLASS);

            const
               toggle = create('button', BTN_CLASS + '-toggle'),
               length = create('span', BTN_CLASS + '-length'),
               switchEl = create('span', BTN_CLASS + '-switch'),
               menu = create('ul', 'nova-player-menu nova-player-menu-checks'),
               note = create('li', 'note'),
               custom = create('li'),
               customInput = create('input');

            toggle.type = 'button';
            toggle.setAttribute('role', 'switch');
            toggle.setAttribute('aria-label', 'Preload: load the video ahead');
            switchEl.setAttribute('aria-hidden', 'true');
            toggle.append(create('span', BTN_CLASS + '-label', 'Preload'), switchEl, length);
            toggle.addEventListener('mousedown', evt => evt.preventDefault()); // no focus by the mouse: it would keep the menu open
            toggle.addEventListener('click', () => {
               choose({ isOn: !preload.isOn });
               NOVA.showOSD({ message: preload.isOn ? `Preload: ${formatMinutes(preload.minutes).toLowerCase()}` : 'Preload off', source: 'auto-buffer' });
            });

            menu.append(create('li', 'note', 'Loads the video ahead of time. The video does not move'), note);
            const rows = [1, 2, 5, 10, 30, TO_THE_END].map(value => {
               const row = create('li', '', value === TO_THE_END ? 'To the end of the video' : `${value} min`);
               row.addEventListener('click', () => choose({ isOn: true, minutes: value }));
               menu.append(row);
               return [value, row];
            });

            Object.assign(customInput, { type: 'number', min: .5, max: 600, step: .5, placeholder: '15' });
            customInput.setAttribute('aria-label', 'Your own length, in minutes');
            const customField = create('span');
            customField.append(customInput, 'min');
            custom.append('Custom', customField);
            custom.addEventListener('click', () => customInput.focus());
            customInput.addEventListener('change', () => {
               const value = toMinutes(customInput.value);
               if (value) choose({ isOn: true, minutes: value });
            });
            menu.append(custom);

            // what is typed does not get to the hotkeys of the player
            for (const type of ['keydown', 'keyup', 'keypress']) {
               window.addEventListener(type, evt => {
                  if (evt.target !== customInput) return;
                  evt.stopImmediatePropagation();
                  if (type === 'keydown' && evt.key === 'Enter') customInput.blur(); // calls "change"
               }, { capture: true });
            }

            btn.append(toggle, menu);
            container.after(btn);
            update();

            // The grey line of the progress bar is what the browser holds. Further: what waits in the memory of the player
            const bar = create('div', BTN_CLASS + '-bar');
            bar.setAttribute('aria-hidden', 'true');
            setInterval(() => {
               const { end, duration } = getShown();
               if (!bar.isConnected) document.querySelector('#movie_player .ytp-progress-bar')?.append(bar);
               bar.style.width = (preload.isOn && preload.isVideo() && duration) ? `${Math.min(100, end / duration * 100)}%` : 0;
            }, 1000);

            // What came with the last answer is told only in the next request, and at the end of the video there is none
            function getShown() {
               const
                  { duration } = NOVA.videoElement || {},
                  loaded = getLoaded(),
                  isEnd = duration && loaded.end > duration - 15 && Date.now() - preload.lastRequestAt > 3000;
               return isEnd ? { ahead: loaded.ahead + duration - loaded.end, end: duration, duration } : { ...loaded, duration };
            }

            let timer;
            btn.addEventListener('pointerenter', () => {
               updateNote();
               clearInterval(timer);
               timer = setInterval(updateNote, 500);
            });
            btn.addEventListener('pointerleave', () => clearInterval(timer));

            function choose(change) {
               preload.choose(change);
               update();
               updateNote();
            }

            function update() {
               const { isOn, minutes } = preload;
               btn.dataset.state = isOn ? 'on' : 'off';
               toggle.setAttribute('aria-checked', String(isOn));
               length.textContent = minutes === TO_THE_END ? 'to the end' : formatMinutes(minutes);
               let isListed = false;
               for (const [value, row] of rows) {
                  const isActive = value === minutes;
                  isListed ||= isActive;
                  row.classList.toggle('active', isOn && isActive);
               }
               custom.classList.toggle('active', isOn && !isListed);
               customInput.value = isListed ? '' : minutes;
            }

            function updateNote() {
               const
                  { ahead, end, duration } = getShown(),
                  loaded = `Loaded ${NOVA.formatTime.HMS.digit(ahead) || '0:00'} ahead`;
               if (movie_player.getVideoData?.()?.isLive) note.textContent = 'Not for live streams';
               else if (duration && end > duration - 1) note.textContent = 'Loaded to the end';
               else if (preload.isOn && ahead > MARGIN_SEC && ahead < getLimitSec() - 5 && Date.now() - preload.lastRequestAt > 12_000) {
                  note.textContent = `${loaded}. That is the most for this quality, a lower one loads further`;
               }
               else note.textContent = loaded;
            }
         });
   },
   options: {
      auto_buffer_min: {
         _tagName: 'input',
         label: 'Minutes ahead',
         'label:pl': 'Ile minut naprzód',
         type: 'number',
         title: '0 - to the end of the video. Not more than 500 MB: the whole video in most cases, about 5-15 minutes in 1440p and 4K',
         placeholder: '0-600',
         step: .5,
         min: 0,
         max: 600,
         value: 5,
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
   }
});
