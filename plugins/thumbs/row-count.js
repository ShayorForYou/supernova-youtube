// for test
// https://www.youtube.com/@BlenderOfficial/videos
// https://www.youtube.com/@BlenderOfficial/shorts
// https://www.youtube.com/feed/subscriptions

window.nova_plugins.push({
   id: 'thumbs-grid-count',
   title: 'Grid layout',
   desc: 'Choose how many videos fit in one row and how the grid looks on Home, Subscriptions and channel pages',
   run_on_pages: 'home, feed, channel, -mobile',
   section: 'thumbs',
   _runtime: user_settings => {

      // YouTube sets these variables in the style attribute of the grid when the window is resized.
      // A value with "!important" in a style sheet wins over the style attribute,
      // so the grid keeps the chosen count at any window width.

      // a switch that is on by default is saved as "false" when turned off. Not saved yet: on
      const pages = [
         user_settings.thumbs_grid_on_home !== false && 'home',
         user_settings.thumbs_grid_on_subscriptions !== false && 'subscriptions',
         user_settings.thumbs_grid_on_channels !== false && 'channels',
      ].filter(Boolean);

      if (!pages.length) return;

      // before version 1.3.5 the only option added videos to the count of YouTube ("thumbs_grid_count": 1 added none)
      const legacyAdd = +user_settings.thumbs_grid_count;

      const
         perRow = +(user_settings.thumbs_grid_per_row ?? (legacyAdd > 1 ? Math.min(10, 3 + legacyAdd) : 4)) || 0,
         shortsPerRow = +user_settings.thumbs_grid_shorts_per_row || 0,
         grid = pages.map(page => `ytd-browse[page-subtype="${page}"] ytd-rich-grid-renderer`).join(', '),
         items = pages.map(page => `ytd-browse[page-subtype="${page}"] ytd-rich-item-renderer`).join(', '),
         vars = [];

      if (perRow) vars.push(`--ytd-rich-grid-items-per-row: ${perRow} !important;`);
      if (shortsPerRow) vars.push(`--ytd-rich-grid-slim-items-per-row: ${shortsPerRow} !important;`);

      switch (user_settings.thumbs_grid_gap) {
         case 'small':
            vars.push('--ytd-rich-grid-item-margin: 8px !important;', '--ytd-rich-grid-row-margin: 16px !important;');
            break;
         case 'large':
            vars.push('--ytd-rich-grid-item-margin: 24px !important;', '--ytd-rich-grid-row-margin: 48px !important;');
            break;
      }

      if (vars.length) NOVA.css.push(`${grid} { ${vars.join(' ')} }`);

      // YouTube removes the left margin of the first video of a row. It finds that video with its own count of columns,
      // so with another count a video in the middle of a row was moved
      if (perRow) {
         NOVA.css.push(
            `:is(${grid}) > #contents > ytd-rich-item-renderer[is-in-first-column] {
               margin-left: calc(var(--ytd-rich-grid-item-margin, 16px) / 2) !important;
            }`);
      }

      if (user_settings.thumbs_grid_small_titles) {
         NOVA.css.push(
            `:is(${items}) :is(.ytLockupMetadataViewModelTitle, #video-title) {
               font-size: 1.4rem !important;
               line-height: 2rem !important;
            }`);
      }

      if (user_settings.thumbs_grid_hide_avatars) {
         NOVA.css.push(
            `:is(${items}) :is(.ytLockupMetadataViewModelAvatar, #avatar-container, #avatar-link) {
               display: none !important;
            }`);
      }

      // Shelves (the row of Shorts on Home and Subscriptions, rows of videos with a title).
      // A collapsed shelf has only as many items on the page as YouTube counted for one row,
      // so CSS alone cannot show more. YouTube counts them in "refreshGridLayoutNew": the chosen count replaces its own
      if (perRow || shortsPerRow) {
         NOVA.waitSelector('ytd-rich-shelf-renderer')
            .then(patchShelves);
      }

      function patchShelves(shelf) {
         const proto = Object.getPrototypeOf(shelf.polymerController || shelf);
         if (typeof proto?.refreshGridLayoutNew !== 'function' || proto.nova_grid_patched) return;
         proto.nova_grid_patched = true;

         const refreshOriginal = proto.refreshGridLayoutNew;
         proto.refreshGridLayoutNew = function () {
            const result = refreshOriginal.apply(this, arguments);
            try {
               setShelfCount(this);
            } catch (err) {
               console.warn('thumbs-grid-count: the shelf is not changed', err);
            }
            return result;
         };

         // the shelves that are already on the page
         document.body.querySelectorAll('ytd-rich-shelf-renderer')
            .forEach(el => (el.polymerController || el).refreshGridLayoutNew?.());
      }

      function setShelfCount(shelf) {
         const host = shelf.hostElement || shelf;
         if (!pages.includes(host.closest('ytd-browse')?.getAttribute('page-subtype'))) return;

         let count, property = 'elementsPerRow', cssVar = '--ytd-rich-grid-items-per-row';

         if (shelf.isShortsShelf?.()) {
            count = shortsPerRow;
            // without the responsive grid YouTube counts Shorts as "slim" items
            if (!shelf.useResponsiveGrid) {
               property = 'slimItemsPerRow';
               cssVar = '--ytd-rich-grid-slim-items-per-row';
            }
         }
         // posts and games keep the count of YouTube
         else if (!shelf.isPostShelfRenderer?.() && !shelf.isGameCardShelf?.() && !shelf.isMiniGameCardShelf?.()) {
            count = perRow;
         }

         if (count && shelf[property] !== count) {
            shelf[property] = count;
            host.style.setProperty(cssVar, count);
         }
      }
   },
   options: {
      thumbs_grid_per_row: {
         _tagName: 'select',
         label: 'Videos in a row',
         options: [
            { label: 'as YouTube', value: 'auto' },
            { label: '2', value: '2' },
            { label: '3', value: '3' },
            { label: '4', value: '4', selected: true },
            { label: '5', value: '5' },
            { label: '6', value: '6' },
            { label: '7', value: '7' },
            { label: '8', value: '8' },
            { label: '9', value: '9' },
            { label: '10', value: '10' },
         ],
      },
      thumbs_grid_shorts_per_row: {
         _tagName: 'select',
         label: 'Shorts in a row',
         options: [
            { label: 'as YouTube', value: 'auto', selected: true },
            { label: '3', value: '3' },
            { label: '4', value: '4' },
            { label: '5', value: '5' },
            { label: '6', value: '6' },
            { label: '7', value: '7' },
            { label: '8', value: '8' },
            { label: '9', value: '9' },
            { label: '10', value: '10' },
            { label: '12', value: '12' },
         ],
      },
      thumbs_grid_gap: {
         _tagName: 'select',
         label: 'Space between videos',
         options: [
            { label: 'normal', value: 'normal', selected: true },
            { label: 'small', value: 'small' },
            { label: 'large', value: 'large' },
         ],
      },
      thumbs_grid_small_titles: {
         _tagName: 'input',
         label: 'Smaller titles',
         type: 'checkbox',
         title: 'Helps long titles fit when there are many videos in a row',
      },
      thumbs_grid_hide_avatars: {
         _tagName: 'input',
         label: 'Hide channel pictures',
         type: 'checkbox',
      },
      thumbs_grid_on_home: {
         _tagName: 'input',
         label: 'Use on Home',
         type: 'checkbox',
         checked: true,
      },
      thumbs_grid_on_subscriptions: {
         _tagName: 'input',
         label: 'Use on Subscriptions',
         type: 'checkbox',
         checked: true,
      },
      thumbs_grid_on_channels: {
         _tagName: 'input',
         label: 'Use on channels',
         type: 'checkbox',
         checked: true,
      },
   }
});
