// The button in the top bar of YouTube that opens the settings.
// One for the extension (js/bridge.js) and the userscript (Userscript/user.js).
// Only the DOM is used: no library of the plugins (it may be not loaded) and no HTML in strings (the page forbids it).

/**
 * @param {string} href - address of the settings page (userscript)
 * @param {function} onClick - or what opens it (extension)
 * @return {{setUpdate: function}} marks the button when there is a new version
 */
// eslint-disable-next-line no-unused-vars -- used by other scripts
function insertSettingsButton({ href, onClick } = {}) {
   const
      BTN_ID = 'nova_settings_button',
      // buttons at the right side of the bar. On the mobile site: before the search button
      MENU_SELECTOR = '#masthead #end, ytm-mobile-topbar-renderer .mobile-topbar-header-content',
      BAR_SELECTOR = '#masthead, ytm-mobile-topbar-renderer',
      TITLE = 'Supernova settings',
      SVG = 'http://www.w3.org/2000/svg',
      btn = document.createElement(href ? 'a' : 'button'),
      svg = document.createElementNS(SVG, 'svg'),
      path = document.createElementNS(SVG, 'path'),
      style = document.createElement('style');

   btn.id = BTN_ID;
   // the name is also the text of the tooltip (see the styles). Not "title": the browser shows it late and in its own look
   btn.setAttribute('aria-label', TITLE);
   if (href) {
      btn.href = href;
      btn.target = '_blank';
   }
   else {
      btn.type = 'button';
      btn.addEventListener('click', onClick);
   }

   // a spark: a big star and a small one
   svg.setAttribute('viewBox', '0 0 24 24');
   svg.setAttribute('width', 24);
   svg.setAttribute('height', 24);
   svg.setAttribute('aria-hidden', 'true');
   path.setAttribute('fill', 'currentColor');
   path.setAttribute('d', 'M10.5 5.5c.5 4.1 3.4 7 7.500 7.500-4.100.5-7 3.400-7.500 7.500-.5-4.100-3.400-7-7.500-7.500 4.100-.5 7-3.400 7.500-7.500z'
      + 'M18.500 2.500c.2 1.700 1.100 2.600 2.800 2.800-1.700.2-2.600 1.100-2.800 2.800-.2-1.700-1.100-2.600-2.800-2.800 1.700-.2 2.600-1.100 2.800-2.800z');
   svg.append(path);
   btn.append(svg);

   // It looks as the buttons of YouTube around it: a plain icon in a round area that shows on hover.
   // What tells it apart is the shape, and the accent color on hover.
   // The colors are set here: the variables of YouTube are not defined for a foreign element in every layout
   style.textContent =
      `#${BTN_ID} {
         position: relative;
         display: flex;
         align-items: center;
         justify-content: center;
         flex: none;
         box-sizing: border-box;
         width: 40px;
         height: 40px;
         margin: 0 4px;
         padding: 0;
         background: none;
         border: 0;
         border-radius: 50%;
         color: #0f0f0f;
         text-decoration: none;
         cursor: pointer;
         transition: background-color .15s, color .15s;
      }

      #${BTN_ID} svg {
         transition: transform .3s cubic-bezier(.3, 1.4, .5, 1);
      }

      html[dark] #${BTN_ID} {
         color: #f1f1f1;
      }

      #${BTN_ID}:hover,
      #${BTN_ID}:focus-visible {
         background-color: rgb(0 0 0 / .06);
         color: #065fd4;
         outline: 0;
      }

      html[dark] #${BTN_ID}:hover,
      html[dark] #${BTN_ID}:focus-visible {
         background-color: rgb(255 255 255 / .1);
         color: #3ea6ff;
      }

      #${BTN_ID}:hover svg {
         transform: rotate(90deg) scale(1.08);
      }

      #${BTN_ID}:active svg {
         transform: rotate(90deg) scale(.92);
      }

      /* a new version: a dot under the small star, with a ring in the color of the bar */
      #${BTN_ID}[data-update]::before {
         content: '';
         position: absolute;
         right: 7px;
         bottom: 8px;
         width: 8px;
         height: 8px;
         background-color: #065fd4;
         border-radius: 50%;
         box-shadow: 0 0 0 2px #fff;
         animation: nova-update-dot .45s cubic-bezier(.3, 1.45, .5, 1) backwards;
      }

      html[dark] #${BTN_ID}[data-update]::before {
         background-color: #3ea6ff;
         box-shadow: 0 0 0 2px #0f0f0f;
      }

      @keyframes nova-update-dot {
         from { transform: scale(0); }
      }

      /* tooltip, as the buttons of YouTube have */
      #${BTN_ID}::after {
         content: attr(aria-label);
         position: absolute;
         top: calc(100% + 8px);
         left: 50%;
         z-index: 2300;
         translate: -50% 0;
         padding: 8px;
         background-color: rgb(97 97 97 / .92);
         border-radius: 4px;
         color: #fff;
         font: 400 12px/1.2 Roboto, Arial, sans-serif;
         white-space: nowrap;
         opacity: 0;
         visibility: hidden;
         pointer-events: none;
         transition: opacity .15s, visibility 0s .15s;
      }

      #${BTN_ID}:hover::after,
      #${BTN_ID}:focus-visible::after {
         opacity: 1;
         visibility: visible;
         transition-delay: .3s;
      }

      /* mobile: the color of the bar, which may be tinted by the video. No pointer - no hover, it would stay after a tap */
      ytm-mobile-topbar-renderer #${BTN_ID},
      html[dark] ytm-mobile-topbar-renderer #${BTN_ID} {
         width: 44px;
         height: 44px;
         margin: 0;
         color: inherit;
      }
      @media (hover: none) {
         #${BTN_ID}::after { content: none; }
         #${BTN_ID}:hover svg { transform: none; }
      }

      @media (prefers-reduced-motion: reduce) {
         #${BTN_ID} svg {
            transition: none;
         }
         #${BTN_ID}::before {
            animation: none !important;
         }
      }`;

   let pageObserver, barObserver, giveUp;

   // YouTube redraws the top bar (for a signed-in user: after the account buttons are loaded) and removes foreign elements.
   // The button is put back each time it is gone
   function place() {
      if (btn.isConnected) return;

      const menus = [...document.querySelectorAll(MENU_SELECTOR)];
      // there may be a hidden copy of the bar
      const menu = menus.find(el => el.getClientRects().length) || menus[0];
      if (!menu) return waitForBar();

      if (!style.isConnected) document.head.append(style);
      const search = menu.querySelector(':scope > .topbar-button-search-button'); // mobile: the title is the first there
      if (search) search.before(btn);
      else menu.prepend(btn);

      stopWaiting();
      // from now only the bar is watched, not the whole page
      barObserver?.disconnect();
      barObserver = new MutationObserver(place);
      barObserver.observe(menu.closest(BAR_SELECTOR) || menu, { childList: true, subtree: true });
   }

   // the bar is not on the page yet
   function waitForBar() {
      if (pageObserver) return;
      pageObserver = new MutationObserver(place);
      pageObserver.observe(document.body, { childList: true, subtree: true });
      // a page without the bar. The next page is checked again
      giveUp = setTimeout(stopWaiting, 30_000);
   }

   function stopWaiting() {
      pageObserver?.disconnect();
      pageObserver = null;
      clearTimeout(giveUp);
   }

   // the script starts before the page body exists
   const start = () => {
      place();
      document.addEventListener('yt-navigate-finish', place);
      window.addEventListener('state-navigateend', place); // mobile
   };
   if (document.body) start();
   else document.addEventListener('DOMContentLoaded', start, { once: true });

   return {
      /** @param {string|null} version */
      setUpdate(version) {
         btn.toggleAttribute('data-update', !!version);
         btn.setAttribute('aria-label', version ? `${TITLE}: version ${version} is available` : TITLE);
      },
   };
}
