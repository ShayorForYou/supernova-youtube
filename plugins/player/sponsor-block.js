/* global movie_player -- globals of the YouTube page */
// for  test
// https://www.youtube.com/watch?v=q45jxjne3BU - many ad + chaprtes
// https://www.youtube.com/watch?v=3eJZcpoSpKY - intro, 3 (ad + chaprtes)
// https://www.youtube.com/watch?v=pf9WOuzeWhw
// https://www.youtube.com/watch?v=KboTw3NBuuk - ad in multi chaprtes
// https://youtu.be/cQUlbFmjDcM?t=190 - filler category
// https://youtu.be/5S-tTDeFZfY?t=237 - many filler category
// https://www.youtube.com/watch?v=50yz_BFL7ao - a lot filler category

window.nova_plugins.push({
   id: 'sponsor-block',
   title: 'SponsorBlock',
   desc: "Skips sponsor segments, intros and other marked parts using the SponsorBlock database",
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
   // restart_on_location_change: true,
   section: 'player',
   // desc: '',
   _runtime: user_settings => {
      let storage, result;


      // there is a small conflict with the [player-resume-playback] plugin. It has higher priority

      // alt1 - https://github.com/afreakk/greasemonkeyscripts/blob/master/youtube_sponsorblock.js
      // alt2 - https://codeberg.org/mthsk/userscripts/src/branch/master/simple-sponsor-skipper
      // alt3 - https://github.com/mchangrh/sb.js/blob/main/docs/sb.user.js
      // alt4 - https://chromewebstore.google.com/detail/mnjggcdmjocbbbhaepdhchncahnbgone
      // alt5 - https://chromewebstore.google.com/detail/gimgmkmpmjfjdnlmolehpabbehcflhpc
      // alt6 - https://greasyfork.org/en/scripts/505870

      NOVA.waitSelector('#movie_player video')
         .then(video => {
            const categoryNameLabel = {
               sponsor: 'Ad', // 'Sponsor'
               selfpromo: 'Self Promotion',
               interaction: 'Reminder Subscribe',
               intro: 'Intro',
               outro: 'Credits',
               preview: 'Recap',
               music_offtopic: 'Non-music section',
               exclusive_access: 'Full Video Label Only',
               // poi_highlight: 'Highlight',
               filler: 'Off-topic', // 'Filler'
            };

            const SEEKBAR_ID = 'nova-sponsorblock-seekbar';
            let segmentsList = [];
            let allSegments = []; // for the seekbar: used segments stay on it
            let muting = false; // a segment is muted now
            let wasMuted = false; // the sound was off before the segment: it stays off after it
            let mutedSegment; // for the notification after it
            let videoId; // share for console
            let loadingId; // the segments of this video are on the way

            // reset chapterList
            video.addEventListener('loadeddata', init.bind(video));
            // the video was loaded before the plugin started: "loadeddata" has already gone
            if (video.readyState >= 2) init.apply(video);

            // apply a skip method
            video.addEventListener('timeupdate', handleTimeUpdate.bind(video));

            async function init() {
               const id = NOVA.queryURL.get('v') || movie_player.getVideoData().video_id;
               if (loadingId === id) return; // called for the loaded video and by its "loadeddata"
               videoId = loadingId = id;
               segmentsList = allSegments = []; // the segments of the previous video don't apply while the new ones load
               renderSeekbar();
               const list = await loadSegmentsForSkip(id)
                  .finally(() => { if (loadingId === id) loadingId = null; }) || [];
               // after "await": "undoToast" is defined below this function, and the first call is before it
               undoToast?.hide(); // a toast of the previous video
               if (id !== videoId) return; // another video was opened meanwhile
               segmentsList = [...list]; // a copy: used segments are removed from it, the cache keeps them
               allSegments = list;
               renderSeekbar();
               // console.debug('segmentsList', segmentsList);

               // render marks for [player-float-progress-bar] plugin
               // if (user_settings['player-float-progress-bar'] && segmentsList.length) {
               //    renderMarksForProgressBar(segmentsList);
               // }
            }

            // eventListener from float-progress-bar
            // the segments on the seekbar of the player, in the colors of their categories
            if (user_settings.sponsor_block_seekbar !== false) {
               NOVA.css.push(
                  `#${SEEKBAR_ID} {
                     position: absolute;
                     inset: 0;
                     z-index: 33;
                     pointer-events: none;
                  }
                  /* mobile: the bar is a line without a height, its knob stays over the segments */
                  .ytPlayerProgressBarProgressBar > #${SEEKBAR_ID} {
                     inset: -1px 0 auto;
                     height: 3px;
                     z-index: auto;
                  }
                  #${SEEKBAR_ID} > span {
                     position: absolute;
                     top: 0;
                     height: 100%;
                     border-radius: 1px;
                     opacity: .9;
                  }`);
               // the duration of an ad is not the duration of the video: drawn again when the video goes on
               video.addEventListener('durationchange', renderSeekbar);
            }

            // After a skip: "Skipped Ad · 1:12 [↵ Undo]" for a few seconds. Enter or a click goes back to the start
            // of the part, and it plays: it was taken out of the list, it is not skipped again.
            // Costs nothing between skips: the countdown is a CSS animation (transform, no timers),
            // the key is listened to only while the toast is shown, no blur over the video (it is drawn on every frame)
            // After a skip: Enter (or the button) goes back to the part. While the part plays: Enter skips it again
            const undoToast = (user_settings.sponsor_block_undo === false) ? null : {
               ID: 'nova-sponsorblock-undo',
               SECONDS: 5,
               el: null,
               segment: null,
               mode: null, // 'skipped' | 'watching'

               show(segment, mode = 'skipped') {
                  const [segmentStart, segmentEnd, category] = segment;
                  this.segment = segment;
                  this.mode = mode;
                  this.videoId = videoId;
                  if (!this.el) this.create();
                  // mobile: the controls lie over "#movie_player" and would take the tap
                  const container = (NOVA.isMobile && document.getElementById('player-container-id')) || movie_player;
                  if (this.el.parentElement !== container) container.append(this.el);

                  this.el.style.setProperty('--nova-sb-color', `rgb(${getSegmentColor(category)})`);
                  // At the top: the bottom has the subtitles (raised over the controls), they would cross it.
                  // Under the title of the player: ".ytp-overlay-top-left" in full screen, ".ytp-chrome-top" in an embed
                  const
                     playerTop = movie_player.getBoundingClientRect().top,
                     titleBottom = Math.max(0, ...[...movie_player.querySelectorAll('.ytp-chrome-top, .ytp-overlay-top-left')]
                        .filter(el => el.offsetHeight)
                        .map(el => el.getBoundingClientRect().bottom - playerTop));
                  this.el.style.top = (titleBottom > 0 && titleBottom < 300) ? `${Math.round(titleBottom) + 8}px` : '';

                  const
                     name = categoryNameLabel[category] || category,
                     duration = NOVA.formatTime.HMS.digit(segmentEnd - segmentStart),
                     watching = mode === 'watching';

                  this.title.textContent = `${watching ? 'Watching' : 'Skipped'} ${name} · ${duration}`;
                  this.action.textContent = watching ? 'to skip it' : 'to undo';
                  this.btn.textContent = watching ? 'Skip' : 'Undo';
                  this.btn.title = watching ? `Skip the ${name} (Enter)` : `Go back to the ${name} (Enter)`;
                  this.el.classList.toggle('watching', watching);

                  // a new skip while it is shown: the countdown starts again
                  this.el.classList.remove('show');
                  void this.el.offsetWidth;
                  this.el.classList.add('show');

                  document.addEventListener('keydown', this.onKey, { capture: true });
                  if (watching) {
                     this.onTime();
                     video.addEventListener('timeupdate', this.onTime);
                  }
                  else {
                     video.removeEventListener('timeupdate', this.onTime);
                  }
               },

               hide() {
                  this.el?.classList.remove('show');
                  this.mode = null;
                  document.removeEventListener('keydown', this.onKey, { capture: true });
                  video.removeEventListener('timeupdate', this.onTime);
               },

               // Enter or the button
               act() {
                  const segment = this.segment;
                  if (!segment || !this.mode) return;
                  // another video was opened: the toast was for the previous one
                  if (this.videoId !== videoId) return this.hide();

                  if (this.mode === 'skipped') {
                     // the part was taken out of the list on the skip: it plays and is not skipped again
                     video.currentTime = segment[0];
                     this.show(segment, 'watching');
                  }
                  else {
                     video.currentTime = segment[1];
                     this.show(segment, 'skipped');
                  }
               },

               // the line shows what is left of the part. Out of the part: the toast goes
               onTime() {
                  const [segmentStart, segmentEnd] = this.segment;
                  const time = video.currentTime;
                  if (time < segmentStart - 1 || time >= segmentEnd) return this.hide();
                  const left = (segmentEnd - time) / (segmentEnd - segmentStart);
                  this.el.style.setProperty('--nova-sb-left', Math.min(1, Math.max(0, left)).toFixed(3));
               },

               onKey(evt) {
                  if (evt.key !== 'Enter' || evt.repeat
                     || evt.ctrlKey || evt.altKey || evt.shiftKey || evt.metaKey
                     || NOVA.editableFocused(evt.target)
                     // a link or a button that has the focus on the page keeps its Enter
                     || (evt.target instanceof Element
                        && evt.target.closest('a[href], button, [role="button"], [role="link"], [role="menuitem"]')
                        && !evt.target.closest(`#movie_player, #${this.ID}`))
                  ) {
                     return;
                  }
                  evt.preventDefault();
                  evt.stopImmediatePropagation();
                  this.act();
               },

               create() {
                  this.onKey = this.onKey.bind(this);
                  this.onTime = this.onTime.bind(this);

                  NOVA.css.push(
                     `#${this.ID} {
                        position: absolute;
                        left: 12px;
                        top: 12px;
                        z-index: 61;
                        display: flex;
                        align-items: center;
                        gap: 12px;
                        padding: 8px 8px 8px 14px;
                        border-radius: 14px;
                        overflow: hidden;
                        background: rgba(15, 15, 15, .86);
                        box-shadow: 0 4px 16px rgba(0, 0, 0, .35);
                        color: #fff;
                        font: 500 13px/1.25 "YouTube Sans", Roboto, Arial, sans-serif;
                        opacity: 0;
                        transform: translateY(-8px);
                        transition: opacity .2s ease, transform .2s ease;
                        pointer-events: none;
                     }
                     .ytp-big-mode #${this.ID} { font-size: 15px; }
                     #${this.ID}.show {
                        opacity: 1;
                        transform: none;
                        pointer-events: auto;
                     }
                     /* while the part plays: quieter after a moment, clear again under the pointer */
                     #${this.ID}.show.watching:not(:hover) {
                        animation: nova-sb-undo-dim .4s ease 6s forwards;
                     }
                     @keyframes nova-sb-undo-dim {
                        to { opacity: .55; }
                     }
                     #${this.ID} .nova-sb-dot {
                        width: 8px;
                        height: 8px;
                        flex: none;
                        border-radius: 50%;
                        background: var(--nova-sb-color);
                        box-shadow: 0 0 0 3px color-mix(in srgb, var(--nova-sb-color) 30%, transparent);
                     }
                     #${this.ID} .nova-sb-text {
                        display: flex;
                        flex-direction: column;
                        gap: 3px;
                        white-space: nowrap;
                     }
                     #${this.ID} .nova-sb-hint {
                        display: flex;
                        align-items: center;
                        gap: 5px;
                        font-size: .85em;
                        font-weight: 400;
                        color: rgba(255, 255, 255, .7);
                     }
                     #${this.ID} kbd {
                        display: inline-flex;
                        align-items: center;
                        gap: 3px;
                        padding: 1px 6px;
                        border: 1px solid rgba(255, 255, 255, .28);
                        border-bottom-width: 2px;
                        border-radius: 5px;
                        background: rgba(255, 255, 255, .1);
                        color: #fff;
                        font: 600 .9em/1.3 Roboto, Arial, sans-serif;
                     }
                     #${this.ID} button {
                        all: unset;
                        align-self: stretch;
                        display: flex;
                        align-items: center;
                        padding: 0 14px;
                        border-radius: 9px;
                        background: rgba(255, 255, 255, .14);
                        font-weight: 600;
                        cursor: pointer;
                        transition: background .15s;
                     }
                     #${this.ID} button:hover,
                     #${this.ID} button:focus-visible {
                        background: rgba(255, 255, 255, .26);
                     }
                     /* a line along the bottom, in the color of the category:
                        after a skip - the time to undo, while the part plays - what is left of it */
                     #${this.ID}::after {
                        content: '';
                        position: absolute;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        height: 2px;
                        background: var(--nova-sb-color);
                        transform-origin: left;
                        transform: scaleX(0);
                     }
                     #${this.ID}.show:not(.watching)::after {
                        animation: nova-sb-undo-time ${this.SECONDS}s linear forwards;
                     }
                     #${this.ID}.show.watching::after {
                        transform: scaleX(var(--nova-sb-left, 1));
                        transition: transform .3s linear;
                     }
                     /* the time stops while the pointer is over it */
                     @media (hover: hover) {
                        #${this.ID}:hover::after { animation-play-state: paused; }
                     }
                     /* touch: there is no Enter key, the button is enough */
                     @media (hover: none) {
                        #${this.ID} { top: 8px; left: 8px; gap: 10px; padding: 5px 5px 5px 12px; }
                        #${this.ID} .nova-sb-hint { display: none; }
                        #${this.ID} .nova-sb-text { justify-content: center; }
                        #${this.ID} button { min-height: 36px; }
                     }
                     @keyframes nova-sb-undo-time {
                        from { transform: scaleX(1); }
                        to { transform: scaleX(0); }
                     }`);

                  const
                     el = document.createElement('div'),
                     dot = document.createElement('span'),
                     text = document.createElement('span'),
                     title = document.createElement('span'),
                     hint = document.createElement('span'),
                     key = document.createElement('kbd'),
                     action = document.createElement('span'),
                     btn = document.createElement('button');

                  el.id = this.ID;
                  el.setAttribute('role', 'status');
                  dot.className = 'nova-sb-dot';
                  text.className = 'nova-sb-text';
                  hint.className = 'nova-sb-hint';
                  key.textContent = 'Enter ↵';
                  hint.append('Press', key, action);
                  text.append(title, hint);
                  btn.type = 'button';
                  // the player must not take the click (play/pause)
                  btn.addEventListener('click', evt => {
                     evt.stopPropagation();
                     this.act();
                  });
                  ['click', 'dblclick', ...(NOVA.isMobile ? ['touchstart', 'touchend', 'pointerdown', 'pointerup'] : [])]
                     .forEach(name => el.addEventListener(name, evt => evt.stopPropagation(), { passive: true }));
                  // the time to undo is over
                  el.addEventListener('animationend', ({ animationName }) => {
                     if (animationName === 'nova-sb-undo-time') this.hide();
                  });
                  el.append(dot, text, btn);

                  Object.assign(this, { el, title, action, btn });
               },
            };

            function renderSeekbar() {
               document.getElementById(SEEKBAR_ID)?.remove();

               if (user_settings.sponsor_block_seekbar === false
                  || !allSegments.length
                  || movie_player.classList.contains('ad-showing')
                  || movie_player.getVideoData().isLive
               ) {
                  return;
               }
               const duration = video.duration;
               const bar = document.body.querySelector(NOVA.isMobile
                  ? '#player-container-id .ytPlayerProgressBarProgressBar'
                  : '#movie_player .ytp-progress-bar');
               if (!Number.isFinite(duration) || !duration || !bar) return;

               const layer = document.createElement('div');
               layer.id = SEEKBAR_ID;
               for (const [start, end, category] of allSegments) {
                  if (!(end > start)) continue; // "Full Video Label" is [0, 0]
                  const mark = document.createElement('span');
                  mark.style.left = (start / duration * 100) + '%';
                  mark.style.width = ((Math.min(end, duration) - start) / duration * 100) + '%';
                  mark.style.backgroundColor = `rgb(${getSegmentColor(category)})`;
                  layer.append(mark);
               }
               // mobile: under the knob
               const knob = NOVA.isMobile && bar.querySelector(':scope > yt-progress-bar-playhead');
               if (knob) knob.before(layer);
               else bar.append(layer);
            }

            if (user_settings['player-float-progress-bar']) {
               document.addEventListener('render-chapters-markers', ({ detail }) => {
                  if (segmentsList.length) renderMarksForProgressBar(segmentsList, detail.chapterList);
               });
            }

            function handleTimeUpdate({ target }) { // this == target
               // the mobile site creates its controls later and draws them again
               if (NOVA.isMobile && allSegments.length && !document.getElementById(SEEKBAR_ID)) renderSeekbar();
               // an ad plays in the same video element: its time is not the time of the video
               if (!segmentsList.length && !muting) return;
               if (movie_player.classList.contains('ad-showing')) return;

               const now = this.currentTime;
               const segmentIdx = segmentsList.findIndex(([segmentStart, segmentEnd]) => now >= segmentStart && now < segmentEnd);
               let segmentStart, segmentEnd, category; // share for novaNotification

               if (segmentIdx !== -1) {
                  [segmentStart, segmentEnd, category] = segmentsList[segmentIdx];

                  switch (user_settings.sponsor_block_action || 'skip') { // not saved yet: the default
                     case 'mute':
                        // set Mute
                        if (!muting) {
                           muting = true;
                           mutedSegment = segmentsList[segmentIdx];
                           wasMuted = movie_player.isMuted();
                           movie_player.mute();

                           novaNotification('muted');
                        }
                        break;

                     // default:
                     case 'skip':
                        this.currentTime = segmentEnd;
                        segmentsList.splice(segmentIdx, 1); // for optimization use segment once

                        // the toast says it instead of the notification
                        if (undoToast) undoToast.show([segmentStart, segmentEnd, category]);
                        else novaNotification();
                        break;
                  }
               }
               // unMute
               else if (muting) {
                  muting = false;
                  [segmentStart, segmentEnd, category] = mutedSegment;
                  if (!wasMuted) movie_player.unMute(); // this.muted = false
                  novaNotification('unMuted');
               }

               function novaNotification(prefix = '') {
                  if (!user_settings.sponsor_block_notification) return;

                  const msg = `${prefix} ${NOVA.formatTime.HMS.digit(segmentEnd - segmentStart)}「${categoryNameLabel[category]}」• ${NOVA.formatTime.HMS.digit(segmentStart)} - ${NOVA.formatTime.HMS.digit(segmentEnd)}`;
                  console.info(videoId, msg); // user log
                  NOVA.showOSD({
                     message: msg,
                     source: 'sponsor-block',
                     fade_ms: 1800,
                  });
               }
            }
         });

      async function renderMarksForProgressBar(segments_list = required(), chapter_list) {
         const SELECTOR = '#nova-player-float-progress-bar-chapters > span[time]';
         const deflectionSec = 5;

         // // wait chapters
         // await NOVA.waitSelector(SELECTOR, { destroy_after_page_leaving: true });

         document.body.querySelectorAll(SELECTOR)
            .forEach((chapterEl, idx, chaptersEls) => {
               if (idx === chaptersEls.length - 1) return; // if last chapter

               const
                  chapterStart = Math.trunc(NOVA.formatTime.hmsToSec(chapterEl.getAttribute('time'))),
                  chapterNextStart = Math.trunc(NOVA.formatTime.hmsToSec(chaptersEls[idx + 1].getAttribute('time')));

               segments_list.forEach(([segmentStart, segmentEnd, category]) => {
                  // if ((Math.trunc(segmentStart) <= chapterNextStart) && (Math.trunc(segmentEnd) >= chapterStart)) {
                  if (((Math.trunc(segmentStart) + deflectionSec) <= chapterNextStart)
                     && ((Math.trunc(segmentEnd) - deflectionSec) >= chapterStart)
                  ) {
                     // create marks
                     const
                        newChapter = document.createElement('span'),
                        startPoint = Math.max(segmentStart, chapterStart),
                        sizeChapter = chapterNextStart - chapterStart,
                        getPt = d => (d * 100 / sizeChapter) + '%',
                        color = getSegmentColor(category);

                     // chapterEl.style.background = `rgb(${color}, .4`;
                     // chapterEl.title = [chapterEl.title, categoryNameLabel[category]].join(', ');
                     newChapter.title = category;
                     // el.style.cssText = '';
                     Object.assign(newChapter.style, {
                        // position: 'absolute',
                        // display: 'block',
                        width: getPt(Math.min(segmentEnd, chapterNextStart) - startPoint),
                        left: getPt(startPoint - chapterStart),
                        'background-color': `rgb(${color}, .4`,
                     });
                     // chapterEl.style.position = 'relative';
                     chapterEl.append(newChapter);
                  }
               });
            });

      }

      // "r, g, b" of a category: the color chosen in the options or the default one
      function getSegmentColor(category = required()) {
         let color = user_settings[`sponsor_block_color_${category}`];
         if (color) {
            const convertColor = {
               /**
                * @param  {string} hex
                * @return {array}
               */
               hexToRgb(hex = required()) {
                  return ['0x' + hex[1] + hex[2] | 0, '0x' + hex[3] + hex[4] | 0, '0x' + hex[5] + hex[6] | 0];
               },
               // rgbToHex(r = 0, g = 0, b = 0) {
               //    return "#" + (1 << 24 | r << 16 | g << 8 | b).toString(16).slice(1);
               // },
            };

            color = convertColor.hexToRgb(color).join(',');
         }
         // default colors
         else {
            switch (category) {
               case 'sponsor': color = '255, 231, 0'; break; // '#ffe700'
               case 'interaction': color = '255, 127, 80'; break; // '#ff7f50'
               case 'selfpromo': color = '255, 99, 71'; break; // '#ff6347'
               case 'intro': color = '255, 165, 0'; break; // '#ffa500'
               case 'outro': color = '255, 165, 0'; break; // '#ffa500'
               default: color = '0, 255, 107'; break; // '#00ff6b'
            }
         }

         return color;
      }

      async function loadSegmentsForSkip(video_id = required()) {
         const CACHE_PREFIX = 'nova-sponsorblock:';

         if (window?.sessionStorage && (storage = sessionStorage.getItem(CACHE_PREFIX + video_id))) {
            // console.debug('get from cache:', storage);
            return JSON.parse(storage);
         }
         else {
            const
               // actionTypes = (Array.isArray(user_settings.sponsor_block_action)
               //    ? user_settings.sponsor_block_action : [user_settings.sponsor_block_action])
               //    || ['skip', 'mute'], // ['skip', 'mute', 'full', 'poi'],
               actionTypes = ['skip', 'mute'],
               // https://wiki.sponsor.ajay.app/w/Guidelines
               // one chosen category was saved as a single value, not a list: the service needs a list
               categories = [].concat(user_settings.sponsor_block_category || [
                  'sponsor',
                  'interaction',
                  'selfpromo',
                  'intro',
                  'outro',
                  // 'preview',
                  // 'music_offtopic',
                  // 'exclusive_access',

                  // I do not know what is this:
                  // 'poi_highlight',
                  // 'filler',
                  // 'chapter',
               ]),
               // https://wiki.sponsor.ajay.app/w/API_Docs
               // params = {
               //    'videoID': videoId,
               //    'actionTypes': JSON.stringify(actionTypes),
               //    'categories': JSON.stringify(categories),
               // },
               // query = Object.keys(params)
               //    .map(k => encodeURIComponent(k) + '=' + encodeURIComponent(params[k]))
               //    .join('&'),
               // URL = (user_settings.sponsor_block_url || 'https://sponsor.ajay.app') + `/api/skipSegments?${query}`;

               URL = NOVA.queryURL.set({
                  'videoID': video_id,
                  'actionTypes': JSON.stringify(actionTypes),
                  'categories': JSON.stringify(categories),
               }, (user_settings.sponsor_block_url || 'https://sponsor.ajay.app') + '/api/skipSegments');

            // [{
            //    "category": "sponsor",
            //    "actionType": "skip",
            //    "segment": [
            //       293.74,
            //       398.035
            //    ],
            //    "UUID": "8b14bb76323da6901da331a05df14ee9575e762f41365eee378b7ea249f664f07",
            //    "videoDuration": 1299.161,
            //    "locked": 0,
            //    "votes": 1,
            //    "description": ""
            // }]

            if (result = await fetchAPI(URL)) {
               // console.debug('result sponsor', result
               //    // , (user_settings.sponsor_block_url || 'https://sponsor.ajay.app') + `/api/skipSegments?${query}`
               // );
               if (window?.sessionStorage) {
                  sessionStorage.setItem(CACHE_PREFIX + video_id, JSON.stringify(result));
               }
               return result;
            }
         }

         async function fetchAPI(url, options = {}) {
            const response = await NOVA.fetch(url, options);

            // the service answers "404 Not Found" about a video without segments: nothing to skip.
            // The empty list is cached too: the same video is not asked about again
            if (!Array.isArray(response)) return [];

            return response
               // .filter(i => i.actionType === 'skip')
               .map(segment => [...segment.segment, segment.category]);
         }
      }

      // alt
      // test https://www.youtube.com/watch?v=9Yhc6mmdJC4
      // async function loadSegmentsForSkip(videoId = required()) {
      //    const fetchAPI = () => NOVA.fetch(`https://model.sponsor-skipper.com/getSponsorChaptersFor?videoID=${videoId}`,
      //       {
      //          method: 'GET', // *GET, POST, PUT, DELETE, etc.
      //          mode: 'no-cors', // no-cors, *cors, same-origin
      //          headers: { 'Content-Type': 'application/json' }, // 'Content-Type': 'application/x-www-form-urlencoded',
      //       }
      //    )
      //       .then(response => response.json())
      //       // {
      //       //    "sponsored_chapters":[
      //       //       {"end_time_sec":146.4,"start_time_sec":104.56}
      //       //    ],"videoID":""
      //       // }
      //       .then(json => json?.sponsored_chapters.map(o => ({
      //          'segmentStart': o.start_time_sec,
      //          'segmentEnd': o.end_time_sec,
      //       }))
      //       )
      //       .catch(err => {
      //          // mute console warn
      //          console.warn(`sponsor-skipper: failed fetching skipSegments for ${videoId}, reason: ${err}`);
      //          // throw new Error(`sponsor-skipper: failed fetching: ${err}`);
      //       });

      //    if (result = await fetchAPI()) {
      //       // console.debug('result sponsor', result
      //       //    // , (user_settings.sponsor_block_url || 'https://sponsor.ajay.app') + `/api/skipSegments?${query}`
      //       // );
      //       if (window?.sessionStorage) {
      //          sessionStorage.setItem(CACHE_PREFIX + videoId, JSON.stringify(result));
      //       }
      //       return result;
      //    }
      // }

   },
   options: {
      sponsor_block_category: {
         _tagName: 'select',
         label: 'Category',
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
         multiple: null, // the rows with "selected" are the default, as in "loadSegmentsForSkip"
         required: true,
         size: 9, // = options.length
         options: [
            {
               label: 'Ads/Sponsor', value: 'sponsor', selected: true,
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
               title: 'Paid promotion, paid referrals and direct advertisements',
            },
            {
               label: 'Unpaid/Self promotion', value: 'selfpromo', selected: true,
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
               // title: 'Similar to sponsor except for unpaid or self promotion. This includes sections about merchandise, donations, or information about who they collaborated with',
            },
            {
               // label: 'Interaction Reminder (Subscribe)', value: 'interaction',
               label: 'Reminder subscribe', value: 'interaction', selected: true,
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
               // title: 'When there is a short reminder to like, subscribe or follow them in the middle of content',
            },
            {
               // label: 'Intermission/Intro Animation', value: 'intro',
               label: 'Intro', value: 'intro', selected: true,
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
               // title: 'An interval without actual content. Could be a pause, static frame, repeating animation',
            },
            {
               label: 'Endcards/Credits', value: 'outro', selected: true,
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
               // title: 'Credits or when the YouTube endcards appear. Not spoken conclusions',
            },
            // {
            //    label: 'Highlight', value: 'poi_highlight',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
            //    // 'label:vi': '',
            //    // 'label:id': '',
            //    // 'label:es': '',
            //    // 'label:pt': '',
            //    // 'label:fr': '',
            //    // 'label:it': '',
            //    // 'label:tr': '',
            //    // 'label:de': '',
            //    // 'label:pl': '',
            //    // 'label:ua': '',
            //    // title: '',
            // },
            {
               label: 'Preview/Recap', value: 'preview',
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
               // title: 'Quick recap of previous episodes, or a preview of what's coming up later in the current video. Meant for edited together clips, not for spoken summaries.',
            },
            {
               // label: 'Music: Non-Music Section', value: 'music_offtopic',
               label: 'Non-music section of clip', value: 'music_offtopic',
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
               // title: 'Only for use in music videos. This includes introductions or outros in music videos',
            },
            {
               label: 'Full Video Label Only', value: 'exclusive_access',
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
               // title: '',
            },
            {
               label: 'Off-topic/Filler', value: 'filler',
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
               // title: '',
            },
         ],
      },
      sponsor_block_action: {
         _tagName: 'select',
         label: 'Mode',
         // 'label:zh': '模式',
         // 'label:ja': 'モード',
         // 'label:ko': '방법',
         // 'label:vi': '',
         // 'label:id': 'Mode',
         // 'label:es': 'Modo',
         // 'label:pt': 'Modo',
         // 'label:fr': 'Mode',
         // 'label:it': 'Modalità',
         // 'label:tr': 'Mod',
         // 'label:de': 'Modus',
         'label:pl': 'Tryb',
         // title: '',
         // 'label:ua': 'Режим',
         options: [
            {
               label: 'skip', value: 'skip', selected: true,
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
            },
            {
               label: 'mute', value: 'mute',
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
            },
            // {
            //    label: 'full', value: 'full',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
            //    // 'label:vi': '',
            //    // 'label:id': '',
            //    // 'label:es': '',
            //    // 'label:pt': '',
            //    // 'label:fr': '',
            //    // 'label:it': '',
            //    // 'label:tr': '',
            //    // 'label:de': '',
            //    // 'label:pl': '',
            //    // 'label:ua': '',
            // },
            // {
            //    label: 'poi', value: 'poi',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
            //    // 'label:vi': '',
            //    // 'label:id': '',
            //    // 'label:es': '',
            //    // 'label:pt': '',
            //    // 'label:fr': '',
            //    // 'label:it': '',
            //    // 'label:tr': '',
            //    // 'label:de': '',
            //    // 'label:pl': '',
            //    // 'label:ua': '',
            // },
         ],
      },
      sponsor_block_url: {
         _tagName: 'input',
         label: 'URL',
         type: 'url',
         pattern: "https://.*",
         // title: '',
         placeholder: 'https://domain.com',
         value: 'https://sponsor.ajay.app',
         required: true,
      },
      sponsor_block_seekbar: {
         _tagName: 'input',
         label: 'Show segments on the seekbar',
         type: 'checkbox',
         checked: true,
         title: 'Marks where the segments are, in the colors below',
      },
      sponsor_block_undo: {
         _tagName: 'input',
         label: 'Undo a skip with Enter',
         type: 'checkbox',
         checked: true,
         title: 'For 5 seconds after a skip: Enter or the button in the player goes back to the skipped part',
         'data-dependent': { 'sponsor_block_action': ['skip'] },
      },
      sponsor_block_notification: {
         _tagName: 'input',
         label: 'Show OSD notification',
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
         // 'data-dependent': { 'player-indicator': true },
      },
      // colors
      sponsor_block_color_sponsor: {
         _tagName: 'input',
         type: 'color',
         value: '#08D00B',
         label: 'Color - Ads/Sponsor',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['sponsor'] },
      },
      sponsor_block_color_selfpromo: {
         _tagName: 'input',
         type: 'color',
         value: '#F8FA00',
         label: 'Color - Unpaid/Self Promotion',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['selfpromo'] },
      },
      sponsor_block_color_interaction: {
         _tagName: 'input',
         type: 'color',
         value: '#C900FB',
         label: 'Color - Reminder Subscribe',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['interaction'] },
      },
      sponsor_block_color_intro: {
         _tagName: 'input',
         type: 'color',
         value: '#00F4F3',
         label: 'Color - intro',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['intro'] },
      },
      sponsor_block_color_outro: {
         _tagName: 'input',
         type: 'color',
         value: '#0102F3',
         label: 'Color - Endcards/Credits',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['outro'] },
      },
      // sponsor_block_color_poi_highlight: {
      //    _tagName: 'input',
      //    type: 'color',
      //    value: '#00ff6b', // '0, 255, 107'
      //    label: 'Color - Highlight',
      //    // 'label:zh': '颜色',
      //    // 'label:ja': '色',
      //    // 'label:ko': '색깔',
      //    // 'label:vi': '',
      //    // 'label:id': 'Warna',
      //    // 'label:es': 'Color',
      //    // 'label:pt': 'Cor',
      //    // 'label:fr': 'Couleur',
      //    // 'label:it': 'Colore',
      //    // 'label:tr': 'Renk',
      //    // 'label:de': 'Farbe',
      //    // 'label:pl': 'Kolor',
      //    // 'label:ua': 'Колір',
      //    'data-dependent': { 'sponsor_block_category': ['poi_highlight'] },
      // },
      sponsor_block_color_preview: {
         _tagName: 'input',
         type: 'color',
         value: '#0B85C8',
         label: 'Color - Preview/Recap',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['preview'] },
      },
      sponsor_block_color_music_offtopic: {
         _tagName: 'input',
         type: 'color',
         value: '#FF9D04',
         // label: 'Color - Music: Non-Music Section',
         label: 'Color - Non-Music Section',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['music_offtopic'] },
      },
      sponsor_block_color_exclusive_access: {
         _tagName: 'input',
         type: 'color',
         value: '#F2177B',
         label: 'Color - Full Video Label Only',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['exclusive_access'] },
      },
      sponsor_block_color_filler: {
         _tagName: 'input',
         type: 'color',
         value: '#7E00FF',
         label: 'Color - Off-topic/Filler',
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
         // 'label:pl': 'Kolor',
         // 'label:ua': 'Колір',
         'data-dependent': { 'sponsor_block_category': ['filler'] },
      },
   }
});
