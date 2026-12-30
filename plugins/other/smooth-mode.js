// for test:
// https://www.youtube.com/watch?v=aqz-KE-bpKQ - scroll down until there are 60+ comments, then scroll up and down

window.nova_plugins.push({
   id: 'smooth-mode',
   title: 'Smooth mode',
   'title:pl': 'Tryb płynny',
   run_on_pages: '*, -embed, -mobile',
   section: 'other',
   desc: 'Smoother scrolling on pages with many comments and videos. Nothing looks different',
   'desc:pl': 'Płynniejsze przewijanie stron z wieloma komentarzami i filmami. Wygląd się nie zmienia',
   _runtime: user_settings => {

      // Every button of YouTube has 2-3 invisible layers for its ripple, with "will-change: opacity".
      // The hint makes the browser keep each of them apart: with 100 comments it is about 600 layers,
      // and sorting them on every frame took more time than anything else while scrolling.
      // Without the hint the ripple works the same.
      //
      // Tried and not used: "content-visibility: auto" for comments and videos out of the screen.
      // It costs more on every frame than it saves, on pages with a grid of videos the scrolling got worse
      NOVA.css.push(
         `yt-touch-feedback-shape > *,
         yt-light-touch-feedback-shape > * {
            will-change: auto !important;
         }`);

      if (user_settings.smooth_mode_effects) {
         NOVA.css.push(
            `#cinematics-container {
               display: none !important;
            }
            /* the header is see-through and blurs the page under it. Without the blur it has to be solid, or the page shows through.
               The color is set here and not by a variable of YouTube: the names of those for the header are scrambled */
            #masthead #background,
            #frosted-glass {
               background: var(--yt-sys-color-baseline--base-background, var(--yt-spec-base-background, Canvas)) !important;
               backdrop-filter: none !important;
            }
            .ytp-button,
            .nova-player-menu {
               backdrop-filter: none !important;
            }
            /* the shine on the buttons */
            yt-light-shape > *,
            yt-light-touch-feedback-shape > * {
               filter: none !important;
            }`);
      }

   },
   options: {
      smooth_mode_effects: {
         _tagName: 'input',
         label: 'Also remove blur and the glow around the player',
         'label:pl': 'Usuń też rozmycie i poświatę wokół odtwarzacza',
         type: 'checkbox',
         title: 'May help if the computer has a weak graphics card',
         'title:pl': 'Może pomóc, jeśli komputer ma słabą kartę graficzną',
      },
   }
});
