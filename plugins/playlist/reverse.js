// for test:
// https://www.youtube.com/watch?v=lt2otCCtDZA&list=OLAK5uy_kDx6ubTnuS4mYHCPyyX1NpXyCtoQN08M4&index=2

window.nova_plugins.push({
   id: 'playlist-reverse',
   // title: 'Enable reverse playlist control',
   title: 'Add playlist reverse order button',
   desc: "Adds a button that plays the playlist in reverse order",
   // 'title:zh': '添加按钮反向播放列表顺序',
   // 'title:ja': 'ボタンの逆プレイリストの順序を追加',
   // 'title:ko': '버튼 역 재생 목록 순서 추가',
   // 'title:vi': '',
   // 'title:id': 'Tambahkan tombol urutan terbalik daftar putar',
   // 'title:es': 'Agregar orden de lista de reproducción inverso',
   // 'title:pt': 'Adicionar ordem inversa da lista de reprodução',
   // 'title:fr': 'Ajouter un ordre de lecture inversé',
   // 'title:it': "Aggiungi il pulsante dell'ordine inverso della playlist",
   // 'title:tr': 'Ekle düğmesi ters çalma listesi sırası',
   // 'title:de': 'Umgekehrte Playlist-Reihenfolge hinzufügen',
   'title:pl': 'Dodaj przycisk odtwarzania w odwrotnej kolejności',
   // 'title:ua': 'Кнопка додавання списку відтворення у зворотному порядку',
   run_on_pages: 'watch, -mobile',
   // restart_on_location_change: true,
   section: 'playlist',
   // desc: '',
   _runtime: user_settings => {

      // alt - https://greasyfork.org/en/scripts/404986-play-youtube-playlist-in-reverse-order

      let isReversed = Boolean(user_settings.playlist_reverse_auto_enabled);

      const
         button = NOVA.playlist.createButton({
            id: 'nova-playlist-reverse-btn',
            label: 'Reverse playlist order',
            icon: {
               viewBox: '0 0 381.399 381.399',
               paths: ['M233.757,134.901l-63.649-25.147v266.551c0,2.816-2.286,5.094-5.104,5.094h-51.013c-2.82,0-5.099-2.277-5.099-5.094 V109.754l-63.658,25.147c-2.138,0.834-4.564,0.15-5.946-1.669c-1.389-1.839-1.379-4.36,0.028-6.187L135.452,1.991 C136.417,0.736,137.91,0,139.502,0c1.576,0,3.075,0.741,4.041,1.991l96.137,125.061c0.71,0.919,1.061,2.017,1.061,3.109 c0,1.063-0.346,2.158-1.035,3.078C238.333,135.052,235.891,135.735,233.757,134.901z M197.689,378.887h145.456v-33.62H197.689 V378.887z M197.689,314.444h145.456v-33.622H197.689V314.444z M197.689,218.251v33.619h145.456v-33.619H197.689z'],
            },
            onclick() {
               // another order may be used instead of this one
               isReversed = button.getAttribute('aria-pressed') != 'true';
               isReversed ? NOVA.playlist.useOrder(order) : NOVA.playlist.applyOrder();
            },
         }),
         order = {
            priority: 0,
            getToken: () => isReversed && 'reverse',
            playlist: reversePlaylist,
            autoplay: reverseAutoplay,
            turnOff: () => isReversed = false,
            update(is_used) {
               button.setAttribute('aria-pressed', is_used);
               button.title = `Reverse playlist order is ${is_used ? 'ON' : 'OFF'}`;
            },
         };

      order.update(isReversed);
      NOVA.playlist.addOrder(order);
      NOVA.playlist.addButton(button);

      function reversePlaylist(playlist) {
         const
            isVideo = item => Boolean(item.playlistPanelVideoRenderer),
            videos = playlist.contents.filter(isVideo).reverse(),
            current = playlist.contents[playlist.localCurrentIndex];
         return {
            ...playlist,
            // a message ("unavailable videos are hidden") stays at the end
            contents: [...videos, ...playlist.contents.filter(item => !isVideo(item))],
            currentIndex: Math.max(0, playlist.totalVideos - 1 - playlist.currentIndex),
            localCurrentIndex: Math.max(0, videos.indexOf(current)),
         };
      }

      function reverseAutoplay(autoplay) {
         return {
            ...autoplay,
            sets: autoplay.sets.map(set => {
               if (/SHUFFLE/.test(set.mode)) return set; // a random order has no reverse

               // eslint-disable-next-line no-unused-vars -- "autoplayVideo" is left out of the rest
               const { autoplayVideo, nextButtonVideo, previousButtonVideo, ...rest } = set;
               return {
                  ...rest,
                  // at the first video of the playlist there is no previous one: the playback ends
                  ...(previousButtonVideo && { autoplayVideo: previousButtonVideo, nextButtonVideo: previousButtonVideo }),
                  ...(nextButtonVideo && { previousButtonVideo: nextButtonVideo }),
               };
            }),
         };
      }

   },
   options: {
      playlist_reverse_auto_enabled: {
         _tagName: 'input',
         label: 'Default enabled state',
         // 'label:zh': '默认启用',
         // 'label:ja': 'デフォルトで有効になっています',
         // 'label:ko': '기본적으로 활성화됨',
         // 'label:vi': '',
         // 'label:id': '',
         // 'label:es': '',
         // 'label:pt': 'Ativado por padrão',
         // 'label:fr': 'Activé par défaut',
         // 'label:it': '',
         // 'label:tr': '',
         // 'label:de': 'Standardmäßig aktiviert',
         'label:pl': 'Domyślnie włączone',
         // 'label:ua': 'За замовчуванням увімкнено',
         type: 'checkbox',
         // title: '',
      },
   },
});
