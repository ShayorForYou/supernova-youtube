// Makes the scripts that are injected into every YouTube page smaller, without changing what they do:
//   - comments, indentation and empty lines are removed (two thirds of the plugin code are comments)
//   - characters outside ASCII are written as "\uXXXX": the browser keeps a script that is all ASCII
//     in memory with one byte per character instead of two
//   - for the extension, the plugin description used only by the settings page (texts, options) is removed
// Names and line breaks are kept: the code stays readable and stack traces keep function names.
//
// The userscript is made with "readable": only comments are removed. Indentation, empty lines between blocks and
// the characters of strings stay as they are written. Greasy Fork requires it: "Code must not be obfuscated or
// minified... with whitespace and variable names retained" (https://greasyfork.org/help/code-rules).

import vm from 'node:vm';
import * as acorn from 'acorn';

// script managers wrap the userscript into a function: it has "return" at the top level
const PARSE = { ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true };

/** What "Plugins.run" (js/plugins.js) reads from a plugin. The rest is for the settings page. */
export const RUNTIME_KEYS = ['id', 'title', 'run_on_pages', 'restart_on_location_change', '_runtime', '_document_start'];

const fail = (file, message) => { throw new Error(`${file}: ${message}`); };

function walk(node, visit) {
   if (!node || typeof node.type !== 'string') return;
   visit(node);
   for (const key in node) {
      const child = node[key];
      if (Array.isArray(child)) child.forEach(item => walk(item, visit));
      else if (child && typeof child === 'object') walk(child, visit);
   }
}

/** Removes from "window.nova_plugins.push({...})" everything the settings page needs and the page does not. */
export function stripSettingsMeta(src, file = 'script') {
   const
      ast = acorn.parse(src, PARSE),
      cuts = [];

   for (const statement of ast.body) {
      const call = statement.type == 'ExpressionStatement' && statement.expression;
      if (call?.type != 'CallExpression' || src.slice(call.callee.start, call.callee.end) != 'window.nova_plugins.push') continue;

      const [plugin] = call.arguments;
      if (plugin?.type != 'ObjectExpression') fail(file, 'the plugin is not an object literal');

      plugin.properties.forEach((property, idx) => {
         if (property.type != 'Property' || property.computed) fail(file, 'unsupported property of the plugin');
         if (RUNTIME_KEYS.includes(property.key.name ?? property.key.value)) return;
         // with the comma after it. The last one: up to the closing bracket
         cuts.push([property.start, plugin.properties[idx + 1]?.start ?? plugin.end - 1]);
      });
   }
   if (!cuts.length) fail(file, 'no plugin description found');

   return cuts.reduceRight((text, [from, to]) => text.slice(0, from) + text.slice(to), src);
}

// "\" before the character is an escape of this character itself: the pair is replaced
const escapeNonAscii = text => text.replace(/(\\*)([\u0080-\uffff])/g, (match, slashes, char) =>
   slashes.slice(slashes.length % 2) + '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));

/**
 * @param {string} src
 * @param {string} file - for error messages
 * @param {boolean} runtimeOnly - see "stripSettingsMeta"
 * @param {boolean} readable - remove only comments, keep the layout of the code
 */
export function slim(src, { file = 'script', runtimeOnly = false, readable = false } = {}) {
   if (runtimeOnly) src = stripSettingsMeta(src, file);

   // a tagged template (String.raw`...`) sees the text as it is written: do not touch it
   const rawText = [];
   walk(acorn.parse(src, PARSE), node => {
      if (node.type == 'TaggedTemplateExpression') rawText.push([node.quasi.start, node.quasi.end]);
   });

   const { string, template, regexp } = acorn.tokTypes;
   let out = '', pos = 0;

   for (const token of acorn.tokenizer(src, PARSE)) {
      // between two tokens there are only spaces and comments. A line break may end a statement: keep one
      const gap = src.slice(pos, token.start);
      if (readable) out += layout(gap, Boolean(out));
      else if (gap && out) out += gap.includes('\n') ? '\n' : ' ';

      const text = src.slice(token.start, token.end);
      out += (!readable && [string, template, regexp].includes(token.type)
         && !rawText.some(([from, to]) => token.start >= from && token.end <= to))
         ? escapeNonAscii(text)
         : text;
      pos = token.end;
   }
   out += '\n';

   new vm.Script(`(function () {${out}})`, { filename: file }); // is still valid
   return out;
}

// The space between two tokens without its comments: the line break, one empty line if there was any, the indentation
function layout(gap, isInside) {
   const spaces = gap.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
   if (!isInside) return '';
   if (!spaces.includes('\n')) return gap === spaces ? spaces : ' ';

   // an empty line that was between comments is not kept: only one that separates code
   const wasEmptyLine = /\n[ \t]*\n/.test(gap.replace(/\/\*[\s\S]*?\*\//g, '/**/').replace(/^[ \t]*\/\/[^\n]*\n/gm, ''));
   // the indentation of the line, without the spaces around a comment that the line starts with
   const lastLine = gap.replace(/\/\*[\s\S]*?\*\//g, found => found.includes('\n') ? '\n' : '\0').replace(/\/\/[^\n]*/g, '');
   return (wasEmptyLine ? '\n\n' : '\n') + lastLine.slice(lastLine.lastIndexOf('\n') + 1).match(/^[ \t]*/)[0];
}

/** Description of plugins for the settings page: what they register, without the code. */
export function pluginsMeta(sources) {
   return sources.map(({ file, src }) => {
      const window = { nova_plugins: [] };
      vm.runInNewContext(src, { window }, { filename: file });
      if (window.nova_plugins.length !== 1) fail(file, 'one plugin per file is expected');
      return JSON.parse(JSON.stringify(window.nova_plugins[0])); // without functions
   });
}
