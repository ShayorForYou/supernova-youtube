// eslint-disable-next-line no-unused-vars -- used by other scripts
const FormManager = {
   fill(settings, container = document.body) {
      // console.debug("Load from Storage: %s=>%s", container?.id, JSON.stringify(settings));

      for (const key in settings) {
         const val = settings[key];
         const el = container.querySelector(`[name="${key}"]`) || container.querySelector('#' + key);

         if (el) {
            // console.debug('FormManager.fill %s#%s=%s', el.tagName, key, val);

            switch (el.tagName.toLowerCase()) {
               // case 'div': // for isContentEditable (contenteditable="true")
               //    if (el.isContentEditable) {
               //       // el.innerHTML = val;
               //       el.textContent = val;
               //    }
               //    break;

               case 'textarea':
                  el.value = val;
                  break;

               case 'select':
                  if (el.multiple) {
                     // also clears the rows that are chosen by default and were turned off
                     const values = [].concat(val).map(String);
                     for (const option of el.options) option.selected = values.includes(option.value);
                  }
                  else {
                     setSelectOption(el, val);
                  }
                  break;

               case 'input':
                  switch (el.type.toLowerCase()) {
                     case 'checkbox':
                        if (Array.isArray(val)) {
                           val.forEach(value => el.checked = value ? true : false); // multiple Check/Uncheck
                        }
                        else {
                           el.checked = val ? true : false;
                        }
                        break;

                     case 'radio':
                        [...document.getElementsByName(key)]?.some(e => e.value == val && (e.checked = true));
                        break;

                     default:
                        el.value = val;
                  }
                  break;
            }
         }
      }

      function setSelectOption(selectObj, val) {
         for (const option of selectObj.children) {
            if (option.value === String(val)) {
               option.selected = true;
               break;
            }
         }
      }
   },

   applyDataDependencyRules() {
      const attributeName = 'data-dependent';
      // Find all elements with data-dependent attribute
      const dependentElements = document.body.querySelectorAll(`[${attributeName}]`);

      dependentElements.forEach(element => {
         const rules = JSON.parse(element.getAttribute(attributeName));
         // init
         showOrHide(element, rules);
         // on change
         document.getElementsByName(Object.keys(rules))
            .forEach(el => el.addEventListener('change', () => showOrHide(element, rules)));
      });

      function showOrHide(element, rules) {
         // Iterate through each rule (parent name and its values) in the rules object.
         for (const [parentName, values] of Object.entries(rules)) {
            // Find the corresponding dependent element(s) by their name.
            // const parentElement = document.getElementsByName(parentName)[0];
            const parentElement = document.body.querySelector(`[name="${parentName}"]`);
            if (!parentElement) {
               console.error('showOrHide not found:', parentElement);
               continue;
            }
            const parentValue = parentElement.checked
               || (parentElement.selectedOptions && [...parentElement.selectedOptions].map(x => x.value)) // options-multiple (Warning! before ".value")
               || parentElement.value;

            let shouldHide = true;

            (Array.isArray(values) ? values : [values]) // conver all values to array
               .some(ruleValue => {
                  ruleValue = ruleValue.toString();
                  if (parentElement.selectedOptions
                     ? ruleValue.startsWith('!')
                        ? !parentValue.includes(ruleValue.slice(1)) // inverted
                        : parentValue.includes(ruleValue)
                     // non options-multiple
                     : ruleValue.startsWith('!')
                        ? parentValue?.toString() !== ruleValue.slice(1) // inverted
                        : parentValue?.toString() === ruleValue
                  ) {
                     shouldHide = false;
                     return true; // Stop searching within the current value array.
                  }
               });

            if (shouldHide) {
               element.classList.add('hide');
            }
            else {
               element.classList.remove('hide');
            }
            childInputDisable(shouldHide);
         }

         function childInputDisable(disabled = false) {
            element.querySelectorAll('input, textarea, select')
               .forEach(child => child.disabled = Boolean(disabled));
         }
      }
   },

   // Saves options to localStorage/chromeSync.
   saveOptions(form) {
      let newSettings = {};

      for (const [key, value] of new FormData(form)) {
         // SerializedArray from select-option
         if (newSettings.hasOwnProperty(key)) {
            newSettings[key] += ',' + value; // add new
            newSettings[key] = newSettings[key].split(','); // to array [old, new]
         }
         else {
            // convert string to boolean
            switch (value) {
               case 'on': newSettings[key] = true; break; // checkbox
               case 'true': newSettings[key] = true; break; // fix for applyDataDependencyRules
               case 'false': newSettings[key] = false; break; // fix for applyDataDependencyRules
               case 'undefined': newSettings[key] = undefined; break; // fix for applyDataDependencyRules
               default:
                  // if (typeof value === 'string') value = value.trim();
                  // if (value === '') continue;
                  newSettings[key] = value;
            }
         }
      }

      // A list with one chosen row is a single value in FormData: it is saved as a list too
      form.querySelectorAll('select[multiple][name]:not(:disabled)')
         .forEach(el => {
            if (newSettings.hasOwnProperty(el.name)) newSettings[el.name] = [...el.selectedOptions].map(o => o.value);
         });

      // A switch that is on by default and turned off is not in FormData.
      // Saved as "false", otherwise the page shows it on again
      form.querySelectorAll('input[type=checkbox][checked]:not(:checked):not(:disabled)')
         .forEach(el => {
            if (el.name && !newSettings.hasOwnProperty(el.name)) newSettings[el.name] = false;
         });

      // promise. Wait for it before reloading the page
      this.saving = Promise.resolve(Storage.setParams(newSettings, storageMethod))
         .catch(err => {
            console.error('settings save failed:', err);
            alert('Settings are not saved!\n' + err.message);
         });
   },

   submitBtnAnimation: {
      // submitBtns: document.body.querySelectorAll('form [type=submit]'),

      _process() {
         this.submitBtns.forEach(e => {
            e.textContent = i18n('opt_btn_save_settings_process');
            e.classList.remove('unSaved');
            e.disabled = true;
            document.body.style.cursor = 'wait';
         });
      },

      _defaut() {
         setTimeout(() => {
            this.submitBtns.forEach(e => {
               e.textContent = i18n('opt_btn_save_settings');
               e.removeAttribute('disabled');
               document.body.style.cursor = '';
            });
         }, 300); // 300ms
      },
   },

   registerEventListeners() {
      this.submitBtnAnimation.submitBtns = document.body.querySelectorAll('form [type=submit]');

      let isSubmitting = false;
      // form submit
      document.addEventListener('submit', evt => {
         evt.preventDefault();
         // btnSubmit update
         this.submitBtnAnimation._process();
         this.saveOptions(evt.target);
         this.submitBtnAnimation._defaut();
      }, { capture: true });

      // hotkey ctrl+s
      document.addEventListener('keydown', evt => {
         if (isSubmitting) return; // Prevent new submissions when use keydown

         if ((evt.ctrlKey || evt.metaKey) && evt.code == 'KeyS') {
            isSubmitting = true;
            // Prevent the Save dialog to open
            evt.preventDefault();
            // send form
            document.querySelector('form')
               .dispatchEvent(new Event('submit'));
            // .submit(); // reload page
         }
      });
      document.addEventListener('keyup', evt => {
         if ((evt.ctrlKey || evt.metaKey) && evt.code == 'KeyS') isSubmitting = false;
      });

      // form unsave
      document.addEventListener('change', ({ target }) => {
         // console.debug('change', target, 'name:', target.name);
         // if (!target.matches('input[type=search]')) return;
         if (!target.name || target.name == 'tabs') return; // fix/ignore switch tabs
         this.submitBtnAnimation.submitBtns.forEach(e => e.classList.add('unSaved'));
         if (target.tagName.toLowerCase() != 'select') target.value = target.value.trim(); // trim all input
      });
   },

   init() {
      Storage.getParams(settings => {
         this.fill(settings);
         this.applyDataDependencyRules();
         this.registerEventListeners();
         document.body.classList.remove('preload');
      }, storageMethod);
   },
}

// window.addEventListener('load', FormManager.init.apply(FormManager), { capture: true, once: true });
