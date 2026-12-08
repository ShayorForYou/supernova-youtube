window.nova_plugins.push({
   id: 'player-progress-bar-color',
   title: 'Player progress bar color',
   desc: "Your own color for the player progress bar: one color or a gradient, with a soft glow, also for the volume slider",
   // 'title:zh': '播放器进度条颜色',
   // 'title:ja': 'プレーヤーのプログレスバーの色',
   // 'title:ko': '',
   // 'title:vi': '',
   // 'title:id': '',
   // 'title:es': '',
   // 'title:pt': 'Cor da barra de progresso do jogador',
   // 'title:fr': 'Couleur de la barre de progression du joueur',
   // 'title:it': '',
   // 'title:tr': '',
   // 'title:de': 'Farbe des Spielerfortschrittsbalkens',
   'title:pl': 'Kolor paska postępu gracza',
   // 'title:ua': 'Колір індикатора прогресу програвача',
   run_on_pages: 'watch, embed, -mobile',
   section: 'player-control',
   _runtime: user_settings => {

      // "No gradient" keeps the red of YouTube and only removes its pink end
      const isBrandRed = Boolean(user_settings.player_progress_bar_gradient);
      const colorStart = isBrandRed
         ? 'var(--yt-spec-static-brand-red, #f03)'
         : safeColor(user_settings.player_progress_bar_color, '#0089ff');
      const colorEnd = (!isBrandRed && user_settings.player_progress_bar_two_colors)
         ? safeColor(user_settings.player_progress_bar_color2, '#b44dff')
         : colorStart;

      // background-image, not background: on a video with chapters YouTube sets the size and the position
      // of the image on every chapter, which makes one gradient go through all of them
      let css =
         `.html5-video-player {
            --nova-bar-start: ${colorStart};
            --nova-bar-end: ${colorEnd};
         }
         .html5-video-player .ytp-swatch-background-color {
            background-color: var(--nova-bar-start) !important;
         }
         .html5-video-player .ytp-play-progress {
            background-color: var(--nova-bar-start) !important;
            background-image: linear-gradient(to right, var(--nova-bar-start), var(--nova-bar-end)) !important;
         }
         .html5-video-player .ytp-scrubber-button {
            background: var(--nova-bar-end) !important;
         }`;

      if (user_settings.player_progress_bar_glow) {
         const
            // 1..10 in the settings
            strength = Math.min(10, Math.max(1, Number(user_settings.player_progress_bar_glow_strength) || 5)) / 10,
            px = value => value.toFixed(1) + 'px',
            glow = percent => `color-mix(in srgb, var(--nova-bar-end) ${Math.round(percent)}%, transparent)`,
            // a bright thin edge and a wide soft halo around it
            edge = `0 0 ${px(1 + strength * 2)} ${glow(55 + strength * 45)}`,
            halo = `0 0 ${px(3 + strength * 11)} ${glow(35 + strength * 50)}`;

         // the bar cuts off everything outside of it, the glow too
         css +=
            `.html5-video-player .ytp-progress-list {
               overflow: visible !important;
            }
            .html5-video-player .ytp-play-progress {
               filter: drop-shadow(${edge}) drop-shadow(${halo});
            }
            .html5-video-player .ytp-scrubber-button {
               box-shadow: 0 0 0 ${px(1 + strength * 3)} ${glow(22)}, ${edge}, 0 0 ${px(6 + strength * 14)} ${px(strength * 2)} ${glow(45 + strength * 45)};
            }`;

         if (user_settings.player_progress_bar_volume) {
            css +=
               `.html5-video-player .ytp-volume-slider-handle {
                  box-shadow: ${edge}, ${halo};
               }`;
         }
      }

      if (user_settings.player_progress_bar_volume) {
         // ::before is the filled part of the volume slider
         css +=
            `.html5-video-player .ytp-volume-slider-handle,
            .html5-video-player .ytp-volume-slider-handle::before {
               background: var(--nova-bar-end) !important;
            }`;
      }

      NOVA.css.push(css);

      // the value goes into a style sheet: only a hex color is let through
      function safeColor(value, fallback) {
         return /^#[0-9a-f]{3,8}$/i.test(value) ? value : fallback;
      }

   },
   options: {
      player_progress_bar_color: {
         _tagName: 'input',
         type: 'color',
         // value: '#ff0000', // red
         value: '#0089ff', // blue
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
         'data-dependent': { 'player_progress_bar_gradient': '!true' },
      },
      player_progress_bar_gradient: {
         _tagName: 'input',
         // label: 'Pink progress bar remover',
         label: 'YouTube red without the pink end',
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
         // title: 'Replace gradient red-pink color',
      },
      player_progress_bar_two_colors: {
         _tagName: 'input',
         label: 'Gradient',
         type: 'checkbox',
         title: 'The bar goes from the first color to the second one',
         'data-dependent': { 'player_progress_bar_gradient': '!true' },
      },
      player_progress_bar_color2: {
         _tagName: 'input',
         type: 'color',
         value: '#b44dff',
         label: 'Second color',
         'data-dependent': { 'player_progress_bar_two_colors': true },
      },
      player_progress_bar_glow: {
         _tagName: 'input',
         label: 'Glow',
         type: 'checkbox',
         title: 'A light glow of the same color around the bar',
      },
      player_progress_bar_glow_strength: {
         _tagName: 'input',
         label: 'Glow strength',
         type: 'range',
         min: 1,
         max: 10,
         step: 1,
         value: 5,
         title: 'From a light edge to a strong halo',
         'data-dependent': { 'player_progress_bar_glow': true },
      },
      player_progress_bar_volume: {
         _tagName: 'input',
         label: 'Same color for the volume slider',
         type: 'checkbox',
      },
   }
});
