console.debug('init optionsBilder.js');

// alt1 - https://github.com/colejd/guify
// alt2 - https://github.com/timtnleeProject/skeletons
// alt3 - https://github.com/efemkay/obsidian-modular-css-layout

window.nova_plugins ||= []; // the extension creates it before (see js/optionsBilder-extension.js)

// "What's new" of the settings page. Before a release with changes: another id and other lists. Empty lists show nothing
const NEWS = {
   id: 'smooth-mode',
   added: {
      'smooth-mode': 'Smoother scrolling on pages with many comments',
   },
   changed: {
      'auto-buffer': 'Loads minutes ahead or to the end, also while paused. The video does not jump',
      'subtitle': 'New look, easier to drag, text size buttons, search in the whole text',
      'player-float-progress-bar': 'Shows all SponsorBlock segments. Only one progress bar is visible during a seek',
      'player-pin-scroll': 'The progress bar can be dragged, and the size follows the video and the window',
      'player-quick-buttons': 'The buttons show what they do when you point at them',
   },
};

const Opt = {
   // DEBUG: true,

   // https://gist.github.com/wpsmith/7604842
   lang_code: window.navigator.language.slice(0, 2),
   // lang_code = 'zh',
   // lang_code = 'ja',
   // lang_code = 'ko',
   // lang_code = 'id',
   // lang_code = 'es',
   // lang_code = 'pt',
   // lang_code = 'fr',
   // lang_code = 'it',
   // lang_code = 'tr',
   // lang_code = 'de',
   // lang_code = 'pl',
   // lang_code = 'ua',

   // the mobile site runs a part of the plugins. The others have "-mobile" in "run_on_pages"
   // in the panel over the mobile site (js/libs/settings-panel.js)
   inPanel: window.parent !== window,

   isPhone: /Android|iPhone|iPad/.test(navigator.userAgent),

   UI: {
      pluginsContainer: '#plugins',

      // outerHTML: node => node.outerHTML || new XMLSerializer().serializeToString(node),
   },

   pluginChecker(plugin) {
      const isValid = plugin?.id // required
         && plugin.title
         && plugin.run_on_pages?.split(',').length
         // "_runtime" is not checked: the page gets the description of plugins without their code
         // optional
         && (!plugin.section || plugin.section?.split(' ').length === 1)
         && (!plugin.restart_on_location_change || 'boolean' === typeof plugin.restart_on_location_change)
         && (!plugin.opt_api_key_warn || 'boolean' === typeof plugin.opt_api_key_warn)
         && (!plugin.options || 'object' === typeof plugin.options)
         && (!plugin.desc || 'string' === typeof plugin.desc);

      if (!isValid) {
         console.error('plugin invalid:\n', {
            id: plugin.id,
            run_on_pages: plugin.run_on_pages?.split(',').length,
            section: plugin.section?.split(' ').length === 1 || undefined,
            restart_on_location_change: 'boolean' === typeof plugin.restart_on_location_change || undefined,
            opt_api_key_warn: 'boolean' === typeof plugin.opt_api_key_warn || undefined,
            desc: 'string' === typeof plugin.desc || undefined,
            options: 'object' === typeof plugin.options || undefined,
         });
      }
      return isValid;
   },

   generate: {

      load(plugins_list) {
         let title_local, desc_local;

         this.log('list nova_plugins:', plugins_list);

         plugins_list
            // sort by id
            // .sort((a, b) => {
            //    if (a.id < b.id) return -1;
            //    else if (a.id > b.id) return 1;
            //    return 0; // names must be equal
            // })
            // sort by title
            // .sort((a, b) => {
            //    const nameA = a.title.toUpperCase(); // ignore upper and lowercase
            //    const nameB = b.title.toUpperCase(); // ignore upper and lowercase
            //    if (nameA < nameB) return -1;
            //    else if (nameA > nameB) return 1;
            //    // names must be equal
            //    return 0;
            // })
            // sort by (number)
            // .sort((a, b) => a.sort - b.sort)
            .forEach(plugin => {
               try {
                  if (!this.pluginChecker(plugin)) throw new Error('pluginInvalid!');
                  this.log('plugin load:', plugin.id);

                  // localize
                  if (title_local = plugin['title:' + this.lang_code]) {
                     plugin.title = title_local;
                  }
                  if (desc_local = plugin['desc:' + this.lang_code]) {
                     plugin.desc = desc_local;
                  }
                  // localize

                  const li = document.createElement('li');
                  li.className = 'item';

                  const info = document.createElement('div');
                  info.className = 'info';

                  const label = document.createElement('label');
                  label.htmlFor = plugin.id;
                  label.textContent = plugin.title;
                  info.append(label);

                  if (plugin.opt_api_key_warn) {
                     const badge = document.createElement('b');
                     badge.textContent = 'API key';
                     badge.setAttribute('tooltip', i18n('opt_api_key_warn'));
                     badge.setAttribute('flow', 'up');
                     info.append(badge);
                  }

                  if (this.isPhone && plugin.run_on_pages.includes('-mobile')) {
                     li.dataset.desktop = '';
                     const badge = document.createElement('i');
                     badge.textContent = 'Desktop';
                     info.append(badge);
                  }

                  const news = this.news && (NEWS.added[plugin.id] || NEWS.changed[plugin.id]);
                  if (news) {
                     li.dataset.news = '';
                     const
                        tag = document.createElement('em'),
                        note = document.createElement('p');
                     tag.textContent = NEWS.added[plugin.id] ? 'New' : 'Updated';
                     note.className = 'news_note';
                     note.textContent = news;
                     info.append(tag, note);
                  }

                  const input = document.createElement('input');
                  input.type = 'checkbox';
                  input.name = input.id = plugin.id;
                  input.setAttribute('role', 'switch');

                  // what the plugin does
                  if (plugin.desc) {
                     const desc = document.createElement('p');
                     desc.className = 'desc';
                     desc.id = plugin.id + '--desc';
                     desc.textContent = plugin.desc;
                     info.append(desc);
                     input.setAttribute('aria-describedby', desc.id);
                  }
                  if (plugin.hasOwnProperty('plugins-conflict')) {
                     input.setAttribute('plugins-conflict', plugin['plugins-conflict']);
                  }

                  const opt = document.createElement('div');
                  opt.className = 'opt';
                  opt.append(input);
                  li.append(info, opt);

                  if (plugin.options) {
                     li.append(this.generate.options.apply(this, [plugin.options, plugin.id]));
                  }

                  const section = plugin.section?.toString().toLowerCase();
                  (document.body.querySelector(`${this.UI.pluginsContainer} ul[id="${section}"]`)
                     || document.body.querySelector(`${this.UI.pluginsContainer} ul#other`)
                  ).append(li); // insert to section

               } catch (err) {
                  console.error('Error plugin generate:\n', err.stack + '\n', plugin);
                  alert('Error plugin generate\n' + plugin?.id);
               }
            });
      },

      options(obj, id) {
         let label_local;

         // console.debug('', ...arguments);
         const exportHTML = document.createElement('ul');
         exportHTML.setAttribute('data-dependent', `{"${id}":[true]}`);

         for (const name in obj) {
            const property = obj[name];
            this.log('property', property);

            if (!property._tagName) {
               console.error('_tagName is missing in:', property, obj);
               continue;
            }
            if (!property.label && property._tagName != 'datalist') {
               console.error('label is missing in:', property, obj);
               continue;
            }

            if (property.type?.toLowerCase() == 'radio') {
               if (!property.hasOwnProperty('name')) {
                  console.error('radio element missing "name":', property, obj);
                  continue;
               }
            }

            const exportContainer = document.createElement('li');
            const exportProperty = document.createElement(property._tagName);
            let hint;

            if (property.type?.toLowerCase() == 'radio') {
               if (!property.hasOwnProperty('value')) {
                  property.value = name;
               }
            }
            else {
               property.name = name;
            }

            property.id = name;

            delete property._tagName;

            if (property['data-dependent']) {
               // exportContainer.setAttribute('data-dependent', '{\"'+ id +'\":[true]}');
               exportContainer.setAttribute('data-dependent', JSON.stringify(property['data-dependent']));
               delete property['data-dependent'];
            }

            if (property.opt_api_key_warn) {
               exportProperty.insertAdjacentHTML('beforeend',
                  `<b tooltip="${i18n('opt_api_key_warn')}" flow="left">
                     <span style="font-size: inherit;">⚠️</span>
                  </b>`);

               // const tagOption = document.createElement('b');
               // tagOption.setAttribute('flow', 'left');
               // tagOption.innerHTML = '<span style="font-size: inherit;">⚠️</span></b>';
               // exportProperty.append(tagOption);

               delete property['opt_api_key_warn'];
            }

            // localize
            if (property.title) {
               // empty local property
               if (property.hasOwnProperty('title:' + this.lang_code) && !property['title:' + this.lang_code].length) {
                  console.warn(`property title(${this.lang_code}) is empty:`, property.title);
               }

               hint = property['title:' + this.lang_code] || property.title;
               delete property.title;
               delete property['title:' + this.lang_code];
            }
            if (label_local = property['label:' + this.lang_code]) {
               property.label = label_local;
            }
            // localize

            // if (property.title) {
            //    exportContainer.setAttribute('tooltip', property.title);
            //    delete property.title;
            // }

            Object.entries(property)
               .forEach(([attr, value]) => {
                  this.log('property [%s=%s]', attr, JSON.stringify(value));
                  switch (attr) {
                     case 'options':
                        if (!Array.isArray(value) || !value.length) {
                           console.error('select has invalid options(need array):', value);
                        }
                        value.forEach(option => {
                           const tagOption = document.createElement('option');
                           switch (typeof option) {
                              case 'object':
                                 tagOption.value = option.value;
                                 // localize
                                 if (option.hasOwnProperty('label:' + this.lang_code)) {
                                    option.label = option['label:' + this.lang_code];
                                    delete option['label:' + this.lang_code];
                                 }
                                 tagOption.textContent = option.label;
                                 if (option.hasOwnProperty('selected')) tagOption.selected = true;
                                 break;

                              case 'string':
                                 tagOption.value = option;
                                 // if (option.length === 1) option = option.toLocaleUpperCase(); // upperCase letter hotkeys
                                 tagOption.textContent = option;
                                 break;

                              case 'number':
                                 tagOption.value = option;
                                 tagOption.textContent = option;
                                 break;

                              default:
                                 console.error('invalid option item type: %s(%s)', option, typeof option);
                           }
                           exportProperty.append(tagOption);
                        });
                        break;

                     case 'label':
                        const label = document.createElement(attr);
                        label.textContent = value;
                        label.htmlFor = (property.type?.toLowerCase() == 'radio') ? name : property.name;
                        const labelBox = document.createElement('div');
                        labelBox.className = 'label';
                        labelBox.append(label);
                        if (hint) {
                           const hintEl = document.createElement('small');
                           hintEl.className = 'hint';
                           hintEl.id = name + '--hint';
                           // "Choice: explanation", a line for each choice: seen while choosing, not only on hover
                           if (hint.includes('\n')) {
                              hintEl.classList.add('hint_choices');
                              hintEl.append(...hint.split('\n').map(line => {
                                 const row = document.createElement('span'), name = document.createElement('b');
                                 name.textContent = line.slice(0, line.indexOf(':') + 1);
                                 row.append(name, line.slice(name.textContent.length));
                                 return row;
                              }));
                           }
                           else hintEl.textContent = hint;
                           labelBox.append(hintEl);
                           exportProperty.setAttribute('aria-describedby', hintEl.id);
                        }
                        exportContainer.append(labelBox);
                        // exportContainer.insertAdjacentHTML('beforeend", NOVA.createSafeHTML('<label>' + value + '</label>');
                        // exportContainer.insertAdjacentHTML('beforeend", NOVA.createSafeHTML('<label>' + value + '</label>'));
                        break;

                     case 'type':
                        if (value == 'number') exportProperty.required = true;
                     // break; <-- need remove!

                     // falls through
                     default:
                        exportProperty.setAttribute(attr, value); // value:string. For safe
                     // exportProperty[attr] = value; // apply value:function. Like - onchange: function () {
                  };
               });

            exportContainer.append(exportProperty);
            exportHTML.append(exportContainer);
         }
         return exportHTML;
      },

   },

   // tab selector
   openTab(tabId, reload_page) {
      // console.debug('openTab', ...arguments);
      if (reload_page) {
         // const url = location.pathname;
         // url.searchParams.set('tab', tabId);
         // document.location = url.href;
         location.replace(location.pathname + '?tabs=' + tabId); // no step in the history: "Back" closes the panel
      }
      else {
         document.getElementById(tabId).checked = true;
      }
   },

   eventListener() {
      const
         form = document.body.querySelector('form'),
         container = document.body.querySelector(this.UI.pluginsContainer),
         searchInput = form.querySelector('input[type=search]'),
         enabledOnly = document.getElementById('filter_enabled'),
         showDetails = document.getElementById('show_details'),
         showDesktop = document.getElementById('show_desktop'),
         emptyState = container.querySelector('.empty-state'),
         newsChip = document.getElementById('news_chip'),
         saveStatus = document.getElementById('save_status'),
         enabledTotal = document.getElementById('enabled_total'),
         DETAILS_KEY = 'nova-details',
         // read once: the page is not queried again on every keystroke
         groups = [...container.querySelectorAll('.group')].map(el => ({
            el,
            section: el.dataset.section,
            toggle: el.querySelector('h2 > button'),
            count: el.querySelector('.count'),
            items: [...el.querySelectorAll('li.item')].map(item => {
               const label = item.querySelector(':scope > .info > label');
               return {
                  el: item,
                  label,
                  title: label.textContent,
                  text: item.textContent.toLowerCase(), // to search in
                  input: item.querySelector(':scope > .opt > input'),
                  isDesktop: 'desktop' in item.dataset, // on a phone only
                  isNews: 'news' in item.dataset,
               };
            }),
         }));

      let tabId;
      if (tabId = new URLSearchParams(location.search).get('tabs')) Opt.openTab(tabId);

      document.documentElement.lang = this.lang_code;

      let newsOnly = false;
      const setNewsOnly = isOn => {
         newsOnly = isOn;
         document.body.classList.toggle('news', isOn);
         newsChip.querySelector('span').textContent = isOn ? 'Show all' : "What's new";
      };
      const resetFilter = () => {
         searchInput.value = '';
         enabledOnly.checked = false;
         setNewsOnly(false);
      };

      // search, "enabled only" and "what's new"
      const applyFilter = () => {
         const keyword = searchInput.value.trim().toLowerCase();
         let shown = 0;

         groups.forEach(group => {
            let visible = 0;
            group.items.forEach(item => {
               const isFound = (!keyword || item.text.includes(keyword))
                  && (!enabledOnly.checked || item.input.checked)
                  && (!newsOnly || item.isNews)
                  // one that is on is always shown: it can be turned off
                  && (!item.isDesktop || showDesktop.checked || item.input.checked);

               item.el.hidden = !isFound;
               if (isFound) visible++;
               highlight(item, isFound ? keyword : '');
            });
            // a section without plugins to show
            group.el.hidden = !visible;
            shown += visible;
         });
         emptyState.hidden = Boolean(shown);
      };

      function highlight(item, keyword) {
         const idx = keyword ? item.title.toLowerCase().indexOf(keyword) : -1;

         if (idx === -1) {
            if (item.marked) item.label.textContent = item.title;
            item.marked = false;
            return;
         }
         const mark = document.createElement('mark');
         mark.textContent = item.title.slice(idx, idx + keyword.length);
         item.label.replaceChildren(item.title.slice(0, idx), mark, item.title.slice(idx + keyword.length));
         item.marked = true;
      }

      // how many plugins are enabled
      const updateCounts = () => {
         let total = 0;
         groups.forEach(group => {
            const enabled = group.items.filter(item => item.input.checked).length;
            const all = group.items.filter(item => !item.isDesktop || showDesktop.checked || item.input.checked).length;

            total += enabled;
            group.count.textContent = `${enabled}/${all}`;
            group.count.classList.toggle('active', enabled > 0);
         });
         enabledTotal.textContent = total;
      };

      const setCollapsed = (group, collapsed) => {
         group.el.classList.toggle('collapsed', collapsed);
         group.toggle.setAttribute('aria-expanded', !collapsed);
      };

      const openSection = section => {
         const group = groups.find(group => group.section == section);
         if (!group) return;

         this.openTab('tab-plugins');
         if (group.el.hidden) { // out of the filter
            resetFilter();
            applyFilter();
         }
         setCollapsed(group, false);
         group.el.scrollIntoView({
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
            block: 'start',
         });
         group.toggle.focus({ preventScroll: true });
      };

      // tab "map": parts of the page
      document.body.querySelectorAll('.appearance > [data-section]')
         .forEach(zone => {
            if (!groups.find(group => group.section == zone.dataset.section)?.items.some(item => !item.isDesktop)) {
               zone.classList.add('empty');
               zone.disabled = true;
               return;
            }
            zone.addEventListener('click', () => openSection(zone.dataset.section));
         });

      // tab "plugins": show all
      document.getElementById('show_all_plugins')
         .addEventListener('click', () => {
            resetFilter();
            groups.forEach(group => setCollapsed(group, false));
            applyFilter();
         });

      // fold a section
      container.addEventListener('click', evt => {
         const group = evt.target.closest('.group > h2 > button')
            && groups.find(group => group.toggle.contains(evt.target));
         if (group) setCollapsed(group, !group.el.classList.contains('collapsed'));
      });

      container.addEventListener('change', evt => {
         if (evt.target.matches('li.item > .opt > input')) updateCounts();
      });

      // the whole row of a plugin (or of a setting with a switch) toggles it, not only the switch
      document.addEventListener('click', evt => {
         // controls work by themselves ("label" toggles its switch). The options of a plugin are not the row
         if (evt.target.closest('a, button, input, select, textarea, label, .info > b, li.item > ul')) return;
         if (String(getSelection())) return; // the text is being selected

         const row = evt.target.closest('li.item, div.between');
         const input = row?.querySelector(':scope > .opt > input[type=checkbox], :scope > input[type=checkbox]');
         if (input && !input.disabled) input.click();
      });

      // "Details": what every plugin does is written under its title. Otherwise it is a note on hover
      const setDetails = isOn => {
         document.body.classList.toggle('details', isOn);
         showDetails.checked = isOn;
      };
      try {
         // a phone has no hover to show the notes: they are written from the start
         setDetails((localStorage.getItem(DETAILS_KEY) ?? (this.isPhone ? '1' : '0')) == '1');
      } catch { /* the storage is disabled */ }
      showDetails.addEventListener('change', () => {
         setDetails(showDetails.checked);
         try {
            localStorage.setItem(DETAILS_KEY, showDetails.checked ? '1' : '0');
         } catch { /* the storage is disabled */ }
      });

      // the search and "enabled only" look in all plugins
      [searchInput, enabledOnly].forEach(el => el.addEventListener('input', () => {
         setNewsOnly(false);
         applyFilter();
      }));

      newsChip.hidden = !groups.some(group => group.items.some(item => item.isNews && !item.isDesktop));
      newsChip.querySelector('a').addEventListener('click', evt => {
         evt.preventDefault();
         const isOn = !newsOnly;
         resetFilter();
         setNewsOnly(isOn);
         this.openTab('tab-plugins');
         groups.forEach(group => setCollapsed(group, false));
         applyFilter();
         this.setNewsSeen();
      });
      newsChip.querySelector('button').addEventListener('click', () => {
         newsChip.hidden = true;
         container.querySelectorAll('.info > em').forEach(el => el.remove());
         setNewsOnly(false);
         applyFilter();
         this.setNewsSeen();
      });

      document.getElementById('show_desktop_chip').hidden = !this.isPhone;
      showDesktop.addEventListener('change', () => {
         applyFilter();
         updateCounts();
      });
      document.getElementById('search_clear')
         .addEventListener('click', () => {
            searchInput.value = '';
            applyFilter();
            searchInput.focus();
         });

      document.addEventListener('keydown', evt => {
         // "/" - to search
         if (evt.key == '/' && !evt.ctrlKey && !evt.metaKey && !evt.altKey
            && !evt.target.closest('input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]') // typing
         ) {
            evt.preventDefault();
            this.openTab('tab-plugins');
            searchInput.focus();
         }
         else if (evt.key == 'Escape' && evt.target == searchInput && searchInput.value) {
            searchInput.value = '';
            applyFilter();
         }
      });

      // A list of several choices: a click chooses or clears one row and keeps the others, as check boxes do.
      // Without it a click clears all the other rows, and [Ctrl+Click] is needed to keep them
      document.addEventListener('mousedown', evt => {
         const option = evt.target.closest?.('select[multiple] > option');
         if (!option || evt.button !== 0 || evt.shiftKey || option.disabled) return;

         evt.preventDefault();
         const select = option.parentElement;
         const scrollTop = select.scrollTop;
         option.selected = !option.selected;
         select.focus({ preventScroll: true });
         select.scrollTop = scrollTop;
         select.dispatchEvent(new Event('input', { bubbles: true }));
         select.dispatchEvent(new Event('change', { bubbles: true }));
      });

      // state of saving
      // Open YouTube tabs keep the old settings until they are reloaded. The extension reloads them by the button.
      // The userscript can not reach other tabs: there it is only said
      const
         reloadBtn = document.getElementById('reload_tabs'),
         canReloadTabs = typeof browser.runtime?.sendMessage == 'function',
         tellPanel = novaPanel => this.inPanel && window.parent.postMessage({ novaPanel }, 'https://m.youtube.com');

      document.addEventListener('change', ({ target }) => {
         if (target.name && target.name != 'tabs') {
            saveStatus.textContent = 'Unsaved changes';
            tellPanel('dirty');
            reloadBtn.hidden = true;
         }
      });
      document.addEventListener('submit', evt => {
         Promise.resolve().then(() => FormManager.saving).then(() => {
            saveStatus.textContent = canReloadTabs ? 'Saved' : 'Saved. Reload YouTube to apply';
            reloadBtn.hidden = !canReloadTabs;
            tellPanel('clean');
         });

         if (evt.target?.lang_code.value != Opt.lang_code) {
            Promise.resolve(FormManager.saving).then(() => Opt.openTab('tab-plugins', 'reload_page'));
         }
      });
      // A field that must be filled stops the saving. It may be out of the screen, filtered or in a folded section
      let invalidShown;
      form.addEventListener('invalid', ({ target }) => {
         if (invalidShown) return; // the first one of this attempt
         invalidShown = true;
         setTimeout(() => invalidShown = false);

         const group = groups.find(group => group.el.contains(target));
         if (!group) return;
         this.openTab('tab-plugins');
         if (!target.getClientRects().length) {
            resetFilter();
            applyFilter();
            setCollapsed(group, false);
         }
         target.closest('li').scrollIntoView({ block: 'center' });
         saveStatus.textContent = 'Not saved: fill the marked field';
      }, { capture: true });

      reloadBtn.addEventListener('click', async () => {
         if (this.inPanel) return tellPanel('reload'); // it closes first, then the page is reloaded
         reloadBtn.disabled = true;
         const count = await browser.runtime.sendMessage({ action: 'reload-tabs' }).catch(() => 0);
         reloadBtn.disabled = false;
         reloadBtn.hidden = true;
         saveStatus.textContent = count
            ? `Reloaded ${count} YouTube ${count == 1 ? 'tab' : 'tabs'}`
            : 'No open YouTube tabs';
      });

      // the focus is in this frame: the panel does not get the key
      if (this.inPanel) {
         document.addEventListener('keydown', evt => {
            if (evt.key == 'Escape' && !evt.defaultPrevented) tellPanel('close');
         });
         // Firefox for Android ignores "Back" while the focus is in a frame: after a tap the focus goes back to the panel.
         // Not from a field that has the keyboard or a list open. Not after a mouse or a key: "Tab" goes on from here
         let isTouch;
         const
            PICKERS = 'select, input[type=color], input[type=time], input[type=file]',
            FIELDS = `${PICKERS}, textarea, input:not([type=checkbox], [type=radio])`;
         document.addEventListener('pointerdown', ({ pointerType }) => isTouch = pointerType == 'touch', true);
         document.addEventListener('click', () => setTimeout(() => {
            if (isTouch && !document.activeElement?.matches(FIELDS)) tellPanel('focus');
         }));
         document.addEventListener('change', ({ target }) => {
            if (isTouch && target === document.activeElement && target.matches(PICKERS)) tellPanel('focus');
         });
      }

      applyFilter();
      updateCounts();
      // the form is filled from the storage later (FormManager.init)
      new MutationObserver((mutations, observer) => {
         if (document.body.classList.contains('preload')) return;
         observer.disconnect();
         applyFilter();
         updateCounts();
      })
         .observe(document.body, { attributes: true, attributeFilter: ['class'] });
   },

   NEWS_KEY: 'nova-news-seen',

   /** The version was updated, and what is new was not opened or hidden yet */
   async hasNews(settings) {
      try {
         if (localStorage.getItem(this.NEWS_KEY) == NEWS.id) return false;
         const isFresh = browser.storage
            ? (await browser.storage.local.get('fresh_install')).fresh_install
            : !Object.keys(settings || {}).length; // the page of the userscript
         if (!isFresh) return true;
         this.setNewsSeen();
      } catch { /* the storage is disabled: it would be shown every time */ }
      return false;
   },

   setNewsSeen() {
      try { localStorage.setItem(this.NEWS_KEY, NEWS.id); }
      catch { /* the storage is disabled */ }
   },

   init() {
      document.documentElement.classList.toggle('in-panel', this.inPanel);
      this.generate.load.apply(this, [window.nova_plugins]);
      this.eventListener();
   },

   log() {
      if (this.DEBUG && arguments.length) {
         console.groupCollapsed(...arguments);
         console.trace();
         console.groupEnd();
      }
   },
};

