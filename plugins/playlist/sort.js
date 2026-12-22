// for test:
// https://www.youtube.com/watch?v=5TIp7oVKHq8&list=PLbpi6ZahtOH6Blw3RGYpWkSByi_T7Rygb
// https://www.youtube.com/watch?v=0MHkepHN4uM&list=PLS3XGZxi7cBXnYfJpUas1ud6XATvWATHb - 5000 videos
// https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=RDaqz-KE-bpKQ - mix (endless, the button is greyed out)

window.nova_plugins.push({
   id: 'playlist-sort',
   title: 'Add playlist sort button',
   desc: 'Plays a playlist sorted by upload date, views, length, title or channel. Upload date and views need your YouTube API key',
   run_on_pages: 'watch, -mobile',
   section: 'playlist',
   opt_api_key_warn: true,
   _runtime: user_settings => {

      // Nothing is read, sorted or requested until an order is chosen in the menu.

      const
         STORAGE_MODES = 'nova-playlist-sort', // {playlist id: mode}, the last used is the last
         STORAGE_VALUES = 'nova-playlist-sort:', // + playlist id
         MAX_SAVED = 20, // playlists
         MAX_AGE = 7 * 24 * 60 * 60 * 1000, // of the saved values
         PANEL_LIMIT = 200, // YouTube sends not more videos around the current one
         API_LIMIT = 50, // videos per request
         API_PARALLEL = 5, // requests
         MODES = {
            oldest: { label: 'Oldest first', field: 'date' },
            newest: { label: 'Newest first', field: 'date', desc: true },
            views: { label: 'Most viewed', field: 'views', desc: true },
            shortest: { label: 'Shortest first', field: 'length' },
            longest: { label: 'Longest first', field: 'length', desc: true },
            title: { label: 'Title A to Z', field: 'title' },
            'title-desc': { label: 'Title Z to A', field: 'title', desc: true },
            channel: { label: 'Channel A to Z', field: 'channel' },
         },
         // The page has them for the videos it shows. The rest is only in the API
         FIELDS_OF_PAGE = {
            length: video => toSeconds(video.lengthText?.simpleText || getText(video.lengthText)),
            title: video => getText(video.title),
            channel: video => getText(video.longBylineText || video.shortBylineText),
         },
         FIELDS_OF_VIDEOS = {
            date: { part: 'snippet', fields: 'snippet(publishedAt)', get: item => toTime(item.snippet.publishedAt) },
            views: { part: 'statistics', fields: 'statistics(viewCount)', get: item => +item.statistics?.viewCount || 0 },
            length: { part: 'contentDetails', fields: 'contentDetails(duration)', get: item => toSeconds(formatLength(item.contentDetails.duration)) },
         },
         hasKey = Boolean(user_settings['user-api-key']?.trim()),
         loaded = new Map(), // playlist id + field => {total, complete, values: Map(video id => number), positions}, or {isPrivate}
         loading = new Set(), // playlist id
         details = new Map(), // video id => data for the panel, of the videos YouTube has not sent
         sortedCache = new WeakMap(); // data => {mode: ids}

      let
         longPlaylist, // {id, total, videos: [{id, date, title, channel}]}, the last requested one
         revision = 0, // of "loaded" and "details"
         modes = {}, // not saved without the access to the storage
         menu;

      try { modes = JSON.parse(localStorage.getItem(STORAGE_MODES)) || {}; }
      catch { /* no access, or not JSON */ }

      const
         button = NOVA.playlist.createButton({
            id: 'nova-playlist-sort-btn',
            label: 'Sort playlist',
            icon: { viewBox: '0 0 24 24', paths: ['M3 18h6v-2H3v2zM3 6v2h18V6H3zm0 7h12v-2H3v2z'] },
            onclick: toggleMenu,
         }),
         order = {
            priority: 1, // chosen for this playlist: before the reverse order, which is for all
            getToken(source) {
               return getMode(source.playlistId) && getData(source)
                  && [source.playlistId, modes[source.playlistId], getCurrentId(source), revision].join();
            },
            playlist: sortPlaylist,
            autoplay: sortAutoplay,
            turnOff: () => setMode(getListId()),
            update: updateButton,
         };

      button.setAttribute('aria-haspopup', 'menu');
      updateButton();
      NOVA.playlist.addOrder(order);
      NOVA.playlist.addButton(button);

      function getListId() {
         return NOVA.queryURL.get('list');
      }

      function getMode(listId) {
         return MODES[modes[listId]];
      }

      function setMode(listId, mode) {
         if (!listId || modes[listId] == mode) return;

         delete modes[listId]; // to be the last
         if (mode) modes[listId] = mode;

         const forgotten = Object.keys(modes).slice(0, -MAX_SAVED);
         forgotten.forEach(id => delete modes[id]);
         try {
            [...forgotten, ...(mode ? [] : [listId])].forEach(id => localStorage.removeItem(STORAGE_VALUES + id));
            localStorage.setItem(STORAGE_MODES, JSON.stringify(modes));
            // loaded before for this page, and forgotten when another order was chosen
            const data = mode && loaded.get(listId + MODES[mode].field);
            if (data?.complete) save(listId, MODES[mode].field, data);
         }
         catch { /* no access: the choice is kept until the page reloads */ }
      }

      // Called often: on every event of the playlist
      function updateButton() {
         const
            listId = getListId(),
            mode = getMode(listId),
            isLoading = loading.has(listId),
            source = mode && NOVA.playlist.getSourceData(),
            isReady = source && source.playlistId == listId && !source.isInfinite,
            data = isReady && getData(source);

         button.setAttribute('aria-pressed', Boolean(mode));
         button.setAttribute('aria-busy', isLoading);
         button.title = 'Sort playlist: ' + (isLoading ? 'loading...' : mode?.label || 'OFF')
            + (data && !data.complete ? ` (only the ${data.values.size} loaded videos)` : '');

         if (isReady && !isLoading) load(source);
      }

      // -------- menu

      function toggleMenu() {
         if (!button.showPopover) { // an old browser: the next order instead of the menu
            const names = ['', ...Object.keys(MODES).filter(name => hasKey || FIELDS_OF_PAGE[MODES[name].field])];
            return choose(names[(names.indexOf(modes[getListId()] || '') + 1) % names.length]);
         }
         menu ||= createMenu();
         if (menu.matches(':popover-open')) return menu.hidePopover();

         const mode = getMode(getListId()) ? modes[getListId()] : '';
         menu.childNodes.forEach(item => item.setAttribute('aria-checked', item.dataset.mode == mode));
         menu.showPopover();

         const
            place = button.getBoundingClientRect(),
            { width, height } = menu.getBoundingClientRect(),
            top = (place.bottom + height + 8 > innerHeight) ? place.top - height - 4 : place.bottom + 4;
         menu.style.left = Math.max(8, Math.min(place.left, innerWidth - width - 8)) + 'px';
         menu.style.top = Math.max(8, top) + 'px';
         menu.querySelector('[aria-checked=true]').focus();
      }

      function createMenu() {
         NOVA.css.push(
            `#nova-playlist-sort-menu {
               position: fixed;
               inset: auto;
               margin: 0;
               padding: 8px 0;
               min-width: 200px;
               max-height: calc(100vh - 16px);
               box-sizing: border-box;
               overflow-y: auto;
               border: 0;
               border-radius: 12px;
               background: var(--yt-spec-menu-background, #fff);
               color: var(--yt-spec-text-primary, #0f0f0f);
               box-shadow: 0 4px 32px rgba(0, 0, 0, .2);
               font: 1.4rem/2rem "Roboto", "Arial", sans-serif;
            }
            #nova-playlist-sort-menu button {
               display: flex;
               align-items: center;
               width: 100%;
               padding: 8px 16px 8px 12px;
               border: 0;
               background: none;
               color: inherit;
               font: inherit;
               text-align: start;
               cursor: pointer;
            }
            #nova-playlist-sort-menu button::before {
               content: "";
               width: 24px;
               color: #2196f3;
            }
            #nova-playlist-sort-menu button[aria-checked=true]::before { content: "\\2713"; }
            #nova-playlist-sort-menu button:is(:hover, :focus-visible) {
               outline: 0;
               background: var(--yt-spec-badge-chip-background, rgba(128, 128, 128, .2));
            }
            #nova-playlist-sort-menu small {
               margin-inline-start: auto;
               padding-inline-start: 16px;
               color: var(--yt-spec-text-secondary, #606060);
               font-size: 1.2rem;
            }`);

         const el = document.createElement('div');
         el.id = 'nova-playlist-sort-menu';
         el.popover = 'auto'; // the browser closes it: a click outside, Esc
         el.setAttribute('role', 'menu');
         el.setAttribute('aria-label', 'Sort playlist');
         el.append(...[['', { label: 'Playlist order' }], ...Object.entries(MODES)].map(([mode, { label, field }]) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.dataset.mode = mode;
            item.setAttribute('role', 'menuitemradio');
            item.append(label);
            if (field && !FIELDS_OF_PAGE[field] && !hasKey) {
               const hint = document.createElement('small');
               hint.textContent = 'needs API key';
               item.append(hint);
            }
            item.addEventListener('click', () => {
               el.hidePopover();
               choose(mode);
            });
            return item;
         }));
         el.addEventListener('keydown', evt => {
            if (evt.key != 'Escape') evt.stopPropagation(); // the arrows are shortcuts of the player
            const
               items = [...el.childNodes],
               idx = items.indexOf(document.activeElement),
               next = { ArrowDown: idx + 1, ArrowUp: idx - 1, Home: 0, End: -1 }[evt.key];
            if (next === undefined) return;
            evt.preventDefault();
            items.at(next % items.length).focus();
         });
         document.addEventListener('yt-navigate-start', () => el.hidePopover());
         document.body.append(el);
         return el;
      }

      function choose(mode) {
         const listId = getListId();
         if (!listId || loading.has(listId)) return;

         if (mode && !FIELDS_OF_PAGE[MODES[mode].field] && !hasKey) {
            return showError(`"${MODES[mode].label}" needs your YouTube API key. Add it in the Supernova settings`);
         }
         setMode(listId, mode || undefined);
         mode ? NOVA.playlist.useOrder(order) : NOVA.playlist.applyOrder();
      }

      // -------- values

      function isLong(source) {
         return source.totalVideos > PANEL_LIMIT;
      }

      function getVideos(source) {
         return source.contents.map(item => item.playlistPanelVideoRenderer).filter(Boolean);
      }

      /** @return {object*} what is known about the videos for the chosen order. Nothing until it is loaded */
      function getData(source) {
         const
            { field } = getMode(source.playlistId),
            data = loaded.get(source.playlistId + field);

         if (data?.values && (data.total == source.totalVideos || !data.complete)) return data;
         // the page is enough, or there is nothing else
         if (FIELDS_OF_PAGE[field] && !(isLong(source) && hasKey && !data?.isPrivate)) return readPage(source, field);
      }

      function readPage(source, field) {
         const cache = readPage.cache ||= new WeakMap();
         let fields = cache.get(source);
         if (!fields) cache.set(source, fields = {});
         return fields[field] ||= makeData(source, !isLong(source), getVideos(source)
            .filter(video => !video.unplayableText)
            // a live stream has no length: it is the last one
            .map(video => [video.videoId, FIELDS_OF_PAGE[field](video) ?? null]));
      }

      /** @param {array} pairs - [video id, number, text or null] in the order of the playlist */
      function makeData(source, complete, pairs) {
         // Texts are replaced with their place in the alphabet: sorted once, and little to save. "Part 2" is before "Part 10"
         if (pairs.some(([, value]) => typeof value == 'string')) {
            const
               { compare } = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }),
               texts = [...new Set(pairs.map(([, value]) => value || ''))].sort(compare),
               places = new Map();
            texts.forEach((text, idx) => places.set(text, idx && !compare(text, texts[idx - 1]) ? places.get(texts[idx - 1]) : idx));
            pairs = pairs.map(([id, value]) => [id, places.get(value || '')]);
         }
         return { total: source.totalVideos, complete, values: new Map(pairs) }; // without repeated videos
      }

      async function load(source) {
         const
            listId = source.playlistId,
            { field, label } = getMode(listId),
            data = getData(source);

         let ids; // only these videos
         if (data) {
            // the page of a long private playlist shows other videos after a while
            if (data.complete || FIELDS_OF_PAGE[field]) return;
            ids = getVideos(source).map(video => video.videoId).filter(id => !data.values.has(id));
            if (!ids.length) return;
         }
         else {
            const saved = getSaved(source, field);
            if (saved) {
               loaded.set(listId + field, saved);
               revision++;
               queueMicrotask(NOVA.playlist.applyOrder);
               return;
            }
         }

         let failure;
         loading.add(listId);
         button.setAttribute('aria-busy', true);
         button.title = 'Sort playlist: loading...';
         try {
            const result = !ids && isLong(source) && await requestPlaylist(source, field);
            if (result) {
               loaded.set(listId + field, result);
               save(listId, field, result);
            }
            // the key has no access to the playlist: a private one, "Watch later"
            else if (FIELDS_OF_PAGE[field]) loaded.set(listId + field, { isPrivate: true });
            else {
               ids ||= getVideos(source).map(video => video.videoId);
               const
                  values = await requestVideos(ids, field),
                  complete = !isLong(source);
               if (!data && !values.size) throw new Error('nothing found');

               // "null": no answer about it, not asked again
               const pairs = ids.filter(id => values.has(id) || !complete).map(id => [id, values.get(id) ?? null]);
               const partial = makeData(source, complete, [...(data?.values || []), ...pairs]);
               loaded.set(listId + field, partial);
               if (complete) save(listId, field, partial);
            }
            revision++;
         }
         catch (error) {
            console.error('[playlist-sort]', error);
            if (getMode(listId)?.label == label) setMode(listId);
            failure = `Sort playlist: ${error.message}`;
         }
         finally {
            loading.delete(listId);
            NOVA.playlist.applyOrder();
            updateButton();
            if (failure) showError(failure); // after the update: it stays in the tooltip
         }
      }

      /** @return {object*} nothing if the key has no access to the playlist */
      async function requestPlaylist(source, field) {
         const { playlistId, totalVideos } = source;
         if (longPlaylist?.id != playlistId || longPlaylist.total != totalVideos) {
            NOVA.showOSD({ message: `Loading ${totalVideos} videos to sort. The video can play meanwhile`, fade_ms: 5000 });
            const videos = await requestItems(playlistId, totalVideos);
            if (!videos?.length) return;
            longPlaylist = { id: playlistId, total: totalVideos, videos }; // for the other orders of this playlist
         }

         const { videos } = longPlaylist;
         if (!(field in videos[0])) {
            const values = await requestVideos(videos.map(video => video.id), field);
            return makeData(source, true, videos.filter(({ id }) => values.has(id)).map(({ id }) => [id, values.get(id) ?? null]));
         }
         return makeData(source, true, videos.map(video => [video.id, video[field] ?? null]));
      }

      async function requestItems(listId, total) {
         if (['WL', 'LL'].includes(listId)) return;

         const videos = [];
         let pageToken, count = 0;
         do {
            const res = await request('playlistItems', {
               part: 'contentDetails,snippet',
               playlistId: listId,
               maxResults: API_LIMIT,
               fields: 'nextPageToken,items(contentDetails(videoId,videoPublishedAt),snippet(title,videoOwnerChannelTitle))',
               ...(pageToken && { pageToken }),
            });
            if (['playlistNotFound', 'playlistItemsNotAccessible', 'watchLaterNotAccessible'].includes(res.reason)) return;
            if (res.error) throw new Error(res.error);

            res.items?.forEach(({ contentDetails: { videoId, videoPublishedAt }, snippet }) => {
               count++;
               // a private or deleted video has no date
               if (videoPublishedAt) videos.push({
                  id: videoId, date: toTime(videoPublishedAt), title: snippet.title, channel: snippet.videoOwnerChannelTitle,
               });
            });
            button.title = `Sort playlist: loading ${Math.min(99, Math.round(count / total * 100))}%`;
            pageToken = res.nextPageToken;
         } while (pageToken);
         return videos;
      }

      /** @return {Map} video id => value */
      async function requestVideos(ids, field) {
         const
            { part, fields, get } = FIELDS_OF_VIDEOS[field],
            found = new Map(),
            chunks = [];
         for (let i = 0; i < ids.length; i += API_LIMIT) chunks.push(ids.slice(i, i + API_LIMIT));

         while (chunks.length) {
            await Promise.all(chunks.splice(0, API_PARALLEL).map(async chunk => {
               const res = await request('videos', { part, id: chunk.join(), fields: `items(id,${fields})` });
               if (res.error) throw new Error(res.error);
               res.items?.forEach(item => found.set(item.id, get(item)));
            }));
         }
         return found;
      }

      async function request(name, params) {
         return await NOVA.request.API({ request: name, params, api_key: user_settings['user-api-key'] })
            || { error: 'check your YouTube API key in the settings' };
      }

      function getSaved(source, field) {
         try {
            const data = JSON.parse(localStorage.getItem(STORAGE_VALUES + source.playlistId));
            if (data?.field == field && data.total == source.totalVideos && (Date.now() - data.time) < MAX_AGE) {
               return makeData(source, true, data.videos);
            }
         }
         catch { /* no access, or not JSON */ }
      }

      function save(listId, field, { total, values }) {
         if (!getMode(listId)) return;
         try {
            localStorage.setItem(STORAGE_VALUES + listId, JSON.stringify({ field, total, time: Date.now(), videos: [...values] }));
         }
         catch { /* no access, or no space */ }
      }

      // -------- order

      /** @return {array} ids of the videos that are played, sorted */
      function getSorted(source) {
         const
            data = getData(source),
            mode = modes[source.playlistId];
         let sorted = sortedCache.get(data);
         if (!sorted) sortedCache.set(data, sorted = {});

         const ids = sorted[mode] ||= (() => {
            const direction = MODES[mode].desc ? -1 : 1;
            // the same value: the order of the playlist
            return [...data.values]
               .sort(([, a], [, b]) => (a === null || b === null) ? (a === null) - (b === null) : (a - b) * direction)
               .map(([id]) => id);
         })();
         if (isLong(source) && data.complete) return ids;

         // only the videos that YouTube shows, the rest is not available
         const shown = new Set(getVideos(source).map(video => video.videoId));
         return ids.filter(id => shown.has(id));
      }

      function getCurrentId(source) {
         return getVideos(source).find(video => video.selected)?.videoId || NOVA.queryURL.get('v');
      }

      function sortPlaylist(source) {
         const
            currentId = getCurrentId(source),
            videos = new Map(getVideos(source).map(video => [video.videoId, video])),
            ids = getSorted(source),
            currentIdx = Math.max(0, ids.indexOf(currentId)),
            isPart = isLong(source) && getData(source).complete,
            // of a long playlist: a part around the current video
            start = isPart ? Math.max(0, Math.min(currentIdx - 15, ids.length - API_LIMIT)) : 0,
            shownIds = isPart ? ids.slice(start, start + API_LIMIT) : ids;

         if (isLong(source)) loadDetails(shownIds.filter(id => !videos.has(id) && !details.has(id)));

         const contents = shownIds
            .map((id, idx) => {
               const video = videos.get(id) || (details.get(id) && makeVideo(id, source));
               return video && {
                  playlistPanelVideoRenderer: {
                     ...video,
                     selected: id == currentId,
                     // of the current one: the mark "playing"
                     ...(id != currentId && { indexText: { simpleText: String(start + idx + 1) } }),
                  },
               };
            })
            .filter(Boolean);

         // not available videos, and messages ("unavailable videos are hidden")
         if (!isPart) {
            const known = new Set(ids);
            contents.push(...source.contents.filter(item => !known.has(item.playlistPanelVideoRenderer?.videoId)));
         }
         return {
            ...source,
            contents,
            currentIndex: currentIdx,
            localCurrentIndex: Math.max(0, contents.findIndex(item => item.playlistPanelVideoRenderer?.videoId == currentId)),
         };
      }

      function sortAutoplay(autoplay) {
         const
            source = NOVA.playlist.getSourceData(),
            ids = getSorted(source),
            idx = ids.indexOf(getCurrentId(source)); // -1: not in the playlist, the first one is next

         return {
            ...autoplay,
            sets: autoplay.sets.map(set => {
               if (/SHUFFLE/.test(set.mode)) return set;

               const
                  { autoplayVideo, nextButtonVideo, previousButtonVideo, ...rest } = set,
                  isLoop = set.mode == 'LOOP',
                  nextId = ids[idx + 1] || (isLoop && ids[0]),
                  prevId = (idx > 0) ? ids[idx - 1] : (isLoop && ids.at(-1)),
                  template = nextButtonVideo || previousButtonVideo || autoplayVideo;

               return {
                  ...rest,
                  ...(nextId && {
                     autoplayVideo: makeEndpoint(nextId, autoplayVideo || template, source),
                     nextButtonVideo: makeEndpoint(nextId, template, source),
                  }),
                  ...(prevId && { previousButtonVideo: makeEndpoint(prevId, template, source) }),
               };
            }),
         };
      }

      function makeEndpoint(videoId, template, source) {
         const
            { playlistId } = source,
            index = getPosition(videoId, source),
            playerParams = template?.watchEndpoint?.playerParams;
         return {
            clickTrackingParams: template?.clickTrackingParams,
            commandMetadata: {
               webCommandMetadata: {
                  ...template?.commandMetadata?.webCommandMetadata,
                  url: `/watch?v=${videoId}&list=${playlistId}&index=${index + 1}`,
               },
            },
            // the other fields of the template are about its video
            watchEndpoint: { videoId, playlistId, index, ...(playerParams && { playerParams }) },
         };
      }

      /** In the playlist of YouTube */
      function getPosition(videoId, source) {
         const index = getVideos(source).find(video => video.videoId == videoId)?.navigationEndpoint?.watchEndpoint?.index;
         if (index !== undefined) return index;

         const data = getData(source);
         data.positions ||= new Map([...data.values.keys()].map((id, idx) => [id, idx]));
         return data.positions.get(videoId) || 0;
      }

      /** A video for the panel which YouTube has not sent */
      function makeVideo(videoId, source) {
         const
            { title, channel, length } = details.get(videoId),
            template = getVideos(source)[0];
         return {
            videoId,
            title: { simpleText: title, accessibility: { accessibilityData: { label: title } } },
            longBylineText: { runs: [{ text: channel }] },
            shortBylineText: { runs: [{ text: channel }] },
            lengthText: { simpleText: length },
            thumbnail: { thumbnails: [{ url: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`, width: 320, height: 180 }] },
            thumbnailOverlays: [{ thumbnailOverlayTimeStatusRenderer: { text: { simpleText: length }, style: 'DEFAULT' } }],
            navigationEndpoint: makeEndpoint(videoId, template?.navigationEndpoint, source),
            trackingParams: template?.trackingParams,
         };
      }

      async function loadDetails(ids) {
         if (!ids.length || !hasKey) return;
         ids.forEach(id => details.set(id, undefined)); // requested once

         let isFound;
         for (let i = 0; i < ids.length; i += API_LIMIT) {
            const res = await request('videos', {
               part: 'snippet,contentDetails',
               id: ids.slice(i, i + API_LIMIT).join(),
               fields: 'items(id,snippet(title,channelTitle),contentDetails(duration))',
            });
            // the order works without them, the panel shows fewer videos
            if (!res.error) res.items?.forEach(({ id, snippet, contentDetails }) => {
               isFound = true;
               details.set(id, {
                  title: snippet.title,
                  channel: snippet.channelTitle,
                  length: formatLength(contentDetails.duration),
               });
            });
         }
         if (!isFound) return;
         revision++;
         NOVA.playlist.applyOrder();
      }

      // -------- format

      function getText(data) {
         return data?.simpleText || data?.runs?.map(run => run.text).join('');
      }

      function toTime(date) {
         return date && Math.trunc(Date.parse(date) / 1000);
      }

      // "1:02:03" => 3723. Not a length ("LIVE"): nothing
      function toSeconds(length = '') {
         return /^[\d:]+$/.test(length) ? length.split(':').reduce((sum, part) => sum * 60 + +part, 0) : undefined;
      }

      // "PT1H2M3S" => "1:02:03". A live stream: "P0D"
      function formatLength(iso = '') {
         const [, d = 0, h = 0, m = 0, s = 0] = iso.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) || [];
         const hours = d * 24 + +h;
         return [...(hours ? [hours, String(m).padStart(2, '0')] : [+m]), String(s).padStart(2, '0')].join(':');
      }

      function showError(message) {
         button.title = message;
         NOVA.showOSD({ message, fade_ms: 5000 });
      }

   },
});
