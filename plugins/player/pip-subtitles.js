/* global movie_player, MediaStreamTrackGenerator, VideoFrame -- globals of the YouTube page and of the browser */
window.nova_plugins.push({
   id: 'player-pip-subtitles',
   title: 'Subtitles in the popup player',
   'title:pl': 'Napisy w wyskakującym odtwarzaczu',
   run_on_pages: 'watch, embed, -mobile',
   section: 'player',
   desc: 'Picture-in-picture shows the subtitles that are turned on. Uses more power while it is open. Not in Firefox',
   'desc:pl': 'Obraz w obrazie pokazuje włączone napisy. Zużywa więcej energii, gdy jest otwarty. Nie działa w Firefoksie',
   _runtime: user_settings => {

      // The popup of the browser shows only the picture of a video, the subtitles are elements of the page over it.
      // So the popup gets a copy of the video with the subtitles drawn in the picture.
      // A page opens a popup only after a click, but in an open popup it may change the video: it works for the button of the browser too
      if (!document.pictureInPictureEnabled
         || typeof MediaStreamTrackGenerator != 'function'
         || typeof VideoFrame != 'function'
         || !HTMLVideoElement.prototype.requestVideoFrameCallback
      ) {
         return;
      }

      const
         MAX_HEIGHT = 720, // the popup is small, a bigger picture only takes more power
         COVER_CLASS_NAME = 'nova-popup-open',
         STALL_MS = 3000;

      let
         video,
         copy, // what the popup shows: { element, stop() }
         isFailed, // the usual popup until it is closed
         isReturning, // the video goes back to the popup instead of the copy
         loaded = { videoId: null, tracks: new Map(), last: null };

      // The texts are taken from the answer of YouTube, not from the page: YouTube does not change them while the tab is hidden
      const originalOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (method, url, ...rest) {
         if (String(url).includes('/api/timedtext')) {
            this.addEventListener('load', () => {
               if (this.status !== 200) return;
               try {
                  const { events } = (this.responseType === 'json') ? this.response : JSON.parse(this.responseText);
                  saveTrack(new URL(url, location.href).searchParams, events || []);
               } catch { /* another format or an empty answer */ }
            }, { once: true });
         }
         return originalOpen.call(this, method, url, ...rest);
      };

      NOVA.waitSelector('#movie_player video')
         .then(element => {
            video = element;
            video.addEventListener('enterpictureinpicture', () => {
               if (isReturning) return isReturning = false;
               isFailed = false;
               start();
            });
            start(); // the popup was opened before the video was found
            // turned on while the popup is open
            NOVA.waitSelector('.ytp-subtitles-button')
               .then(button => new MutationObserver(() => {
                  start();
                  copy?.refresh();
               }).observe(button, { attributes: true, attributeFilter: ['aria-pressed'] }));
         });

      // The browser hides the picture on the page while its video is in the popup. With a copy it does not.
      // Only a cover: a hidden video gives no pictures. The controls and the subtitles stay over it
      NOVA.css.push(
         `#movie_player.${COVER_CLASS_NAME}::before {
            content: "Playing in the popup player";
            position: absolute;
            inset: 0;
            z-index: 11; /* the video - 10 */
            display: flex;
            align-items: center;
            justify-content: center;
            background: #000;
            color: #aaa;
            font: 500 16px/1.4 Roboto, Arial, sans-serif;
            pointer-events: none;
         }`);

      // ---------- text ----------

      function trackKey(lang, kind, translation) {
         return [lang, kind, translation].map(value => value || '').join();
      }

      function saveTrack(params, events) {
         const videoId = params.get('v');
         if (loaded.videoId !== videoId) loaded = { videoId, tracks: new Map(), last: null };
         loaded.last = {
            lines: NOVA.parseSubtitles(events),
            isRolling: events.some(event => event.aAppend), // made by YouTube, a few words at a time
         };
         loaded.tracks.set(trackKey(params.get('lang'), params.get('kind'), params.get('tlang')), loaded.last);
         start();
      }

      function getTrack() {
         if (loaded.videoId !== movie_player.getVideoData?.()?.video_id) return;
         const track = movie_player.getOption?.('captions', 'track');
         // a language that was already chosen is not loaded again
         return loaded.tracks.get(trackKey(track?.languageCode, track?.kind, track?.translationLanguage?.languageCode)) || loaded.last;
      }

      const isCustomShown = () => movie_player.classList.contains('nova-subtitle-on'); // the plugin [subtitle]

      function hasSubtitles() {
         return movie_player.isSubtitlesOn?.() !== false && Boolean(isCustomShown() || getTrack()?.lines.length);
      }

      function getText() {
         if (movie_player.classList.contains('ad-showing') || movie_player.isSubtitlesOn?.() === false) return '';
         const { lines = [], isRolling } = getTrack() || {};
         const
            time = video.currentTime,
            idx = lines.findLastIndex(line => time >= line.start && time < line.end);
         if (idx === -1) return '';
         const previous = isRolling && lines[idx - 1];
         return (previous && lines[idx].start - previous.end < 1 ? previous.text + '\n' : '') + lines[idx].text;
      }

      // ---------- picture ----------

      function wrap(ctx, text, maxWidth) {
         const rows = [];
         for (const line of text.split('\n')) {
            let row = '';
            // a word longer than the picture (or a language without spaces) is cut by letters
            const parts = line.split(/(?<=\s)/).flatMap(word => ctx.measureText(word).width > maxWidth ? [...word] : word);
            for (const part of parts) {
               if (row && ctx.measureText((row + part).trimEnd()).width > maxWidth) {
                  rows.push(row.trim());
                  row = '';
               }
               row += part;
            }
            if (row.trim()) rows.push(row.trim());
         }
         return rows;
      }

      function drawText(ctx, text) {
         const
            { width, height } = ctx.canvas,
            size = Math.round(Math.min(height * .07, width * .05)), // a tall video is narrow
            rowHeight = Math.round(size * 1.4);
         ctx.font = `500 ${size}px "YouTube Noto", Roboto, "Noto Sans", Arial, sans-serif`;
         ctx.textAlign = 'center';
         ctx.textBaseline = 'middle';

         const rows = wrap(ctx, text, width * .9);
         let y = height - height * .05 - rowHeight * rows.length;
         for (const row of rows) {
            const rowWidth = ctx.measureText(row).width + size * .6;
            ctx.fillStyle = 'rgba(8, 8, 8, .75)';
            ctx.fillRect((width - rowWidth) / 2, y, rowWidth, rowHeight);
            ctx.fillStyle = '#fff';
            ctx.fillText(row, width / 2, y + rowHeight / 2);
            y += rowHeight;
         }
      }

      // The look of the plugin [subtitle] (plugins/player-control/subtitle.js), taken from its elements.
      // Performance: they are read once for every text, not for every frame
      let card = {};
      function getCard() {
         const first = movie_player.querySelector('.nova-subtitle-lines')?.firstElementChild;
         if (!first || card.first === first) return first && card;

         const
            box = getComputedStyle(first.closest('.nova-subtitle-card')),
            place = { x: .5, y: .04, edge: 'bottom', scale: 1 };
         try { Object.assign(place, JSON.parse(localStorage.getItem('nova-subtitle-place'))); }
         catch { /* no access */ }

         return card = {
            first, place,
            background: box.backgroundColor,
            weight: box.fontWeight,
            family: box.fontFamily,
            lines: [...first.parentElement.children].map(line => {
               const parts = [], walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
               while (walker.nextNode()) {
                  const { parentElement: el, data } = walker.currentNode, isTime = el.className == 'nova-subtitle-time';
                  parts.push({
                     text: isTime ? data + ' ' : data,
                     color: getComputedStyle(el).color,
                     isItalic: Boolean(el.closest('i')),
                     scale: isTime ? .72 : 1,
                  });
               }
               return { parts, opacity: line.classList.contains('previous') ? .55 : 1 };
            }),
         };
      }

      function drawCard(ctx) {
         const found = getCard();
         if (!found) return;
         const
            { place, lines, background, weight, family } = found,
            { width, height } = ctx.canvas,
            // a bigger part of the picture than on the page: the popup is small
            size = Math.min(height * .055, width * .04) * place.scale * ((+user_settings.subtitle_font_size || 1.5) / 1.5),
            rowHeight = size * 1.35,
            setFont = part => ctx.font = `${part.isItalic ? 'italic ' : ''}${weight} ${size * part.scale}px ${family}`,
            measure = part => {
               setFont(part);
               return ctx.measureText(part.text).width;
            },
            widthOf = row => row.reduce((sum, part) => sum + measure(part), 0);

         // [[{ text, color... }]] - the parts of every row
         const wrapParts = (parts, maxWidth) => {
            const rows = [[]];
            let rowWidth = 0;
            const add = part => {
               let partWidth = measure(part);
               if (partWidth > maxWidth && part.text.length > 1) { // a language without spaces
                  for (const text of part.text) add({ ...part, text });
                  return;
               }
               if (rowWidth && rowWidth + measure({ ...part, text: part.text.trimEnd() }) > maxWidth) {
                  rows.push([]);
                  rowWidth = 0;
               }
               // the same look is one text: the order of the words in Arabic or Hebrew depends on it
               const row = rows.at(-1), last = row.at(-1);
               if (last && last.color === part.color && last.isItalic === part.isItalic && last.scale === part.scale) last.text += part.text;
               else row.push({ ...part });
               rowWidth += partWidth;
            };
            for (const part of parts) {
               part.text.split('\n').forEach((text, idx) => {
                  if (idx) {
                     rows.push([]);
                     rowWidth = 0;
                  }
                  text.split(/(?<=\s)/).filter(Boolean).forEach(word => add({ ...part, text: word }));
               });
            }
            rows.forEach(row => row.length && (row.at(-1).text = row.at(-1).text.trimEnd()));
            return rows.filter(row => row.length);
         };

         // rows of a similar width, as "text-wrap: balance"
         const balance = parts => {
            let max = Math.min(width * .82, size * 60), rows = wrapParts(parts, max), min = max / rows.length;
            const { length } = rows;
            for (let i = 0; i < 6 && length > 1; i++) {
               const middle = (min + max) / 2, attempt = wrapParts(parts, middle);
               if (attempt.length > length) min = middle;
               else [max, rows] = [middle, attempt];
            }
            return rows;
         };

         const key = [size, width].join();
         if (found.key !== key) { // once for every text
            found.key = key;
            found.rows = lines.flatMap(({ parts, opacity }) => balance(parts).map(row => ({ parts: row, opacity, width: widthOf(row) })));
         }
         if (!found.rows.length) return;

         const
            boxWidth = Math.max(...found.rows.map(row => row.width)) + size * 1.5,
            boxHeight = found.rows.length * rowHeight + size * .62,
            margin = height * .015,
            half = boxWidth / 2 + margin,
            center = Math.max(half, Math.min(width - half, place.x * width)),
            offset = Math.min(Math.max(margin, place.y * height), Math.max(margin, height - boxHeight - margin)),
            top = place.edge == 'top' ? offset : height - offset - boxHeight;

         ctx.save();
         ctx.fillStyle = background;
         ctx.beginPath();
         ctx.roundRect(center - boxWidth / 2, top, boxWidth, boxHeight, size * .5);
         ctx.fill();

         ctx.textAlign = 'left';
         ctx.textBaseline = 'middle';
         ctx.shadowColor = 'rgba(0, 0, 0, .9)';
         ctx.shadowBlur = size * .15;
         ctx.shadowOffsetY = size * .05;
         found.rows.forEach((row, idx) => {
            let x = center - row.width / 2;
            ctx.globalAlpha = row.opacity;
            for (const part of row.parts) {
               const partWidth = measure(part);
               ctx.fillStyle = part.color;
               ctx.fillText(part.text, x, top + size * .28 + rowHeight * (idx + .5));
               x += partWidth;
            }
         });
         ctx.restore();
      }

      // ---------- popup ----------

      async function start() {
         if (copy || isFailed || !video
            || document.pictureInPictureElement !== video
            || video.mediaKeys // a protected video can not be copied
            || !video.videoWidth
            || !hasSubtitles()
         ) {
            return;
         }

         const
            current = copy = createCopy(),
            { element } = current;
         try {
            current.draw();
            await element.play();
            if (copy !== current) return; // closed in the meantime
            if (document.pictureInPictureElement !== video) return current.stop();
            await element.requestPictureInPicture();
            if (copy !== current) return;
            movie_player.classList.add(COVER_CLASS_NAME);
            if (video.paused) element.pause();
         } catch (err) {
            console.warn('Popup subtitles:', err);
            current.fail();
         }
      }

      function createCopy() {
         const
            canvas = new OffscreenCanvas(16, 9),
            ctx = canvas.getContext('2d', { alpha: false }),
            track = new MediaStreamTrackGenerator({ kind: 'video' }),
            writer = track.writable.getWriter(),
            element = document.createElement('video'),
            controller = new AbortController(),
            on = (target, names, listener) => names.forEach(name => target.addEventListener(name, listener, { signal: controller.signal }));
         let frameRequest, lastDraw = performance.now(), isRefreshing;

         element.muted = true;
         element.style.display = 'none';
         element.srcObject = new MediaStream([track]);
         document.body.append(element); // "document.pictureInPictureElement" does not see an element out of the page

         function draw() {
            lastDraw = performance.now();
            if (!video.videoWidth || video.readyState < 2 || writer.desiredSize <= 0) return; // the last picture stays

            const
               scale = Math.min(1, MAX_HEIGHT / video.videoHeight),
               width = Math.round(video.videoWidth * scale / 2) * 2,
               height = Math.round(video.videoHeight * scale / 2) * 2;
            if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });

            ctx.drawImage(video, 0, 0, width, height);
            if (!isCustomShown()) {
               const text = getText();
               if (text) drawText(ctx, text);
            }
            else if (!movie_player.classList.contains('ad-showing')) drawCard(ctx);

            const frame = new VideoFrame(canvas, { timestamp: Math.round(performance.now() * 1000) });
            writer.write(frame).catch(() => frame.close());
         }

         function tryDraw() {
            try { draw(); }
            catch (err) {
               console.warn('Popup subtitles:', err);
               fail();
            }
         }

         function onFrame() {
            frameRequest = video.requestVideoFrameCallback(onFrame);
            tryDraw();
         }

         // a paused copy does not show a new picture
         async function refresh() {
            if (!video.paused || isRefreshing) return;
            isRefreshing = true;
            await element.play().catch(() => { });
            if (!controller.signal.aborted) {
               tryDraw();
               await new Promise(resolve => setTimeout(resolve, 150));
            }
            isRefreshing = false;
            if (video.paused) element.pause();
         }

         function stop() {
            if (controller.signal.aborted) return;
            controller.abort();
            movie_player.classList.remove(COVER_CLASS_NAME);
            video.cancelVideoFrameCallback(frameRequest);
            if (copy === current) copy = null;
            writer.close().catch(() => { });
            track.stop();
            element.srcObject = null;
            element.remove();
         }

         // back to the usual popup
         function fail() {
            isFailed = true;
            if (document.pictureInPictureElement !== element) return stop();
            movie_player.classList.remove(COVER_CLASS_NAME);
            controller.abort(); // the copy stays in the popup until the video replaces it
            isReturning = true;
            video.requestPictureInPicture().catch(() => isReturning = false).finally(() => {
               video.cancelVideoFrameCallback(frameRequest);
               track.stop();
               element.srcObject = null;
               element.remove();
               if (copy === current) copy = null;
            });
         }

         on(element, ['leavepictureinpicture'], stop);
         // the popup shows the state of the copy, so it follows the video
         on(video, ['play', 'playing'], () => element.play().catch(() => { }));
         on(video, ['pause'], () => element.pause());
         on(video, ['seeked', 'loadeddata'], refresh);
         // the buttons of the popup, if YouTube has not taken them
         on(element, ['pause'], () => !video.paused && video.pause());
         on(element, ['play'], () => video.paused && !isRefreshing && document.pictureInPictureElement === element && video.play());
         // the browser gives no pictures
         on(video, ['timeupdate'], () => {
            if (video.paused || video.seeking || video.readyState < 3) lastDraw = performance.now();
            else if (performance.now() - lastDraw > STALL_MS) fail();
         });

         frameRequest = video.requestVideoFrameCallback(onFrame);
         const current = { element, draw, refresh, stop, fail };
         return current;
      }

   },
});