document.addEventListener('settings-sync', () => {
   // load settings
   Storage.getParams(async settings => {
      Opt.news = await Opt.hasNews(settings);
      if (settings?.lang_code) Opt.lang_code = settings.lang_code; // locale predefinitions
      // plugins are localized with the code "ua"
      if (Opt.lang_code == 'uk') Opt.lang_code = 'ua';

      Opt.init();
      FormManager.init();

      if (settings && settings['user-api-key']) {
         document.body.querySelectorAll('.info b').forEach(el => el.remove());
      }

      resolvePluginConflicts();
   }, storageMethod);

   function resolvePluginConflicts() {
      const attributeName = 'plugins-conflict';
      document.body.querySelectorAll(`[${attributeName}]`)
         .forEach(targetEl => {
            const rules = targetEl.getAttribute(attributeName).split(',').map(i => i.trim());
            targetEl.addEventListener('change', () => {
               for (const parrentName of rules) {
                  document.getElementsByName(parrentName)
                     .forEach(subtargetEl => {
                        if (targetEl.checked) subtargetEl.checked = false;
                        subtargetEl.disabled = targetEl.checked;

                        const rootEl = subtargetEl.closest('.item');
                        rootEl.classList.toggle('disable-blind', subtargetEl.disabled); // mark
                        rootEl.querySelector('.info')
                           .setAttribute('tooltip', subtargetEl.disabled ? `Conflicts with "${targetEl.labels[0]?.textContent || targetEl.name}"` : '');
                     });
               }
            });
         });
   }
}, { capture: true, once: true });
