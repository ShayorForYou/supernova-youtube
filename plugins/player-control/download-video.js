/* global movie_player -- globals of the YouTube page */
// for test:
// https://www.youtube.com/watch?v=J07l-Qe9xgs - thanks button

window.nova_plugins.push({
   id: 'download-video',
   title: 'Download video',
   desc: "Adds a download button that sends the video to an external service",
   // 'title:zh': '下载视频',
   // 'title:ja': 'ビデオをダウンロードする',
   // 'title:ko': '',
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
   section: 'player-control',
   // desc: '',
   _runtime: user_settings => {
      let menuList;


      // alt - https://greasyfork.org/en/scripts/496975-gaston-s-video-image-downloader

      NOVA.waitSelector('#movie_player .ytp-right-controls')
         .then(container => {
            const
               // container <a>
               SELECTOR_BTN_CONTAINER_CLASS_NAME = 'nova-video-download',
               containerBtn = document.createElement('button'),
               // list <ul>
               SELECTOR_BTN_LIST_ID = SELECTOR_BTN_CONTAINER_CLASS_NAME + '-list',
               dropdownMenu = document.createElement('ul'),
               // btn <span>
               SELECTOR_BTN_LABEL_ID = SELECTOR_BTN_CONTAINER_CLASS_NAME + '-label',
               SELECTOR_BTN_LABEL = '#' + SELECTOR_BTN_LABEL_ID,
               labelBtn = document.createElement('span');

            let menuVideoId; // the video the menu was built for
            // the menu of the previous video is not shown on the next one
            NOVA.runOnPageLoad(() => {
               dropdownMenu.textContent = '';
               menuVideoId = null;
            });
            // the menu opens on hover: it is built then, once for each video
            containerBtn.addEventListener('mouseenter', generateMenu);
            containerBtn.addEventListener('focus', generateMenu);

            // custon tooltip (with animation)
            // NOVA.css.push(
            //    `${SELECTOR_BTN_LABEL}[tooltip]::before {
            //       content: attr(tooltip);
            //       position: absolute;
            //       top: -3em;
            //       line-height: normal;
            //       background-color: rgba(28,28,28,.9);
            //       border-radius: 2px;
            //       padding: 5px 9px;
            //       color: white;
            //       font-weight: bold;
            //       white-space: nowrap;

            //       /*animation*/
            //       --scale: 0;
            //       transform: translateX(-25%) scale(var(--scale));
            //       transition: 50ms transform;
            //       transform-origin: bottom center;
            //    }
            //    ${SELECTOR_BTN_LABEL}[tooltip]:hover::before {
            //       --scale: 1
            //    }`);
            NOVA.css.menu();
            NOVA.css.push(
               `${SELECTOR_BTN_LABEL} {
                  display: flex;
                  align-items: center;
                  justify-content: center;
                  width: 100%;
                  height: 100%;
               }
               ${SELECTOR_BTN_LABEL} svg {
                  width: 24px;
                  height: 24px;
               }
               .ytp-big-mode ${SELECTOR_BTN_LABEL} svg {
                  width: 30px;
                  height: 30px;
               }`);

            containerBtn.classList.add('ytp-button', SELECTOR_BTN_CONTAINER_CLASS_NAME, 'nova-right-custom-button', 'nova-player-menu-btn');
            containerBtn.setAttribute('aria-label', 'Download');
            // btn <span>
            labelBtn.id = SELECTOR_BTN_LABEL_ID;
            // labelBtn.title = 'Nova video download';
            labelBtn.setAttribute('tooltip', 'Download the video or its sound');
            // labelBtn.textContent = '🡇'; // '🖫'
            // // labelBtn.innerHTML =  NOVA.createSafeHTML(
            // //    `<svg viewBox="0 0 120 120" width="100%" height="100%" style="scale:.6;">
            // //       <g fill="currentColor">
            // //          <path d="M96.215 105h-72.18c-3.33 0-5.94-2.61-5.94-5.94V75.03c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94v18h60.03v-18c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94v24.03c.27 3.33-2.34 5.94-5.67 5.94Zm-32.4-34.47c-2.07 1.89-5.4 1.89-7.56 0l-18.72-17.19c-2.07-1.89-2.07-4.86 0-6.84 2.07-1.98 5.4-1.89 7.56 0l8.91 8.19V20.94c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94V54.6l8.91-8.19c2.07-1.89 5.4-1.89 7.56 0 2.07 1.89 2.07 4.86 0 6.84l-18.54 17.28Z" />
            // //       </g>
            // //    </svg>`);
            // // // `<svg viewBox="-140 -140 500 500" width="100%" height="100%" style="scale: .9;">
            // // //    <g fill="currentColor">
            // // //       <path d="M198.5,0h-17v83h-132V0h-49v231h230V32.668L198.5,0z M197.5,199h-165v-83h165V199z" />
            // // //       <rect width="33" x="131.5" height="66" />
            // // //    </g>
            // // // </svg>`);
            // // fix - This document requires 'TrustedHTML' assignment.
            // labelBtn.append((function createSvgIcon() {
            //    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            //    svg.setAttribute('width', '100%');
            //    svg.setAttribute('height', '100%');
            //    svg.setAttribute('viewBox', '0 0 120 120');
            //    svg.style.scale = .6;

            //    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            //    g.setAttribute('fill', 'currentColor');

            //    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            //    path.setAttribute('d', 'M96.215 105h-72.18c-3.33 0-5.94-2.61-5.94-5.94V75.03c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94v18h60.03v-18c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94v24.03c.27 3.33-2.34 5.94-5.67 5.94Zm-32.4-34.47c-2.07 1.89-5.4 1.89-7.56 0l-18.72-17.19c-2.07-1.89-2.07-4.86 0-6.84 2.07-1.98 5.4-1.89 7.56 0l8.91 8.19V20.94c0-3.33 2.61-5.94 5.94-5.94 3.33 0 5.94 2.61 5.94 5.94V54.6l8.91-8.19c2.07-1.89 5.4-1.89 7.56 0 2.07 1.89 2.07 4.86 0 6.84l-18.54 17.28Z');

            //    g.append(path);
            //    svg.append(g);

            //    return svg;
            // })());
            // labelBtn.innerHTML =  NOVA.createSafeHTML(
            //    `<svg viewBox="0 0 582.207 582.207" width="100%" height="100%" style="scale:.7;">
            //       <g fill="currentColor">
            //          <path d="M389.752,324.006V125.105c0-6.249-5.066-11.316-11.316-11.316H203.771c-6.249,0-11.316,5.067-11.316,11.316v198.893 h-53.672c-15.618,0-19.327,8.955-8.28,20L271.11,484.605c11.047,11.047,28.955,11.047,40,0L451.711,344 c11.047-11.047,7.338-20.002-8.279-20.002h-53.68V324.006z" />
            //       </g>
            //    </svg>`);
            // fix - This document requires 'TrustedHTML' assignment.
            labelBtn.append((function createSvgIcon() {
               // outlined, like the icons of the player
               const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
               svg.setAttribute('viewBox', '0 0 24 24');
               svg.setAttribute('fill', 'none');
               svg.setAttribute('stroke', 'currentColor');
               svg.setAttribute('stroke-width', '2');
               svg.setAttribute('stroke-linecap', 'round');
               svg.setAttribute('stroke-linejoin', 'round');

               const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
               path.setAttribute('d', 'M12 4v11m-4.5-4.5L12 15l4.5-4.5M5 19h14');
               svg.append(path);

               return svg;
            })());

            // list <ul>
            dropdownMenu.id = SELECTOR_BTN_LIST_ID;
            dropdownMenu.className = 'nova-player-menu';

            containerBtn.append(labelBtn, dropdownMenu);
            container.prepend(containerBtn);

            async function generateMenu() {
               if (!(menuList = document.getElementById(SELECTOR_BTN_LIST_ID))) return;

               const videoId = NOVA.queryURL.get('v') || movie_player.getVideoData().video_id;
               if (!videoId || videoId === menuVideoId) return;
               menuVideoId = APIs.videoId = videoId;
               menuList.textContent = ''; // clear the menu of the previous video

               let downloadVideoList;
               switch (user_settings.download_video_mode) {
                  case 'cobalt':
                     downloadVideoList = APIs.Cobalt();
                     break;
                  // the list of sites. Also for modes saved in older versions, whose services are gone
                  default:
                     downloadVideoList = APIs.third_party();
               }

               downloadVideoList
                  .filter(i => i?.codec)
                  .forEach(item => {
                     const menuItem = document.createElement('li');
                     menuItem.textContent = item.codec;
                     if (item.quality) {
                        const detail = document.createElement('span');
                        detail.className = 'nova-player-menu-detail';
                        detail.textContent = String(item.quality).replace(/,/g, ', ');
                        menuItem.append(detail);
                     }
                     if (item.note) menuItem.classList.add('note');

                     menuItem.addEventListener('click', async evt => {
                        evt.stopPropagation(); // not a click on the player button
                        if (item.note) return;
                        try {
                           if (typeof item.custom_fn === 'function') {
                              labelBtn.style.cursor = 'wait';
                              await item.custom_fn(item);
                           }
                           else if (item.link_new_tab) {
                              window.open(item.link_new_tab, '_blank', 'noopener');
                           }
                        }
                        catch (err) {
                           console.error('download-video:', err);
                           alert(err.message);
                        }
                        finally {
                           labelBtn.style.cursor = '';
                        }
                     }, { capture: true });

                     menuList.append(menuItem);
                  });
            }
         });

      const APIs = {
         // videoId: '',

         // the heights the video has, highest first
         getQualityAvailableList() {
            const qualityList = {
               highres: 4320,
               hd2880: 2880,
               hd2160: 2160,
               hd1440: 1440,
               hd1080: 1080,
               hd720: 720,
               large: 480,
               medium: 360,
               small: 240,
               tiny: 144,
            };
            // "auto" and unknown names have no height
            return [...new Set(movie_player.getAvailableQualityData()
               .map(i => qualityList[i.quality])
               .filter(Boolean))];
         },

         // https://github.com/imputnet/cobalt/blob/main/docs/api.md
         // The public server (api.cobalt.tools) answers only its own site: it needs a token from a captcha
         // and it no longer takes YouTube. A server of the user's own (self-hosted or a community one) is used
         Cobalt() {
            const serverUrl = (user_settings.download_video_cobalt_url || '').trim().replace(/\/+$/, '');

            if (!serverUrl) {
               return [
                  { codec: 'Cobalt needs a server: add its address in the settings. Until then, these sites:', note: true },
                  ...this.third_party(),
               ];
            }

            const vidlist = [];
            ['h264', 'vp9'].forEach(codec => {
               this.getQualityAvailableList().forEach(quality => {
                  vidlist.push({
                     codec,
                     quality: quality + 'p',
                     data: { downloadMode: 'auto', youtubeVideoCodec: codec, videoQuality: String(quality) },
                     custom_fn: CobaltAPI,
                  });
               });
            });

            return [
               ...vidlist,
               ...['mp3', 'ogg', 'wav', 'opus']
                  .map(format => ({ codec: format, data: { downloadMode: 'audio', audioFormat: format }, custom_fn: CobaltAPI })),
            ];

            async function CobaltAPI(item) {
               const apiKey = (user_settings.download_video_cobalt_key || '').trim();
               let json;
               try {
                  json = await NOVA.fetch(serverUrl + '/', {
                     method: 'POST',
                     headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        ...(apiKey && { 'Authorization': 'Api-Key ' + apiKey }),
                     },
                     body: JSON.stringify({
                        url: 'https://www.youtube.com/watch?v=' + APIs.videoId,
                        filenameStyle: 'basic',
                        disableMetadata: true, // privacy
                        ...item.data,
                     }),
                  });
               }
               catch (err) {
                  throw new Error(`Cobalt: the server ${serverUrl} can't be reached (${err.message})`, { cause: err });
               }

               switch (json?.status) {
                  case 'tunnel':
                  case 'redirect':
                     return downloadFile(json.url);
                  case 'picker': // several files: the first one, or the audio
                     return downloadFile(json.picker?.[0]?.url || json.audio);
                  case 'local-processing':
                     throw new Error('Cobalt: this server wants the browser to put the file together. Use its own web page or another server');
                  case 'error': {
                     const code = json.error?.code || '';
                     if (code.startsWith('error.api.auth')) {
                        throw new Error(`Cobalt: the server needs an API key, or the key is wrong (${code})`);
                     }
                     throw new Error('Cobalt: ' + code);
                  }
                  default:
                     throw new Error('Cobalt: unexpected answer from ' + serverUrl);
               }
            }
         },

         // sites that download it themselves: the video opens there
         third_party() {
            const url = 'https://www.youtube.com/watch?v=' + APIs.videoId;
            return [
               {
                  quality: 'mp3,mp4,m4a,aac,3gp,avi,mov,mkv',
                  codec: 'clipconverter.cc',
                  link_new_tab: 'https://www.clipconverter.cc/3/?url=' + url,
               },
               {
                  quality: 'mp3,mp4,m4a,webm,aac,flac,opus,ogg,wav',
                  codec: 'loader.to',
                  custom_fn: () =>
                     NOVA.openPopup({
                        url: 'https://loader.to/api/card2/?url=' + url,
                        width: 960, height: 350,
                     }),
               },
               {
                  quality: 'mp4,m4a,webm,opus',
                  codec: 'savefrom.net',
                  // the site redirects: the link is kept in the hash
                  link_new_tab: 'https://savefrom.net/#url=' + url,
               },
               {
                  quality: 'mp3,mp4,ogg,3gp',
                  codec: 'yt5s',
                  link_new_tab: 'https://yt5s.com/watch?v=' + APIs.videoId,
               },
               {
                  quality: 'mp3,mp4,ogg,3gp',
                  codec: 'snapsave.io',
                  link_new_tab: 'https://snapsave.io/?q=' + APIs.videoId,
               },
               {
                  quality: 'mp3,mp4,ogg,3gp',
                  codec: 'x2download.app',
                  link_new_tab: 'https://x2download.app/?q=' + APIs.videoId,
               },
               {
                  quality: 'mp3',
                  codec: 'conv2.be',
                  link_new_tab: 'https://conv2.be/watch?v=' + APIs.videoId,
               },
               {
                  quality: 'mp3',
                  codec: 'onlymp3.app',
                  link_new_tab: 'https://onlymp3.app/convert/' + APIs.videoId,
               },
            ];
         },
      };

      // The file comes from another site: a link with "download" would only open it in place of YouTube.
      // A new tab downloads it (the server sends it as a file) and closes
      function downloadFile(url) {
         if (!url) throw new Error('Download: the server gave no link');
         const link = document.createElement('a');
         link.href = url;
         link.target = '_blank';
         link.rel = 'noopener noreferrer';
         link.click();
      }
   },
   options: {
      download_video_mode: {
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
         // 'label:ua': 'Режим',
         // title: '',
         options: [
            // https://savetube.io/
            {
               label: 'Cobalt (your server)', value: 'cobalt',
               // 'label:zh': '',
               // 'label:ja': '',
               // 'label:ko': '',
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
            //    label: 'loader.to', value: 'loader.to',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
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
            //    label: 'tubenightly', value: 'tubenightly',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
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
            //    label: 'poketube', value: 'poketube',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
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
            {
               label: 'Download sites', value: 'third_party_methods', selected: true,
               // label: 'links to external', value: 'third_party',
               // 'label:zh': '',
               // 'label:ja': '',
               // 'label:ko': '',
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
            //    label: 'direct', value: 'direct',
            //    // 'label:zh': '',
            //    // 'label:ja': '',
            //    // 'label:ko': '',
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
      download_video_cobalt_url: {
         _tagName: 'input',
         label: 'Cobalt server',
         type: 'url',
         pattern: 'https?://.*',
         placeholder: 'https://cobalt.example.com',
         title: 'A Cobalt server that takes YouTube: your own or a community one. The public cobalt.tools server works only on its own site',
         'data-dependent': { 'download_video_mode': ['cobalt'] },
      },
      download_video_cobalt_key: {
         _tagName: 'input',
         label: 'API key',
         type: 'text',
         placeholder: 'only if the server asks for one',
         title: 'Sent as "Authorization: Api-Key ..."',
         'data-dependent': { 'download_video_mode': ['cobalt'] },
      },
   }
});
