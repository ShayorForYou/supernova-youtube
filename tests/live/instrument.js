// Only for tests (see "launchWithExtension({ audit: true })" in tests/helpers/browser.mjs).
// Loaded in the page right after "plugins/NOVA.js". Records what the plugins expect from the page:
// elements they wait for and CSS they add. After years of changes on YouTube a plugin does not fail,
// it silently waits for an element that no longer exists.
window.__nova_audit = { waits: [], css: [] };

(() => {
   const audit = window.__nova_audit;

   // id of the plugin from the stack trace: ".../plugins/player/speed.js:10:5" => "player/speed"
   const caller = () => {
      const files = (new Error().stack.match(/plugins\/[\w-]+\/[\w-]+\.js/g) || []);
      return files[0]?.slice('plugins/'.length, -'.js'.length) || 'core';
   };

   const origWaitSelector = NOVA.waitSelector;
   NOVA.waitSelector = function (selector) {
      const record = { fn: 'waitSelector', plugin: caller(), selector, resolved: false };
      audit.waits.push(record);

      const result = origWaitSelector.apply(this, arguments);
      result?.then(() => record.resolved = true, () => { });
      return result;
   };

   const origWatchElements = NOVA.watchElements;
   NOVA.watchElements = function (options) {
      const records = [].concat(options?.selectors || [])
         .map(selector => ({ fn: 'watchElements', plugin: caller(), selector, resolved: false }));
      audit.waits.push(...records);

      const callback = options?.callback;
      return origWatchElements.call(this, {
         ...options,
         callback(el) {
            records.forEach(record => {
               try {
                  if (el?.matches?.(record.selector)) record.resolved = true;
               } catch { /* selector is checked by the plugin */ }
            });
            return callback.apply(this, arguments);
         },
      });
   };

   const origCssPush = NOVA.css.push;
   NOVA.css.push = function (css, selector) {
      audit.css.push({
         plugin: caller(),
         css: (typeof css === 'string') ? css : `${selector} {}`,
      });
      return origCssPush.apply(this, arguments);
   };

   // Selectors of the added CSS that match nothing on the page. Called from the test
   audit.deadCss = () => {
      // states and pseudo-elements depend on the moment, not on the structure of the page
      const simplify = selector => selector
         .replace(/::[\w-]+(\([^)]*\))?/g, '')
         .replace(/:(hover|focus|focus-within|focus-visible|active|fullscreen|checked|empty)\b/g, '')
         .replace(/:not\(\s*\)/g, '')
         .trim();

      const selectorsOf = rules => [...rules].flatMap(rule =>
         rule.cssRules?.length && !rule.selectorText ? selectorsOf(rule.cssRules) // @media, @supports
            : rule.selectorText ? [rule.selectorText]
               : []);

      const result = [];
      audit.css.forEach(({ plugin, css }) => {
         let rules;
         try {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(css);
            rules = sheet.cssRules;
         } catch { return; }

         selectorsOf(rules).forEach(selectorText => {
            const simplified = simplify(selectorText);
            if (!simplified || /^(html|body|:root|\*)$/.test(simplified)) return;
            let matched;
            try {
               matched = Boolean(document.querySelector(simplified));
            } catch { return; }
            if (!matched) result.push({ plugin, selector: selectorText.replace(/\s+/g, ' ').slice(0, 200) });
         });
      });
      return result;
   };
})();
