/* global movie_player -- globals of the YouTube page */
// https://www.youtube.com/watch?v=9EvbqxBUG_c - great for testing
// https://www.youtube.com/watch?v=Il0S8BoucSA&t=99 - subtitle alignment bug
// https://www.youtube.com/watch?v=s1ipx-4oTKA - color (red) subtitles
// https://www.youtube.com/watch?v=nx3qbMiOTD8?t=70 - musti subs
// https://www.youtube.com/watch?v=X0ylty8OBbY - by one word
// https://www.youtube.com/watch?v=bOHxtOLfvIo - music

window.nova_plugins.push({
   // id: 'subtitle-dual',
   // title: 'Subtitles (captions) style',
   // title: 'Double language subtitle',
   // 'title:zh': '双语字幕',
   id: 'subtitle',
   title: 'Custom subtitle',
   desc: 'Subtitles in your own style: drag them anywhere, change the size, search and copy the whole text',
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
   run_on_pages: 'watch, embed, -mobile',
   section: 'player-control',
   // desc: '',
   _runtime: user_settings => {
      const
         ID = 'nova-subtitle',
         STORAGE = 'nova-subtitle-place', // the place and the size of the text
         SNAP_PX = 14, // the distance to the middle where the text sticks to it
         isDraggable = Boolean(user_settings.subtitle_draggable),
         numberOr = (value, byDefault) => (value === '' || value == null || isNaN(value)) ? byDefault : +value;

      // https://greasyfork.org/en/scripts/508005-youtube-prevent-subtitle-auto-translation
      if (user_settings.subtitle_auto_translate_disable) {
         try { localStorage.removeItem('yt-player-caption-sticky-language'); }
         catch { /* no access */ }
      }

      const CHOSEN_LANGS = [user_settings.subtitle_langs || []].flat().filter(Boolean);
      const LANGS = (CHOSEN_LANGS.length || user_settings.subtitle_auto_translate_disable)
         ? CHOSEN_LANGS
         : [document.documentElement.lang || navigator.language]; // follow the language used in YouTube page
      const baseLang = code => String(code || '').toLowerCase().split('-')[0];
      const isWanted = code => LANGS.some(lang => baseLang(lang) === baseLang(code));

      let
         lines = [], // [{ start, end, text }]
         isRolling, // made by YouTube, a few words at a time: the line before stays on the screen
         activeIdx,
         loadedUrl, // of the last subtitles
         loadedFor, // id of the video
         ui, video;

      NOVA.waitSelector('#movie_player video')
         .then(element => {
            video = element;
            ui = createUI();
            if (lines.length) showSubtitles(); // came before the player was found

            video.addEventListener('timeupdate', () => update());
            video.addEventListener('seeking', () => update());
            video.addEventListener('loadeddata', () => {
               if (loadedFor && loadedFor !== getVideoId()) setSubtitles([]); // of the previous video
            });

            NOVA.waitSelector('.ytp-subtitles-button')
               .then(button => new MutationObserver(updateVisibility).observe(button, { attributes: true }));
         });

      // ---------- data ----------

      function getVideoId() {
         return movie_player.getVideoData?.()?.video_id || NOVA.queryURL.get('v');
      }

      const originalOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
         if (String(url).includes('/api/timedtext')) {
            const address = new URL(url, location.href).href;
            this.addEventListener('load', () => {
               if (this.status !== 200) return;
               // of the asked language, or translated by YouTube to it
               const lang = NOVA.queryURL.get('tlang', address) || NOVA.queryURL.get('lang', address);
               let json;
               try {
                  json = (this.responseType === 'json') ? this.response : JSON.parse(this.responseText);
               } catch {
                  return; // another format or an empty answer: the player shows its own subtitles
               }
               if (!LANGS.length || isWanted(lang)) return setSubtitles(json.events, address);

               loadSubtitles(translated(address, LANGS[0]))
                  .then(isLoaded => isLoaded || setSubtitles(json.events, address));
            }, { once: true });
         }
         return originalOpen.call(this, method, url, ...rest);
      };

      function translated(address, lang) {
         return NOVA.queryURL.set({ fmt: 'json3', tlang: lang === 'zh' ? 'zh-Hans' : lang }, address);
      }

      async function loadSubtitles(address) {
         try {
            const { events } = await (await fetch(address)).json();
            setSubtitles(events, address);
            return true;
         } catch (err) {
            console.error('Failed to load subtitles:', err);
         }
      }

      function setSubtitles(events, address) {
         lines = parse(events || []);
         isRolling = Boolean(events?.some(event => event.aAppend));
         loadedUrl = address || loadedUrl;
         loadedFor = lines.length ? getVideoId() : null;
         activeIdx = undefined;
         if (ui) showSubtitles();
      }

      // Codes of subtitle files (SRT, WebVTT, ASS) that the author uploaded as a part of the text:
      // "<b>text</b>" - https://youtu.be/qMepRe7YbeM. Only the known ones: "<laughs>", "<3" and "a < b" are text
      function removeMarkup(text) {
         const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', lrm: '', rlm: '' };
         return text
            .replace(/<\s*br\s*\/?\s*>/gi, '\n')
            // the translation of YouTube adds spaces: "</ b>"
            .replace(/<\s*\/?\s*(?:b|i|u|s|em|strong|strike|font|span|small|big|p|div|c|v|ruby|rt|rp|lang)\s*\/?\s*>/gi, '')
            .replace(/<\s*(?:b|i|u|s|em|strong|font|span|p|div)\s+[\w-]+\s*=[^<>]*>/gi, '') // <font color="red">
            .replace(/<(?:[biucv]|ruby|rt|lang)\.[\w.-]+(?:\s[^<>]*)?>|<v\s[^<>]+>|<lang\s[\w-]+>|<(?:\d+:)?\d\d:\d\d\.\d{3}>/g, '') // WebVTT
            .replace(/\{\\[^{}]*\}/g, '') // ASS: {\an8}
            // after the tags, once: a tag written as "&lt;b&gt;" is text
            .replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp|lrm|rlm));/gi, (code, dec, hex, name) => {
               if (name) return ENTITIES[name.toLowerCase()];
               const char = dec ? +dec : parseInt(hex, 16);
               return char && char <= 0x10FFFF ? String.fromCodePoint(char) : code;
            });
      }

      function parse(events) {
         const result = [];
         for (const { segs, tStartMs, dDurationMs } of events) {
            const text = removeMarkup((segs || []).map(seg => seg.utf8 || '').join(''))
               .replace(/[\u034f\u200B-\u200D\uFEFF\u200E\u200F]/g, '') // invisible characters
               .replace(/[^\S\n]+/g, ' ')
               .split('\n').map(row => row.trim()).filter(Boolean).join('\n');
            if (!text || !dDurationMs) continue;

            const
               start = tStartMs / 1000,
               previous = result.at(-1);
            // two texts at the same time: one under the other
            if (previous && previous.start === start) {
               previous.text += '\n' + text;
               previous.end = Math.max(previous.end, start + dDurationMs / 1000);
               continue;
            }
            // https://youtu.be/X0ylty8OBbY?t=12, https://youtu.be/9EvbqxBUG_c?t=59
            if (previous && previous.end > start) previous.end = start;
            result.push({ start, end: start + dDurationMs / 1000, text });
         }
         return result;
      }

      // ---------- on the screen ----------

      function showSubtitles() {
         ui.transcript.textContent = '';
         if (ui.root.classList.contains('open')) renderTranscript();
         renderLanguages();
         updateVisibility();
         update();
      }

      function updateVisibility() {
         // the subtitles of the player are hidden only if there is something to show instead of them
         movie_player.classList.toggle(ID + '-on', Boolean(lines.length && movie_player.isSubtitlesOn?.() !== false));
      }

      function update() {
         if (!ui || !lines.length) return;
         const
            time = video.currentTime,
            idx = lines.findLastIndex(line => time >= line.start && time < line.end);
         if (idx === activeIdx) return;
         activeIdx = idx;

         ui.lines.textContent = '';
         if (idx !== -1) {
            const previous = isRolling && lines[idx - 1];
            if (previous && lines[idx].start - previous.end < 1) ui.lines.append(createText(previous, 'previous'));
            ui.lines.append(createText(lines[idx], 'active'));
         }
         ui.root.classList.toggle('empty', idx === -1);
         place();

         if (ui.root.classList.contains('open')) markInTranscript();
      }

      function createText({ start, text }, className) {
         const el = document.createElement('div');
         el.className = `${ID}-line ${className}`;
         if (user_settings.subtitle_show_time && className != 'previous') el.append(createTime(start));
         const body = document.createElement('span');
         body.className = `${ID}-text`;
         body.innerHTML = NOVA.createSafeHTML(format(text));
         el.append(body);
         return el;
      }

      function createTime(start) {
         const time = document.createElement('span');
         time.className = `${ID}-time`;
         time.textContent = NOVA.formatTime.HMS.digit(start);
         return time;
      }

      function format(text) {
         return text
            // the text comes from the author of the video: it must not become a part of the page
            .replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`)
            .replace(/\[\s?__\s?\]/g, '&block;&block;&block;') // swear words "[ __ ]"
            .replace(/(\([^()]+\)|\[[^[\]]+\])/g, '<i class="note">$1</i>') // "(text)", "[ words ]"
            .replace(/(♪[^♪]+♪)/g, '<i class="music">$1</i>') // "♪song♪"
            .replace(/^-\s*/gm, '– '); // direct speech
      }

      function renderTranscript() {
         if (ui.transcript.childElementCount) return;
         const list = document.createDocumentFragment();
         lines.forEach((line, idx) => {
            const row = document.createElement('div');
            row.className = `${ID}-row`;
            row.dataset.idx = idx;
            const text = document.createElement('span');
            text.innerHTML = NOVA.createSafeHTML(format(line.text.replaceAll('\n', ' ')));
            row.append(createTime(line.start), text);
            list.append(row);
         });
         ui.transcript.append(list);
         filterTranscript();
         markInTranscript();
      }

      function markInTranscript() {
         ui.transcript.querySelector('.active')?.classList.remove('active');
         const row = ui.transcript.children[activeIdx];
         if (!row) return;
         row.classList.add('active');
         // not under the pointer: the list is being read
         if (!ui.transcript.matches(':hover')) {
            ui.transcript.scrollTop = row.offsetTop - (ui.transcript.clientHeight - row.offsetHeight) / 2;
         }
      }

      function filterTranscript() {
         const query = ui.search.value.trim().toLowerCase();
         for (const row of ui.transcript.children) {
            row.hidden = Boolean(query) && !lines[row.dataset.idx].text.replaceAll('\n', ' ').toLowerCase().includes(query);
         }
      }

      function renderLanguages() {
         const
            tracks = movie_player.getPlayerResponse?.()?.captions?.playerCaptionsTracklistRenderer?.captionTracks || [],
            names = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language', fallback: 'code' }),
            addOption = (parent, value, label) => {
               const option = document.createElement('option');
               option.value = value;
               option.textContent = label;
               parent.append(option);
            };

         ui.lang.textContent = '';
         tracks.forEach((track, idx) => addOption(ui.lang, 'track:' + idx, track.name?.simpleText || track.name?.runs?.[0]?.text || track.languageCode));
         if (CHOSEN_LANGS.length) {
            const group = document.createElement('optgroup');
            group.label = 'Translate to';
            CHOSEN_LANGS.forEach(lang => addOption(group, 'to:' + lang, names.of(lang)));
            ui.lang.append(group);
         }
         ui.lang.hidden = !ui.lang.options.length;

         if (loadedUrl) {
            const
               translation = NOVA.queryURL.get('tlang', loadedUrl),
               lang = NOVA.queryURL.get('lang', loadedUrl),
               kind = NOVA.queryURL.get('kind', loadedUrl) || '',
               idx = tracks.findIndex(track => track.languageCode === lang && (track.kind || '') === kind);
            ui.lang.value = translation
               ? 'to:' + CHOSEN_LANGS.find(code => baseLang(code) === baseLang(translation))
               : 'track:' + idx;
         }

         ui.lang.onchange = () => {
            const [type, value] = ui.lang.value.split(':');
            if (type === 'to') return loadSubtitles(translated(loadedUrl, value));
            // YouTube gives the text only with the keys that its player has added to the address
            const keys = {};
            for (const name of ['pot', 'potc', 'c', 'cver', 'cplayer', 'cbr', 'cos']) {
               const key = NOVA.queryURL.get(name, loadedUrl);
               if (key) keys[name] = key;
            }
            loadSubtitles(NOVA.queryURL.set({ ...keys, fmt: 'json3' }, new URL(tracks[value].baseUrl, location.href).href));
         };
      }

      // ---------- place and size ----------

      // The middle of the text and the distance to the nearest edge, as parts of the player: the place stays right
      // in another window size and in fullscreen
      function getSaved() {
         const byDefault = { x: .5, y: .04, edge: 'bottom', scale: 1 };
         try { return { ...byDefault, ...JSON.parse(localStorage.getItem(STORAGE)) }; }
         catch { return byDefault; }
      }

      function save(change) {
         Object.assign(ui.saved, change);
         try { localStorage.setItem(STORAGE, JSON.stringify(ui.saved)); }
         catch { /* no access */ }
         place();
      }

      function place() {
         if (ui.isMoving) return;
         const
            { root, saved } = ui,
            { clientWidth: width, clientHeight: height } = movie_player;
         if (!width || !root.offsetWidth) return; // hidden

         // the text grows with the player, as the subtitles of YouTube do
         root.style.setProperty('--base', Math.max(9, Math.min(34, 4 + height * .017)) + 'px');
         root.style.setProperty('--scale', saved.scale);

         // a box with a wrapped text is as wide as the limit: make it as wide as the text
         ui.lines.style.width = '';
         const rects = [...ui.lines.querySelectorAll('span')].flatMap(el => [...el.getClientRects()]);
         if (rects.length) {
            ui.lines.style.width = Math.ceil(Math.max(...rects.map(rect => rect.right)) - Math.min(...rects.map(rect => rect.left))) + 2 + 'px';
         }

         const
            controls = movie_player.querySelector('.ytp-chrome-bottom'),
            controlsTop = controls?.offsetHeight ? controls.getBoundingClientRect().top - movie_player.getBoundingClientRect().top : height,
            floatBar = user_settings['player-float-progress-bar'] ? +user_settings.player_float_progress_bar_height || 3 : 0,
            half = root.offsetWidth / 2 + 4;
         root.style.setProperty('--controls', Math.max(0, height - controlsTop + 8) + 'px');
         root.style.setProperty('--min', floatBar + 4 + 'px');
         root.style.setProperty('--y', saved.y * height + 'px');
         root.style.left = Math.max(half, Math.min(width - half, saved.x * width)) + 'px';
         root.classList.toggle('at-top', saved.edge === 'top');
      }

      function connectDrag(handle, isAllowed) {
         handle.addEventListener('pointerdown', evt => {
            if (evt.button || !isDraggable || !isAllowed(evt)) return;

            const
               { root } = ui,
               player = movie_player.getBoundingClientRect(),
               box = root.getBoundingClientRect(),
               shift = { x: evt.clientX - box.left, y: evt.clientY - box.top };
            let left, top;

            const move = moveEvt => {
               // a click with a shaking hand is not a drag
               if (!ui.isMoving && Math.hypot(moveEvt.clientX - evt.clientX, moveEvt.clientY - evt.clientY) < 5) return;
               if (!ui.isMoving) {
                  ui.isMoving = true;
                  root.classList.add('moving');
                  handle.setPointerCapture(evt.pointerId); // the pointer may leave the text and the window
               }
               left = Math.max(4, Math.min(player.width - box.width - 4, moveEvt.clientX - player.left - shift.x));
               top = Math.max(4, Math.min(player.height - box.height - 4, moveEvt.clientY - player.top - shift.y));

               const isMiddle = Math.abs(left + box.width / 2 - player.width / 2) < SNAP_PX;
               if (isMiddle) left = (player.width - box.width) / 2;
               ui.guide.classList.toggle('show', isMiddle);

               root.style.left = left + box.width / 2 + 'px';
               root.style.top = top + 'px';
               root.style.bottom = 'auto';
            };
            const end = () => {
               listen('removeEventListener');
               if (!ui.isMoving) return;

               ui.guide.classList.remove('show');
               root.classList.remove('moving');
               root.style.top = root.style.bottom = '';
               // the click after a drag comes before this
               setTimeout(() => ui.isMoving = false);

               const isTop = top + box.height / 2 < player.height / 2;
               ui.isMoving = false;
               save({
                  x: (left + box.width / 2) / player.width,
                  y: (isTop ? top : player.height - top - box.height) / player.height,
                  edge: isTop ? 'top' : 'bottom',
               });
               ui.isMoving = true; // until the click is over
            };
            // of the whole window: a fast pointer is outside of the text already at its first move
            const listen = method => {
               window[method]('pointermove', move, { capture: true });
               window[method]('pointerup', end, { capture: true });
               window[method]('pointercancel', end, { capture: true });
            };
            listen('addEventListener');
         });
      }

      // ---------- elements ----------

      function createUI() {
         NOVA.playerHints();
         addStyles();

         const
            create = (tag, className) => {
               const el = document.createElement(tag);
               el.className = `${ID}-${className}`;
               return el;
            },
            root = create('div', 'box'),
            bar = create('div', 'bar'),
            card = create('div', 'card'),
            linesEl = create('div', 'lines'),
            transcript = create('div', 'transcript'),
            guide = create('div', 'guide'),
            lang = create('select', 'lang'),
            search = create('input', 'search'),
            addButton = (path, hint, onclick) => {
               const button = create('button', 'btn');
               button.type = 'button';
               button.setAttribute('tooltip', hint);
               button.setAttribute('aria-label', hint);
               const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
               svg.setAttribute('viewBox', '0 0 24 24');
               const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
               shape.setAttribute('d', path);
               svg.append(shape);
               button.append(svg);
               button.addEventListener('click', () => onclick(button));
               bar.append(button);
            };

         root.id = ID + '-wrapper';
         root.classList.add('empty');
         root.classList.toggle('draggable', isDraggable);
         ui = { root, lines: linesEl, transcript, lang, search, guide, saved: getSaved(), isMoving: false };

         lang.setAttribute('aria-label', 'Language of the subtitles');
         lang.setAttribute('tooltip', 'Language');
         search.type = 'search';
         search.placeholder = 'Find in the text';
         search.addEventListener('input', filterTranscript);

         bar.append(lang);
         addButton('M5 12h14', 'Smaller text', () => save({ scale: Math.max(.6, +(ui.saved.scale - .1).toFixed(1)) }));
         addButton('M5 12h14M12 5v14', 'Larger text', () => save({ scale: Math.min(2.5, +(ui.saved.scale + .1).toFixed(1)) }));
         addButton('M4 6h16M4 12h16M4 18h10', 'Show the whole text', button => {
            const isOpen = root.classList.toggle('open');
            button.setAttribute('aria-pressed', isOpen);
            button.setAttribute('tooltip', isOpen ? 'Show only the current line' : 'Show the whole text');
            if (isOpen) renderTranscript();
            place();
            if (isOpen) markInTranscript();
         });
         if (navigator.clipboard?.writeText) {
            addButton('M9 9h11v11H9zM15 9V4H4v11h5', 'Copy the whole text', () => {
               navigator.clipboard.writeText(lines.map(line => line.text.replaceAll('\n', ' ')).join('\n'))
                  .then(() => NOVA.showOSD({ message: 'Subtitles copied', source: 'subtitle' }))
                  .catch(err => {
                     console.error('Failed to copy subtitles:', err);
                     NOVA.showOSD({ message: 'Failed to copy the subtitles', source: 'subtitle' });
                  });
            });
         }
         addButton('M5 9a8 8 0 1 1-1 5M4 4v5h5', 'Reset the place and the size', () => save({ x: .5, y: .04, edge: 'bottom', scale: 1 }));

         card.append(search, transcript, linesEl);
         root.append(bar, card);
         movie_player.append(guide, root);

         // the bar moves the text always, the text itself - unless the whole text is open: there it is selected and scrolled
         connectDrag(bar, evt => !evt.target.closest('button, select'));
         connectDrag(card, () => !root.classList.contains('open'));

         // the player under the text does not get the clicks: a drag would pause the video
         for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick', 'wheel', 'contextmenu']) {
            root.addEventListener(type, evt => evt.stopPropagation(), { passive: true });
         }
         root.addEventListener('click', evt => {
            evt.stopPropagation();
            if (ui.isMoving) return;
            const row = evt.target.closest(`.${ID}-row`);
            if (row) {
               if (!String(getSelection())) video.currentTime = lines[row.dataset.idx].start;
            }
            // a click on the text works as on the video
            else if (linesEl.contains(evt.target)) {
               if (video.paused) movie_player.playVideo?.();
               else movie_player.pauseVideo?.();
            }
         });
         // the hotkeys of YouTube and of the plugins do not get what is typed
         for (const type of ['keydown', 'keyup', 'keypress']) {
            window.addEventListener(type, evt => evt.target === search && evt.stopImmediatePropagation(), { capture: true });
         }

         new ResizeObserver(place).observe(movie_player);
         return ui;
      }

      function addStyles() {
         const opacity = numberOr(user_settings.subtitle_transparent, .55);

         NOVA.css.push(
            `#movie_player.${ID}-on #ytp-caption-window-container { display: none; }
            #movie_player:not(.${ID}-on) #${ID}-wrapper,
            #movie_player.ad-showing #${ID}-wrapper { display: none; }

            #${ID}-wrapper {
               position: absolute;
               bottom: max(var(--y, 4%), var(--min, 0px));
               left: 50%;
               z-index: ${1 + Math.max(NOVA.css.get('.ytp-chrome-bottom', 'z-index') || 0, 58)};
               width: max-content;
               max-width: min(82%, 60em);
               transform: translateX(-50%);
               color: ${user_settings.subtitle_color || '#fff'};
               font-family: "YouTube Noto", "YouTube Sans", Roboto, "Noto Sans", Arial, sans-serif;
               font-size: calc(var(--base, 15px) * var(--scale, 1) * ${numberOr(user_settings.subtitle_font_size, 1.5)});
               font-weight: ${user_settings.subtitle_bold ? 700 : 500};
               line-height: 1.35;
               text-align: center;
               transition: bottom .15s ease-out;
            }
            /* above the controls while they are on the screen */
            #movie_player:not(.ytp-autohide) #${ID}-wrapper:not(.at-top) { bottom: max(var(--y, 4%), var(--controls, 0px)); }
            #${ID}-wrapper.at-top { top: max(var(--y, 4%), 4px); bottom: auto; }
            /* nobody speaks. The open text stays */
            #${ID}-wrapper.empty:not(.open) .${ID}-card { visibility: hidden; }
            #${ID}-wrapper.empty:not(.open) { pointer-events: none; }

            .${ID}-card {
               overflow: hidden;
               padding: .28em .75em .34em;
               border-radius: .5em;
               background: rgba(10, 10, 12, ${opacity});
               text-shadow: 0 1px 2px rgba(0, 0, 0, .9), 0 0 ${user_settings.subtitle_bold ? '.35em' : '.2em'} rgba(0, 0, 0, .6);
               user-select: none;
            }
            .${ID}-line { white-space: pre-line; text-wrap: balance; }
            .${ID}-line.previous { opacity: .55; }
            .${ID}-card i { font-style: italic; }
            .${ID}-card i.note { color: #ffbe98; }
            .${ID}-card i.music { color: #ffe08a; }
            .${ID}-time { margin-right: .6em; color: #8ec7ff; font-size: .72em; font-variant-numeric: tabular-nums; }

            /* moving */
            #${ID}-wrapper.draggable:not(.open) .${ID}-card,
            #${ID}-wrapper.draggable .${ID}-bar { cursor: grab; touch-action: none; }
            #${ID}-wrapper.draggable:not(.open):hover .${ID}-card { box-shadow: 0 0 0 1px rgba(255, 255, 255, .35); }
            #${ID}-wrapper.moving,
            #${ID}-wrapper.moving * { cursor: grabbing !important; }
            #${ID}-wrapper.moving { transition: none; }
            #${ID}-wrapper.moving .${ID}-card { box-shadow: 0 0 0 2px #3ea6ff, 0 8px 28px rgba(0, 0, 0, .5) !important; }
            .${ID}-guide { position: absolute; top: 0; bottom: 0; left: 50%; z-index: 58; width: 1px; background: #3ea6ff; opacity: 0; pointer-events: none; }
            .${ID}-guide.show { opacity: .9; }

            /* the buttons: over the text, under it if the text is at the top */
            .${ID}-bar {
               position: absolute;
               bottom: 100%;
               left: 50%;
               display: flex;
               align-items: center;
               gap: 2px;
               padding: 3px;
               border: solid transparent;
               border-width: 0 0 6px; /* the pointer does not fall between the buttons and the text */
               border-radius: 12px;
               background: rgba(28, 28, 28, .94) padding-box;
               font: 500 13px/1 Roboto, Arial, sans-serif;
               transform: translateX(-50%);
               opacity: 0;
               visibility: hidden;
               transition: opacity .12s, visibility .12s;
            }
            #${ID}-wrapper.at-top .${ID}-bar { top: 100%; bottom: auto; border-width: 6px 0 0; }
            #${ID}-wrapper:is(:hover, :focus-within, .open):not(.moving) .${ID}-bar { opacity: 1; visibility: visible; }
            .${ID}-btn { all: unset; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 9px; color: #fff; cursor: pointer; }
            .${ID}-btn:hover, .${ID}-btn:focus-visible { background: rgba(255, 255, 255, .16); }
            .${ID}-btn[aria-pressed=true] { color: #3ea6ff; }
            .${ID}-btn svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
            .${ID}-lang {
               max-width: 130px;
               height: 30px;
               padding: 0 6px;
               border: 0;
               border-radius: 9px;
               background: rgba(255, 255, 255, .1);
               color: #fff;
               font: inherit;
               cursor: pointer;
               color-scheme: dark;
            }
            .${ID}-lang option, .${ID}-lang optgroup { background: #1c1c1c; color: #fff; }

            /* the whole text */
            .${ID}-search, .${ID}-transcript { display: none; }
            #${ID}-wrapper.open { width: min(82%, 34em); }
            #${ID}-wrapper.open .${ID}-lines { display: none; }
            #${ID}-wrapper.open .${ID}-card { padding: .5em; background: rgba(15, 15, 17, .92); user-select: text; }
            #${ID}-wrapper.open .${ID}-search {
               display: block;
               width: 100%;
               box-sizing: border-box;
               margin-bottom: 6px;
               padding: 7px 10px;
               border: 0;
               border-radius: 8px;
               outline: 0;
               background: rgba(255, 255, 255, .1);
               color: #fff;
               font: 400 14px/1.2 Roboto, Arial, sans-serif;
            }
            #${ID}-wrapper.open .${ID}-search:focus { box-shadow: 0 0 0 2px #3ea6ff; }
            #${ID}-wrapper.open .${ID}-transcript {
               position: relative;
               display: block;
               max-height: 9.5em;
               overflow-y: auto;
               overscroll-behavior: contain;
               font-size: .8em;
               text-align: left;
               scrollbar-width: thin;
               scrollbar-color: rgba(255, 255, 255, .35) transparent;
            }
            .${ID}-row { display: flex; align-items: baseline; padding: .22em .5em; border-radius: 6px; opacity: .72; cursor: pointer; }
            .${ID}-row[hidden] { display: none; }
            .${ID}-row:hover { background: rgba(255, 255, 255, .1); opacity: 1; }
            .${ID}-row.active { background: rgba(62, 166, 255, .2); opacity: 1; }
            .${ID}-row .${ID}-time { flex: none; min-width: 3.4em; }

            @media (prefers-reduced-motion: reduce) {
               #${ID}-wrapper, .${ID}-bar { transition: none; }
            }`);
      }
   },
   options: {
      subtitle_langs: {
         _tagName: 'select',
         label: 'Preferred languages',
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
         title: 'Click to choose or clear',
         // 'title:zh': '[Ctrl+Click] 选择多个',
         // 'title:ja': '「Ctrl+Click」して、いくつかを選択します',
         // 'title:ko': '[Ctrl+Click] 여러 선택',
         // 'title:vi': '',
         // 'title:id': '[Ctrl+Klik] untuk memilih beberapa',
         // 'title:es': '[Ctrl+Click] para seleccionar varias',
         // 'title:pt': '[Ctrl+Click] para selecionar vários',
         // 'title:fr': '[Ctrl+Click] pour sélectionner plusieurs',
         // 'title:it': '[Ctrl+Clic] per selezionarne diversi',
         // 'title:tr': 'Birkaç tane seçmek için [Ctrl+Tıkla]',
         // 'title:de': '[Ctrl+Click] um mehrere auszuwählen',
         'title:pl': 'Ctrl+kliknięcie, aby zaznaczyć kilka',
         // 'title:ua': '[Ctrl+Click] щоб обрати декілька',
         multiple: null, // don't use - selected: true
         // required: true, // don't use - selected: true
         size: 7, // = options.length
         options: [
            // follow the language used in YouTube page
            // { label: 'default', /* value: false, */ }, // fill value if no "selected" mark another option

            { value: 'af', label: 'Afrikaans', /* 'Afrikaans' */ },
            { value: 'sq', label: 'Albanian', /* 'Shqip' */ },
            { value: 'ar', label: 'Arabic', /* 'العربية' */ },
            { value: 'az', label: 'Azerbaijani', /* 'azərbaycan dili' */ },
            { value: 'eu', label: 'Basque', /* 'euskara' */ },
            { value: 'bn', label: 'Bengali', /* 'বাংলা' */ },
            { value: 'be', label: 'Belarusian', /* 'Беларуская' */ },
            { value: 'bg', label: 'Bulgarian', /* 'български език' */ },
            { value: 'ca', label: 'Catalan; Valencian', /* 'Català' */ },
            { value: 'zh', label: 'Chinese', /* '中文 (Zhōngwén), 汉语, 漢語' */ },
            { value: 'hr', label: 'Croatian', /* 'hrvatski' */ },
            { value: 'cs', label: 'Czech', /* 'česky, čeština' */ },
            { value: 'da', label: 'Danish', /* 'dansk' */ },
            { value: 'nl', label: 'Dutch', /* 'Nederlands, Vlaams' */ },
            { value: 'en', label: 'English', /* 'English' */ },
            { value: 'eo', label: 'Esperanto', /* 'Esperanto' */ },
            { value: 'et', label: 'Estonian', /* 'eesti, eesti keel' */ },
            { value: 'tl', label: 'Tagalog', /* 'Wikang Tagalog, ᜏᜒᜃᜅ᜔ ᜆᜄᜎᜓᜄ᜔' */ },
            { value: 'fi', label: 'Finnish', /* 'suomi, suomen kieli' */ },
            { value: 'fr', label: 'French', /* 'français, langue française' */ },
            { value: 'gl', label: 'Galician', /* 'Galego' */ },
            { value: 'ka', label: 'Georgian', /* 'ქართული' */ },
            { value: 'de', label: 'German', /* 'Deutsch' */ },
            { value: 'el', label: 'Greek', /* 'Ελληνικά' */ },
            { value: 'gu', label: 'Gujarati', /* 'ગુજરાતી' */ },
            { value: 'ht', label: 'Haitian Creole', /* 'Kreyòl ayisyen' */ },
            { value: 'iw', label: 'Hebrew', /* 'עברית' */ },
            { value: 'hi', label: 'Hindi', /* 'हिन्दी, हिंदी' */ },
            { value: 'hu', label: 'Hungarian', /* 'Magyar' */ },
            { value: 'is', label: 'Icelandic', /* 'Íslenska' */ },
            { value: 'id', label: 'Indonesian', /* 'Bahasa Indonesia' */ },
            { value: 'ga', label: 'Irish', /* 'Gaeilge' */ },
            { value: 'it', label: 'Italian', /* 'Italiano' */ },
            { value: 'ja', label: 'Japanese', /* '日本語 (にほんご／にっぽんご)' */ },
            { value: 'kn', label: 'Kannada', /* 'ಕನ್ನಡ' */ },
            { value: 'ko', label: 'Korean', /* '한국어 (韓國語), 조선말 (朝鮮語)' */ },
            { value: 'la', label: 'Latin', /* 'latine, lingua latina' */ },
            { value: 'lv', label: 'Latvian', /* 'latviešu valoda' */ },
            { value: 'lt', label: 'Lithuanian', /* 'lietuvių kalba' */ },
            { value: 'mk', label: 'Macedonian', /* 'македонски јазик' */ },
            { value: 'ms', label: 'Malay', /* 'bahasa Melayu, بهاس ملايو‎' */ },
            { value: 'mt', label: 'Maltese', /* 'Malti' */ },
            { value: 'no', label: 'Norwegian', /* 'Norsk bokmål' */ },
            { value: 'fa', label: 'Persian', /* 'فارسی' */ },
            { value: 'pl', label: 'Polish', /* 'polski' */ },
            { value: 'pt', label: 'Portuguese', /* 'Português' */ },
            { value: 'ro', label: 'Romanian, Moldavian', /* 'română' */ },
            { value: 'ru', label: 'Russian', /* 'русский язык' */ },
            { value: 'sr', label: 'Serbian', /* 'српски језик' */ },
            { value: 'sk', label: 'Slovak', /* 'slovenčina' */ },
            { value: 'sl', label: 'Slovenian', /* 'slovenščina' */ },
            { value: 'es', label: 'Spanish', /* 'español, castellano' */ },
            { value: 'sw', label: 'Swahili', /* 'Kiswahili' */ },
            { value: 'sv', label: 'Swedish', /* 'svenska' */ },
            { value: 'ta', label: 'Tamil', /* 'தமிழ்' */ },
            { value: 'te', label: 'Telugu', /* 'తెలుగు' */ },
            { value: 'th', label: 'Thai', /* 'ไทย' */ },
            { value: 'tr', label: 'Turkish', /* 'Türkçe' */ },
            { value: 'uk', label: 'Ukrainian', /* 'українська' */ },
            { value: 'ur', label: 'Urdu', /* 'اردو' */ },
            { value: 'vi', label: 'Vietnamese', /* 'Tiếng Việt' */ },
            { value: 'cy', label: 'Welsh', /* 'Cymraeg' */ },
            { value: 'yi', label: 'Yiddish', /* 'ייִדיש' */ }
         ],
      },
      subtitle_show_time: {
         _tagName: 'input',
         label: 'Always show time',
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
         type: 'checkbox',
         // title: '',
      },
      subtitle_draggable: {
         _tagName: 'input',
         label: 'Draggable',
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
         type: 'checkbox',
         checked: true,
         title: 'Drag the text over the video. The place is remembered',
         // title: '',
      },
      subtitle_transparent: {
         _tagName: 'input',
         label: 'Opacity',
         // 'label:zh': '不透明度',
         // 'label:ja': '不透明度',
         // 'label:ko': '불투명',
         // 'label:vi': '',
         // 'label:id': 'Kegelapan',
         // 'label:es': 'Opacidad',
         // 'label:pt': 'Opacidade',
         // 'label:fr': 'Opacité',
         // 'label:it': 'Opacità',
         // 'label:tr': 'Opaklık',
         // 'label:de': 'Opazität',
         'label:pl': 'Przejrzystość',
         // 'label:ua': 'Прозорість',
         type: 'number',
         // title: '',
         placeholder: '0-1',
         step: .05,
         min: 0,
         max: 1,
         value: .55,
      },
      subtitle_font_size: {
         _tagName: 'input',
         label: 'Font size',
         // 'label:zh': '字体大小',
         // 'label:ja': 'フォントサイズ',
         // 'label:ko': '글꼴 크기',
         // 'label:vi': '',
         // 'label:id': '',
         // 'label:es': 'Tamaño de fuente',
         // 'label:pt': 'Tamanho da fonte',
         // 'label:fr': 'Taille de police',
         // 'label:it': '',
         // 'label:tr': '',
         // 'label:de': 'Schriftgröße',
         'label:pl': 'Rozmiar czcionki',
         // 'label:ua': 'Розмір шрифту',
         type: 'number',
         title: 'in em',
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
         placeholder: '1-3',
         step: .1,
         min: 1,
         max: 3,
         value: 1.5,
         // for calc px
         // placeholder: '1-5',
         // step: 1,
         // min: 1,
         // max: 3,
         // value: 3,
      },
      subtitle_bold: {
         _tagName: 'input',
         label: 'Bold text',
         // 'label:zh': '粗体',
         // 'label:ja': '太字',
         // 'label:ko': '굵은 텍스트',
         // 'label:vi': '',
         // 'label:id': 'Teks tebal',
         // 'label:es': 'Texto en negrita',
         // 'label:pt': 'Texto em negrito',
         // 'label:fr': 'Texte en gras',
         // 'label:it': 'Testo grassetto',
         // 'label:tr': 'Kalın yazı',
         // 'label:de': 'Fetter Text',
         'label:pl': 'Tekst pogrubiony',
         // 'label:ua': 'Жирний текст',
         type: 'checkbox',
         // title: '',
      },
      subtitle_auto_translate_disable: {
         _tagName: 'input',
         label: 'Prevent Auto-Translation',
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
         type: 'checkbox',
         // title: '',
      },
      subtitle_color: {
         _tagName: 'input',
         type: 'color',
         value: '#ffffff',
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
         title: 'default - #FFF',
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
      },
   }
});
