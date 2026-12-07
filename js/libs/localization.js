const i18n = msg => browser.i18n.getMessage(msg);

// Replaces "__MSG_key__" in the text and attributes of the page
// eslint-disable-next-line no-unused-vars -- used by other scripts
function localizePage() {
   const
      localize = text => text.replace(/__MSG_(\w+)__/g, (m, key) => i18n(key) || `{i18n: ${key}}`),
      walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);

   for (let node = walker.currentNode; node; node = walker.nextNode()) {
      if (node.nodeType === Node.TEXT_NODE) {
         if (node.nodeValue.includes('__MSG_')) node.nodeValue = localize(node.nodeValue);
      }
      else {
         for (const attr of node.attributes) {
            if (attr.value.includes('__MSG_')) attr.value = localize(attr.value);
         }
      }
   }
}
