console.debug('init optionsBilder.js');

// alt1 - https://github.com/colejd/guify
// alt2 - https://github.com/timtnleeProject/skeletons
// alt3 - https://github.com/efemkay/obsidian-modular-css-layout

window.nova_plugins ||= []; // the extension creates it before (see js/optionsBilder-extension.js)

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

   UI: {
      pluginsContainer: '#plugins',

      // outerHTML: node => node.outerHTML || new XMLSerializer().serializeToString(node),
   },

   pluginChecker(plugin) {
      const isValid = plugin?.id // required
         && plugin.title
         && plugin.run_on_pages?.split(',').length
         && plugin._runtime && typeof plugin._runtime === 'function'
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
            _runtime: 'function' === typeof plugin._runtime,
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
                           hintEl.textContent = hint;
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
         document.location = location.pathname + '?tabs=' + tabId;
      }
      else {
         document.getElementById(tabId).checked = true;
      }
   },

   eventListener() {
      const
         form = document.body.querySelector('form'),
         container = document.body.querySelector(this.UI.pluginsContainer),
         groups = [...container.querySelectorAll('.group')],
         nav = document.body.querySelector('.sections'),
         navLink = section => nav.querySelector(`a[data-section="${section}"]`),
         searchInput = form.querySelector('input[type=search]'),
         enabledOnly = document.getElementById('filter_enabled'),
         emptyState = container.querySelector('.empty-state'),
         saveStatus = document.getElementById('save_status'),
         isEnabled = item => item.querySelector(':scope > .opt > input').checked,
         itemText = new Map(); // item => text to search in

      let tabId;
      if (tabId = new URLSearchParams(location.search).get('tabs')) Opt.openTab(tabId);

      document.documentElement.lang = this.lang_code;

      groups.forEach(group => group.querySelectorAll('li.item').forEach(item => {
         itemText.set(item, item.textContent.toLowerCase());
      }));

      // search and "enabled only"
      const applyFilter = () => {
         const keyword = searchInput.value.trim().toLowerCase();
         let shown = 0;

         groups.forEach(group => {
            let visible = 0;
            group.querySelectorAll('li.item').forEach(item => {
               const isFound = (!keyword || itemText.get(item).includes(keyword))
                  && (!enabledOnly.checked || isEnabled(item));

               item.hidden = !isFound;
               if (isFound) visible++;
               highlight(item.querySelector(':scope > .info > label'), keyword);
            });
            // a section without plugins to show
            group.hidden = !visible;
            navLink(group.dataset.section)?.parentElement.toggleAttribute('hidden', !visible);
            shown += visible;
         });
         emptyState.hidden = Boolean(shown);
      };

      function highlight(label, keyword) {
         const title = label.dataset.title ??= label.textContent;
         const idx = keyword ? title.toLowerCase().indexOf(keyword) : -1;

         if (idx === -1) return label.textContent = title;

         const mark = document.createElement('mark');
         mark.textContent = title.slice(idx, idx + keyword.length);
         label.replaceChildren(title.slice(0, idx), mark, title.slice(idx + keyword.length));
      }

      // how many plugins are enabled
      const updateCounts = () => {
         let total = 0;
         groups.forEach(group => {
            const
               items = [...group.querySelectorAll('li.item')],
               enabled = items.filter(isEnabled).length,
               link = navLink(group.dataset.section);

            total += enabled;
            group.querySelector('.count').textContent = `${enabled} / ${items.length}`;
            if (link) {
               const count = link.querySelector('.count');
               count.textContent = enabled || '';
               count.setAttribute('aria-label', `${enabled} enabled`);
            }
         });
         document.getElementById('enabled_total').textContent = total;
      };

      const setCollapsed = (group, collapsed) => {
         group.classList.toggle('collapsed', collapsed);
         group.querySelector('h2 > button').setAttribute('aria-expanded', !collapsed);
      };

      const openSection = section => {
         const group = groups.find(group => group.dataset.section == section);
         if (!group) return;

         this.openTab('tab-plugins');
         if (group.hidden) { // out of the filter
            searchInput.value = '';
            enabledOnly.checked = false;
            applyFilter();
         }
         setCollapsed(group, false);
         group.scrollIntoView({
            behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
            block: 'start',
         });
         group.querySelector('h2 > button').focus({ preventScroll: true });
      };

      // tab "map": parts of the page
      document.body.querySelectorAll('.appearance > [data-section]')
         .forEach(zone => {
            const group = groups.find(group => group.dataset.section == zone.dataset.section);
            if (!group?.querySelector('li.item')) {
               zone.classList.add('empty');
               zone.disabled = true;
               return;
            }
            zone.addEventListener('click', () => openSection(zone.dataset.section));
         });

      // list of sections
      nav.addEventListener('click', evt => {
         const link = evt.target.closest('a[data-section]');
         if (!link) return;
         evt.preventDefault();
         openSection(link.dataset.section);
      });

      // tab "plugins": show all
      document.getElementById('show_all_plugins')
         .addEventListener('click', () => {
            searchInput.value = '';
            enabledOnly.checked = false;
            groups.forEach(group => setCollapsed(group, false));
            applyFilter();
         });

      // fold a section
      container.addEventListener('click', evt => {
         const btn = evt.target.closest('.group > h2 > button');
         if (btn) setCollapsed(btn.closest('.group'), !btn.closest('.group').classList.contains('collapsed'));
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

      searchInput.addEventListener('input', applyFilter);
      enabledOnly.addEventListener('change', applyFilter);
      document.getElementById('search_clear')
         .addEventListener('click', () => {
            searchInput.value = '';
            applyFilter();
            searchInput.focus();
         });

      document.addEventListener('keydown', evt => {
         // "/" - to search
         if (evt.key == '/' && !evt.ctrlKey && !evt.metaKey && !evt.altKey
            && !evt.target.closest('input, textarea, select, [contenteditable]')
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

      // which section is on the screen
      if ('IntersectionObserver' in window) {
         const onScreen = new Set();
         const observer = new IntersectionObserver(entries => {
            entries.forEach(entry => onScreen[entry.isIntersecting ? 'add' : 'delete'](entry.target));
            const current = groups.find(group => onScreen.has(group));
            nav.querySelectorAll('a[data-section]').forEach(link => {
               if (link.dataset.section == current?.dataset.section) link.setAttribute('aria-current', 'true');
               else link.removeAttribute('aria-current');
            });
         }, { rootMargin: '-90px 0px -55% 0px' });
         groups.forEach(group => observer.observe(group));
      }

      // state of saving
      document.addEventListener('change', ({ target }) => {
         if (target.name && target.name != 'tabs') saveStatus.textContent = 'Unsaved changes';
      });
      document.addEventListener('submit', evt => {
         Promise.resolve().then(() => FormManager.saving).then(() => saveStatus.textContent = 'All changes saved');

         if (evt.target?.lang_code.value != Opt.lang_code) {
            Promise.resolve(FormManager.saving).then(() => Opt.openTab('tab-plugins', 'reload_page'));
         }
      });

      applyFilter();
      updateCounts();
      // the form is filled from the storage later (FormManager.init)
      new MutationObserver(() => document.body.classList.contains('preload') || updateCounts())
         .observe(document.body, { attributes: true, attributeFilter: ['class'] });
   },

   init() {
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
   Storage.getParams(settings => {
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
            // console.debug('targetEl', targetEl);
            const rules = targetEl.getAttribute(attributeName).split(',').map(i => i.trim());
            // const rules = JSON.parse(targetEl.getAttribute(attributeName).toString());
            targetEl.addEventListener('change', () => {
               for (const parrentName of rules) {
                  // console.debug('parrentName', parrentName);
                  document.getElementsByName(parrentName)
                     .forEach(subtargetEl => {
                        if (targetEl.checked) subtargetEl.checked = false;
                        subtargetEl.disabled = targetEl.checked;

                        const
                           DISABLE_BLIND_MARK_CLASS = 'disable-blind',
                           rootEl = subtargetEl.closest('.item');

                        if (subtargetEl.disabled) rootEl.classList.add(DISABLE_BLIND_MARK_CLASS); // mark
                        else rootEl.classList.remove(DISABLE_BLIND_MARK_CLASS); // unmark

                        rootEl.querySelector('.info')
                           .setAttribute('tooltip', subtargetEl.disabled ? `conflict wich [${parrentName}]` : '')
                        // checkbox style
                        subtargetEl.style.setProperty('--text-on-press', subtargetEl.disabled ? '"✕"' : null);
                        subtargetEl.style.setProperty('--text-off', subtargetEl.disabled ? '"🔺"' : null);
                        const color = subtargetEl.disabled
                           // ? '#e85717'
                           ? 'red'
                           // ? 'darkorange'
                           : null;
                        subtargetEl.style.setProperty('--checked-bg', color);
                        subtargetEl.style.setProperty('color', color);
                        // subtargetEl.style.backgroundColor = color
                        // console.debug('', targetEl, targetEl.checked, subtargetEl.checked);
                     });
               }
            });
         });
   }
}, { capture: true, once: true });
