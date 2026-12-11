// for test
// https://www.youtube.com/
// https://www.youtube.com/watch?v=aqz-KE-bpKQ - the sidebar

window.nova_plugins.push({
   id: 'thumbs-not-interested',
   title: 'Add "Not Interested" button on thumbnails',
   // 'title:zh': '',
   // 'title:ja': '',
   // 'title:ko': '',
   // 'title:vi': '',
   // 'title:id': '',
   // 'title:es': '',
   // 'title:pt': '',
   // 'title:fr': '',
   // 'title:it': '',
   // 'title:tr': '',
   // 'title:de': '',
   // 'title:pl': '',
   // 'title:ua': '',
   run_on_pages: 'home, results, feed, channel, watch, -mobile',
   section: 'thumbs',
   desc: 'Hover a thumbnail and dismiss the video in one click. You must be logged in',
   // 'desc:zh': '',
   // 'desc:ja': '',
   // 'desc:ko': '',
   // 'desc:vi': '',
   // 'desc:id': '',
   // 'desc:es': '',
   // 'desc:pt': '',
   // 'desc:fr': '',
   // 'desc:it': '',
   // 'desc:tr': '',
   // 'desc:de': '',
   // 'desc:pl': '',
   // 'desc:ua': '',
   _runtime: user_settings => {

      // alt - https://greasyfork.org/en/scripts/396936-yt-not-interested-in-one-click

      // Performance: nothing is done for the thumbnails that are not hovered.
      // There is one panel of 2 buttons on the page. One passive listener moves it into the thumbnail under the pointer,
      // no observers, timers or scroll handlers. The site menu is opened (out of sight) only on a click.
      // No animations; the panel is not rendered at all (display: none) while the thumbnail is not hovered.
      // The icons and the hints are CSS: a button is one element.

      const
         PAGES = new Set(['home', 'results', 'feed', 'channel', 'watch']),
         CLASS_NAME = 'nova-not-interested',
         ACTIVE_CLASS_NAME = 'nova-not-interested-active', // shown while it works or reports
         BUSY_CLASS_NAME = 'nova-not-interested-busy',
         // where the panel goes: a thumbnail (old and 2025 markup), a short
         THUMB_SELECTOR = 'yt-thumbnail-view-model, ytd-thumbnail, .shortsLockupViewModelHostThumbnailContainer',
         // the video the thumbnail belongs to. The nearest one is the one with the menu
         ENTRY_SELECTOR = 'yt-lockup-view-model, ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2,'
            + 'ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer',
         // the "⋮" button of the video
         MENU_BTN_SELECTOR = [
            '.ytLockupMetadataViewModelMenuButton button',
            '.yt-lockup-metadata-view-model__menu-button button',
            '.yt-lockup-metadata-view-model-wiz__menu-button button',
            '.shortsLockupViewModelHostOutsideMetadataMenu button',
            '#menu button',
         ].join(','),
         DROPDOWN_SELECTOR = 'ytd-popup-container tp-yt-iron-dropdown:not([aria-hidden="true"])',
         MENU_ITEM_SELECTOR = 'yt-list-item-view-model, ytd-menu-service-item-renderer',
         // the menu data of a video: 2025 markup and shorts
         SHEET_PATH = ['innertubeCommand', 'showSheetCommand', 'panelLoadingStrategy', 'inlineContent', 'sheetViewModel', 'content', 'listViewModel', 'listItems'],
         LOCKUP_MENU_PATH = ['metadata', 'lockupMetadataViewModel', 'menuButton', 'buttonViewModel', 'onTap', ...SHEET_PATH],
         SHORTS_MENU_PATH = ['menuOnTap', ...SHEET_PATH],
         // the menu items are found by their icon (any language). The English label is the last fallback
         ICON_KIND = { NOT_INTERESTED: 'video', HIDE: 'video', REMOVE: 'channel' },
         ACTIONS = {
            video: {
               label: 'Not interested',
               text: /not interested/i,
               // an eye with a slash: hide it from me
               svg: '<path d="M2.75 12S6 5.75 12 5.75 21.25 12 21.25 12 18 18.25 12 18.25 2.75 12 2.75 12z"/><circle cx="12" cy="12" r="2.75"/><path d="M4.5 4.5l15 15"/>',
            },
            channel: {
               label: "Don't recommend channel",
               text: /don.t recommend/i,
               // a person with a minus
               svg: '<circle cx="9.5" cy="8" r="3.5"/><path d="M3 19.25c.75-3.25 3.3-5.25 6.5-5.25s5.75 2 6.5 5.25M16.5 9.75h5"/>',
            },
         },
         LABEL_FAIL = 'Not available for this video',
         // on by default
         kinds = user_settings.thumbs_not_interested_channel !== false ? ['video', 'channel'] : ['video'];

      let host, entry, busy, skipped, lastTarget;

      const
         panel = renderPanel(),
         buttons = [...panel.children];

      const icon = svg => {
         const url = `url("data:image/svg+xml,${encodeURIComponent(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${svg}</svg>`)}")`;
         return `-webkit-mask: ${url} no-repeat center / contain; mask: ${url} no-repeat center / contain;`;
      };

      NOVA.css.push(
         `.${CLASS_NAME} {
            position: absolute;
            top: 8px;
            left: 8px;
            z-index: 1000;
            display: none;
            gap: 6px;
         }
         /* the panel of the [thumbs-watch-later] plugin is there */
         .${CLASS_NAME}.${CLASS_NAME}-below { top: 48px; }
         :hover > .${CLASS_NAME},
         .${CLASS_NAME}:focus-within,
         .${CLASS_NAME}.${ACTIVE_CLASS_NAME} {
            display: flex;
         }
         .${CLASS_NAME} button {
            position: relative;
            box-sizing: border-box;
            width: 30px;
            height: 30px;
            margin: 0;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background-color: rgba(10, 10, 10, .62);
            box-shadow: inset 0 0 0 1px rgba(255, 255, 255, .16);
            color: #fff;
            cursor: pointer;
         }
         .${CLASS_NAME} button[hidden] { display: none; }
         /* the icon */
         .${CLASS_NAME} button::before {
            content: '';
            position: absolute;
            inset: 7px;
            background-color: currentColor;
         }
         ${kinds.map(kind => `.${CLASS_NAME} button[data-kind="${kind}"]::before { ${icon(ACTIONS[kind].svg)} }`).join('\n')}
         .${CLASS_NAME} button:hover { background-color: #fff; color: #0f0f0f; }
         .${CLASS_NAME} button:focus-visible { outline: 2px solid #3ea6ff; outline-offset: 2px; }
         .${CLASS_NAME} button[data-state="busy"] { opacity: .55; cursor: progress; }
         .${CLASS_NAME} button[data-state="fail"] { background-color: rgba(204, 0, 0, .9); color: #fff; cursor: default; }
         /* the hint */
         .${CLASS_NAME} button:is(:hover, :focus-visible, [data-state="fail"])::after {
            content: attr(aria-label);
            position: absolute;
            top: calc(100% + 6px);
            left: 0;
            padding: 5px 8px;
            background-color: rgba(28, 28, 28, .92);
            border-radius: 6px;
            color: #fff;
            font: 500 12px/1.3 "YouTube Sans", Roboto, Arial, sans-serif;
            white-space: nowrap;
            pointer-events: none;
         }
         .${CLASS_NAME} button[data-state="busy"]::after { display: none; }
         /* the menu of the site opens out of sight */
         html.${BUSY_CLASS_NAME} ytd-popup-container { opacity: 0 !important; }`);

      document.addEventListener('pointerover', onHover, { capture: true, passive: true });

      function onHover({ target }) {
         if (busy || target === lastTarget) return;
         lastTarget = target;
         if (!target.closest || panel.contains(target) || !PAGES.has(NOVA.currentPage)) return;

         let newHost, newEntry;
         // the video preview that plays on hover is over the thumbnail
         const preview = target.closest('ytd-video-preview');
         if (preview) {
            if (!entry?.isConnected) return;
            newHost = preview.querySelector('#media-container') || preview;
            newEntry = entry;
         }
         else if ((newHost = target.closest(THUMB_SELECTOR))) {
            newEntry = newHost.closest(ENTRY_SELECTOR);
         }
         if (!newHost || (newHost === host && newEntry === entry && (skipped || panel.parentElement === host))) return;

         host = newHost;
         entry = newEntry;

         // only the actions that the menu of this video has. Unknown: all
         const menu = entry && readMenu(entry);
         let shown = 0;
         buttons.forEach(btn => {
            const
               kind = btn.dataset.kind,
               hide = !entry || Boolean(menu && !menu[kind]);

            if (btn.hidden !== hide) btn.hidden = hide;
            if (hide) return;
            shown++;
            // the label of the site, in its language
            if (!btn.dataset.state) setLabel(btn, menu?.[kind]?.text || ACTIONS[kind].label);
         });
         skipped = !shown;
         if (skipped) return panel.remove();

         if (user_settings['thumbs-watch-later']) {
            panel.classList.toggle(`${CLASS_NAME}-below`, Boolean((host.closest('a') || host).querySelector('#nova-thumb-overlay')));
         }
         if (panel.parentElement !== host) host.append(panel);
      }

      async function dismiss(btn) {
         const
            kind = btn.dataset.kind,
            target = entry,
            menuBtn = target?.isConnected && target.querySelector(MENU_BTN_SELECTOR),
            // the menu items have no data of their own (2025 markup): the item is found by the label
            // that the data of the video gives it (in the language of the site), or by its place
            menu = target && readMenu(target),
            known = menu?.[kind];

         if (!menuBtn) return showFail(btn);

         busy = true;
         setState(btn, 'busy');
         document.documentElement.classList.add(BUSY_CLASS_NAME);

         let item;
         try {
            menuBtn.click();
            const items = await waitMenuItems();
            item = items.find(el => ICON_KIND[getItemIcon(el)] == kind) // old markup
               || (known?.text && items.find(el => el.textContent.trim() == known.text))
               || (known && menu.length == items.length && items[known.index])
               || items.find(el => ACTIONS[kind].text.test(el.textContent));
            (item?.querySelector('[role="menuitem"]') || item)?.click();
         }
         catch (err) {
            console.debug('[thumbs-not-interested]', err.message);
         }

         // the site closes the menu after a click on an item. Not when the item was not found
         await new Promise(requestAnimationFrame);
         const dropdown = document.querySelector(DROPDOWN_SELECTOR);
         if (dropdown) {
            typeof dropdown.close == 'function' ? dropdown.close() : document.body.click();
         }
         // after the closing of the menu
         setTimeout(() => document.documentElement.classList.remove(BUSY_CLASS_NAME), 250);

         busy = false;
         setState(btn);
         if (!item) showFail(btn);
      }

      function showFail(btn) {
         const label = btn.getAttribute('aria-label');
         clearTimeout(btn.failTimer);
         setState(btn, 'fail');
         setLabel(btn, LABEL_FAIL);
         btn.failTimer = setTimeout(() => {
            setState(btn);
            setLabel(btn, label);
         }, 2000);
      }

      function setState(btn, state) {
         if (state) btn.dataset.state = state;
         else delete btn.dataset.state;
         panel.classList.toggle(ACTIVE_CLASS_NAME, buttons.some(b => b.dataset.state));
      }

      function setLabel(btn, text) {
         if (btn.getAttribute('aria-label') != text) btn.setAttribute('aria-label', text);
      }

      // resolves with the items of the menu that just opened
      function waitMenuItems(timeout = 2000) {
         return new Promise((resolve, reject) => {
            const
               observer = new MutationObserver(check),
               timer = setTimeout(() => { stop(); reject(new Error('the menu did not open')); }, timeout),
               stop = () => { observer.disconnect(); clearTimeout(timer); };

            if (check()) return;
            observer.observe(document.querySelector('ytd-popup-container') || document.body, {
               childList: true,
               subtree: true,
               attributes: true,
               attributeFilter: ['aria-hidden'],
            });

            function check() {
               if (!document.querySelector(DROPDOWN_SELECTOR)?.querySelector(MENU_ITEM_SELECTOR)) return;
               stop();
               // the dropdown is reused: one frame for the items of this video
               requestAnimationFrame(() => resolve([...document.querySelector(DROPDOWN_SELECTOR)?.querySelectorAll(MENU_ITEM_SELECTOR) || []]));
               return true;
            }
         });
      }

      // the menu of a video, from its data: { length, video?: { index, text }, channel?: { index, text } }.
      // Null if it cannot be read (the buttons are shown)
      function readMenu(el) {
         try {
            const rich = el.localName != 'ytd-rich-item-renderer' && el.parentElement?.closest('ytd-rich-item-renderer');
            for (const node of [el, rich]) {
               const data = node && getData(node);
               if (!data) continue;

               const
                  vm = data.content?.lockupViewModel || data.content?.shortsLockupViewModel || data,
                  items = data.menu?.menuRenderer?.items || getPath(vm, LOCKUP_MENU_PATH) || getPath(vm, SHORTS_MENU_PATH);

               if (!Array.isArray(items)) continue;

               const menu = { length: items.length };
               for (let index = 0; index < items.length; index++) {
                  const
                     d = items[index].menuServiceItemRenderer || items[index].listItemViewModel,
                     kind = ICON_KIND[getIcon(d)];
                  if (kind && !menu[kind]) {
                     menu[kind] = { index, text: (d.title?.content || d.text?.simpleText || d.text?.runs?.map(r => r.text).join('') || '').trim() };
                  }
               }
               return menu;
            }
         } catch { }
         return null;
      }

      function getItemIcon(el) {
         try {
            const data = getData(el);
            return getIcon(data) || getIcon(data?.data) || getIcon(data?.props?.data);
         } catch { }
      }

      function getIcon(data) {
         return data?.icon?.iconType || data?.leadingImage?.sources?.[0]?.clientResource?.imageName;
      }

      // the data of a site element (the plugins run in the page)
      function getData(el) {
         const
            inst = el.polymerController || el.inst || el.__instance || el,
            // 2025 markup: "data" of the element is a symbol, the data is in "rawProps"
            raw = inst.rawProps?.data,
            data = typeof raw == 'function' ? raw() : (inst.__data?.data || raw || inst.data);
         return data && typeof data == 'object' ? data : undefined;
      }

      function getPath(obj, path) {
         for (const key of path) {
            if (!obj) return;
            obj = obj[key];
         }
         return obj;
      }

      function renderPanel() {
         const div = document.createElement('div');
         div.className = CLASS_NAME;

         kinds.forEach(kind => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.kind = kind;
            btn.setAttribute('aria-label', ACTIONS[kind].label);
            div.append(btn);
         });

         // the panel is in the link of the video: a click must not open it or start the preview
         div.addEventListener('click', evt => {
            evt.preventDefault();
            evt.stopPropagation();
            const btn = evt.target.closest('button');
            if (btn && !busy && btn.dataset.state != 'fail') dismiss(btn);
         });
         ['pointerdown', 'mousedown', 'touchstart'].forEach(type => div.addEventListener(type, evt => evt.stopPropagation(), { passive: true }));
         div.addEventListener('dragstart', evt => evt.preventDefault());

         return div;
      }

   },
   options: {
      thumbs_not_interested_channel: {
         _tagName: 'input',
         label: 'Also add "Don\'t recommend channel"',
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
         checked: true,
      },
   },
});
