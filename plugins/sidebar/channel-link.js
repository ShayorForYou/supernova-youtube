window.nova_plugins.push({
   id: 'sidebar-thumbs-channel-link-patch',
   title: 'Fix channel links in sidebar',
   desc: "Makes the channel name on sidebar videos open the channel instead of the video",
   // 'title:zh': '修复侧边栏中的频道链接',
   // 'title:ja': 'サイドバーのチャネルリンクを修正',
   // 'title:ko': '사이드바에서 채널 링크 수정',
   // 'title:vi': '',
   // 'title:id': 'Perbaiki tautan saluran di bilah sisi',
   // 'title:es': 'Arreglar enlaces de canales en la barra lateral',
   // 'title:pt': 'Corrigir links de canais na barra lateral',
   // 'title:fr': 'Correction des liens de chaîne dans la barre latérale',
   // 'title:it': 'Correggi i collegamenti ai canali nella barra laterale',
   // 'title:tr': 'Kenar çubuğunda kanal bağlantılarını düzeltin',
   // 'title:de': 'Korrigieren Sie die Kanallinks in der Seitenleiste',
   'title:pl': 'Napraw linki do kanałów na pasku bocznym',
   // 'title:ua': 'Виправити посилання на канали на бічній панелі',
   run_on_pages: 'watch, -mobile',
   section: 'sidebar',
   // desc: '',
   _runtime: user_settings => {
      let data;


      // alt1 - https://greasyfork.org/en/scripts/376510-youtube-fix-channel-links-in-sidebar-recommendations/discussions/124290
      // alt2 - https://greasyfork.org/en/scripts/452335-enter-the-commenter-s-channel-by-youtube-chat

      document.addEventListener('click', evt => patchLink(evt), { capture: true });
      // mouse middle click
      document.addEventListener('auxclick', evt => evt.button === 1 && patchLink(evt), { capture: true });

      function patchLink(evt) {
         if (evt.isTrusted
            && NOVA.currentPage == 'watch'
            && evt.target.closest('#channel-name')
         ) {
            // evt.preventDefault();
            // evt.stopPropagation();
            // evt.stopImmediatePropagation();

            const link = evt.target.closest('a');
            const targetElement = evt.target.closest('ytd-compact-video-renderer, ytd-video-meta-block');

            if (link && targetElement && (data = targetElement.data)) {
               const res = NOVA.searchInObjectBy.key({
                  obj: data,
                  key: 'navigationEndpoint',
                  match_fn: val => val?.commandMetadata?.webCommandMetadata?.webPageType === 'WEB_PAGE_TYPE_CHANNEL'
               });
               if (res) {
                  const
                     urlOrigData = link.data,
                     urlOrig = link.href, // '/watch?v=' + link.data.watchEndpoint.videoId
                     endpoint = (user_settings['channel-default-tab'] && user_settings.channel_default_tab) || 'videos';

                  // patch
                  link.data = res;
                  link.href = link.data.commandMetadata.webCommandMetadata.url
                     += (link.data.commandMetadata.webCommandMetadata.url.endsWith('/') ? endpoint : `/${endpoint}`);

                  // restore native code
                  evt.target.addEventListener('mouseout', ({ target }) => {
                     link.data = urlOrigData;
                     link.href = urlOrig;
                     // console.debug('restore link:', link.data);
                  }, { capture: true, once: true });

                  // const url = res.commandMetadata.webCommandMetadata.url + '/videos';

                  // // patch
                  // link.href = url;
                  // link.data.commandMetadata.webCommandMetadata.url = url;
                  // link.data.commandMetadata.webCommandMetadata.webPageType = 'WEB_PAGE_TYPE_CHANNEL';
                  // link.data.browseEndpoint = res.browseEndpoint;
                  // link.data.browseEndpoint.params = encodeURIComponent(btoa(String.fromCharCode(0x12, 0x06) + 'videos'));
               }
            }
         }
      }

   },
});
