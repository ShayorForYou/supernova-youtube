// for test:
// https://www.youtube.com/watch?v=9JzmYISeRMA&list=OLAK5uy_kDx6ubTnuS4mYHCPyyX1NpXyCtoQN08M4
// https://www.youtube.com/watch?v=Y07--9_sLpA&list=OLAK5uy_nMilHFKO3dZsuNgVWmEKDZirwXRXMl9yM - hidden playlist
// https://www.youtube.com/watch?v=2YV6IJLoBv4&list=PLbO4IdMhlVR4MNf0V2inF2XqVj-Ch3FeV - hidden playlist

window.nova_plugins.push({
   id: 'playlist-toggle-autoplay',
   title: 'Add playlist autoplay control button',
   desc: "Adds a button that stops or allows automatic play of the next video in a playlist",
   // 'title:zh': '播放列表自动播放控制',
   // 'title:ja': 'プレイリストの自動再生コントロール',
   // 'title:ko': '재생 목록 자동 재생 제어',
   // 'title:vi': '',
   // 'title:id': 'Tombol kontrol putar otomatis daftar putar',
   // 'title:es': 'Control de reproducción automática de listas de reproducción',
   // 'title:pt': 'Controle de reprodução automática da lista de reprodução',
   // 'title:fr': 'Contrôle de lecture automatique de la liste de lecture',
   // 'title:it': 'Pulsante di controllo della riproduzione automatica della playlist',
   // 'title:tr': 'Oynatma listesi otomatik oynatma kontrolü',
   // 'title:de': 'Steuerung der automatischen Wiedergabe von Wiedergabelisten',
   'title:pl': 'Kontrola autoodtwarzania listy odtwarzania',
   // 'title:ua': 'Кнопка керування автовідтворенням',
   run_on_pages: 'watch, -mobile',
   // restart_on_location_change: true,
   section: 'playlist',
   // desc: '',
   _runtime: user_settings => {
      // alt1 - https://greasyfork.org/en/scripts/415542-youtube-prevent-playlist-autoplay
      // alt2 - https://greasyfork.org/en/scripts/375429-youtube-disable-playlist-autoplay
      // alt3 - https://greasyfork.org/en/scripts/481929-youtube-playlist-autoplay-button
      // alt4 - https://greasyfork.org/en/scripts/480708-youtube-playlist-autoplay

      // if (window.nova_playlistReversed) return; // conflict with plugin [playlist-reverse]

      const
         SELECTOR_ID = 'nova-playlist-autoplay-btn', // .switcher
         SELECTOR = '#' + SELECTOR_ID; // for css

      let isAutoplay = !['false', false].includes(user_settings.playlist_autoplay); // "play" is the default

      // init autoplayCheckbox style
      NOVA.css.push(
         `#playlist-action-menu .top-level-buttons {
            align-items: center;
         }
         ${SELECTOR}[type=checkbox] {
            --height: 1em;
            width: 2.2em;
         }
         ${SELECTOR}[type=checkbox]:after {
            transform: scale(1.5);
         }
         ${SELECTOR}[type=checkbox] {
            --opacity: .7;
            --color: white;
            height: var(--height);
            line-height: 1.6em;
            border-radius: 3em;
            background-color: var(--paper-toggle-button-unchecked-bar-color, black);
            appearance: none;
            -webkit-appearance: none;
            position: relative;
            cursor: pointer;
            outline: 0;
            border: none;
         }
         ${SELECTOR}[type=checkbox]:after {
            position: absolute;
            top: 0;
            left: 0;
            content: '';
            width: var(--height);
            height: var(--height);
            border-radius: 50%;
            background-color: var(--color);
            box-shadow: 0 0 .25em rgba(0, 0, 0, .3);
            /* box-shadow: 0 .1em .25em #999; */
         }
         ${SELECTOR}[type=checkbox]:checked:after {
            left: calc(100% - var(--height));
            --color: var(--paper-toggle-button-checked-button-color, var(--primary-color));
         }
         ${SELECTOR}[type=checkbox]:focus, input[type=checkbox]:focus:after {
            transition: all 200ms ease-in-out;
         }
         ${SELECTOR}[type=checkbox]:disabled {
            opacity: .3;
         }`);

      const checkbox = document.createElement('input');
      checkbox.id = SELECTOR_ID;
      checkbox.type = 'checkbox';
      checkbox.addEventListener('change', () => {
         isAutoplay = checkbox.checked;
         const manager = NOVA.playlist.getManager();
         if (manager) manager.canAutoAdvance_ = isAutoplay;
         setAutoplay();
      });
      setAutoplay();
      NOVA.playlist.addButton(checkbox, true);

      // YouTube turns the autoplay on again when the page changes
      document.addEventListener('yt-page-data-updated', setAutoplay);
      document.addEventListener('yt-playlist-data-updated', () => queueMicrotask(setAutoplay));

      // Only turns it off: YouTube itself turns it off too (while the page changes, by the sleep timer)
      function setAutoplay() {
         const manager = NOVA.playlist.getManager();
         if (manager && (!isAutoplay || isBeforeHiddenVideos(manager))) manager.canAutoAdvance_ = false;

         checkbox.checked = isAutoplay;
         checkbox.title = `Playlist Autoplay is ${isAutoplay ? 'ON' : 'OFF'}`;
         checkbox.setAttribute('aria-label', 'Playlist autoplay');
      }

      // fix (issue #52 of the original project): after the last available video the playback goes to the hidden ones
      // ex: https://www.youtube.com/watch?v=-whp15J2n_M&list=FLsWT--HCC3qCRRPDqDCCGKA
      function isBeforeHiddenVideos(manager) {
         const
            contents = NOVA.playlist.getData()?.contents || [],
            currentIdx = contents.findIndex(item => item.playlistPanelVideoRenderer?.selected);
         return currentIdx > -1
            && contents[currentIdx + 1]?.hasOwnProperty('messageRenderer')
            && !manager.playlistComponent?.loopOn;
      }

   },
   options: {
      playlist_autoplay: {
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
               label: 'play', value: true, selected: true,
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
               label: 'stop', value: false,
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
