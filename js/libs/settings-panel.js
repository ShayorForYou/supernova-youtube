// The settings page in a panel over the mobile site: the video stays open under it. Used by js/bridge.js.
// On a computer the popup of the toolbar button does the same, there the button opens a tab.

/**
 * @param {string} src - address of the settings page. It tells by "postMessage" what the panel must know:
 *   { novaPanel: 'dirty' | 'clean' } - there are unsaved changes or not
 *   { novaPanel: 'close' }
 *   { novaPanel: 'focus' } - take the focus back
 *   { novaPanel: 'reload' } - close the panel and reload the pages
 * @param {function} onReload
 * Call it before the scripts of the site start (see "popstate").
 * @return {{open: function}}
 */
// eslint-disable-next-line no-unused-vars -- used by js/bridge.js
function createSettingsPanel({ src, onReload }) {
   const
      ID = 'nova-settings-panel',
      TITLE = 'Supernova settings',
      // a "closed" root: the styles of the site do not reach the panel, its scripts do not reach the frame
      host = document.createElement('div'),
      root = host.attachShadow({ mode: 'closed' }),
      style = document.createElement('style'),
      // a modal dialog is over everything on the page, keeps the focus inside and closes by Esc
      dialog = document.createElement('dialog'),
      title = document.createElement('b'),
      closeBtn = document.createElement('button');

   let frame, dirty, hasHistoryEntry, afterClose;

   host.id = ID;
   dialog.setAttribute('aria-label', TITLE);
   title.textContent = TITLE;
   closeBtn.type = 'button';
   closeBtn.textContent = '✕';
   closeBtn.setAttribute('aria-label', 'Close');

   // the colors of css/options.css
   style.textContent =
      `:host {
         --bg: #fbfbfa;
         --line: #e6e7e9;
         --text: #15171a;
         --muted: #6c727b;
         /* the page in the frame takes its theme from here */
         color-scheme: light dark;
      }
      @media (prefers-color-scheme: dark) {
         :host {
            --bg: #0e0f11;
            --line: #212428;
            --text: #eceef1;
            --muted: #9aa1ab;
         }
      }
      dialog {
         position: fixed;
         inset: auto 0 0;
         box-sizing: border-box;
         width: 100%;
         max-width: 640px;
         height: 88vh;
         height: 88dvh;
         max-height: none;
         margin: 0 auto;
         padding: 0;
         overflow: hidden;
         border: 0;
         border-radius: 16px 16px 0 0;
         background: var(--bg);
         color: var(--text);
         box-shadow: 0 -8px 32px rgb(0 0 0 / .4);
      }
      dialog[open] {
         display: flex;
         flex-direction: column;
         animation: up .25s cubic-bezier(.2, .8, .2, 1);
      }
      dialog::backdrop {
         background: rgb(0 0 0 / .55);
         touch-action: none;
      }
      header {
         display: flex;
         flex: none;
         align-items: center;
         justify-content: space-between;
         height: 48px;
         padding-left: 16px;
         border-bottom: 1px solid var(--line);
         font: 16px/1 Roboto, system-ui, sans-serif;
         touch-action: none;
      }
      b { font-weight: 600; }
      button {
         width: 52px;
         height: 48px;
         padding: 0;
         border: 0;
         background: none;
         color: var(--muted);
         font: 18px/1 system-ui, sans-serif;
         cursor: pointer;
      }
      button:focus-visible { outline: 2px solid #3d9dff; outline-offset: -4px; }
      iframe {
         flex: 1;
         width: 100%;
         min-height: 0;
         border: 0;
         background: var(--bg);
      }
      @keyframes up {
         from { transform: translateY(100%); }
      }
      @media (prefers-reduced-motion: reduce) {
         dialog[open] { animation: none; }
      }`;

   const header = document.createElement('header');
   header.append(title, closeBtn);
   dialog.append(header);
   root.append(style, dialog);

   closeBtn.addEventListener('click', () => close());
   // a tap beside the panel
   dialog.addEventListener('click', ({ target }) => target === dialog && close());
   // Esc, or "Back" in the browsers that close a dialog by it
   dialog.addEventListener('cancel', evt => {
      evt.preventDefault();
      close();
   });

   function open() {
      if (dialog.open) return;
      if (!host.isConnected) document.documentElement.append(host);
      if (!frame) {
         dirty = false;
         frame = document.createElement('iframe');
         frame.title = TITLE;
         frame.src = src;
         dialog.append(frame);
      }
      dialog.showModal();

      // "Back" of the phone closes the panel and not the video: one more step in the history, with the same address
      history.pushState(history.state, '', location.href);
      hasHistoryEntry = true;
      window.addEventListener('message', onMessage);
      // another page is opened under the panel (the next video of a playlist)
      window.addEventListener('state-navigatestart', onNavigate);
   }

   // by the user: the extra step is taken back
   function close(callback) {
      if (!dialog.open) return;
      hide();
      afterClose = callback;
      if (hasHistoryEntry) history.back(); // => onBack
      else finish();
   }

   // Added at once, not when the panel opens: the listeners of "window" are called in the order they were added,
   // and it must be before the one of the site, which would load the page again
   window.addEventListener('popstate', onBack);

   // The keyboard is closed and the field still has the focus: "Back" must work (see 'focus' in js/optionsBilder.js)
   let viewHeight;
   window.visualViewport?.addEventListener('resize', () => {
      const { height } = window.visualViewport;
      if (dialog.open && root.activeElement === frame && height > viewHeight + 100) closeBtn.focus();
      viewHeight = height;
   });

   function onBack(evt) {
      if (!hasHistoryEntry) return;
      evt.stopImmediatePropagation();
      hasHistoryEntry = false;
      hide();
      finish();
   }

   function onNavigate() {
      hasHistoryEntry = false; // it is not the last one anymore
      hide();
      finish();
   }

   function hide() {
      if (dialog.open) dialog.close();
      // unsaved changes wait for the next opening
      if (dirty) return;
      frame?.remove();
      frame = null;
   }

   function finish() {
      window.removeEventListener('message', onMessage);
      window.removeEventListener('state-navigatestart', onNavigate);
      const callback = afterClose;
      afterClose = null;
      callback?.();
   }

   function onMessage({ source, data }) {
      if (!frame || source !== frame.contentWindow) return;
      switch (data?.novaPanel) {
         case 'dirty': dirty = true; break;
         case 'clean': dirty = false; break;
         case 'close': close(); break;
         case 'focus': closeBtn.focus(); break;
         case 'reload': close(onReload); break;
      }
   }

   return { open };
}
