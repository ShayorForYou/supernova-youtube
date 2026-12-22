import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { PAGE_SCRIPTS_INDEX, ROOT, buildFirefoxManifest, buildManifest, buildPageScriptsIndex, getBuildInfo, getPluginList, mainWorldScripts } from '../../scripts/build.mjs';
import { RUNTIME_KEYS, pluginsMeta, slim } from '../../scripts/slim.mjs';

const
   // a checkout on Windows may have CRLF
   readText = async file => (await readFile(path.join(ROOT, file), 'utf8')).replaceAll('\r\n', '\n'),
   readJson = async file => JSON.parse(await readText(file)),
   plugins = await getPluginList(),
   manifest = await readJson('manifest.json'),
   pkg = await readJson('package.json');

test('manifest.json and the index of plugins are in sync with package.json and the plugin list ("npm run sync")', async () => {
   assert.equal(await readText('manifest.json'), await buildManifest());
   assert.equal(manifest.version, pkg.version);
   assert.equal(manifest.manifest_version, 3);

   // the scripts of the page are registered by the service worker from this index
   const indexText = await readText(PAGE_SCRIPTS_INDEX);
   assert.equal(indexText, await buildPageScriptsIndex());
   const index = vm.runInNewContext(indexText + '\n;PAGE_SCRIPTS;');
   assert.deepEqual([...index.head, ...Object.values(index.plugins), ...index.tail], mainWorldScripts(plugins));
   assert.ok(manifest.content_scripts.every(script => !script.world));
   assert.deepEqual(manifest.host_permissions, manifest.content_scripts[0].matches);
});

test('the manifest for Firefox has a background page with the scripts that the service worker imports', async () => {
   const chromium = JSON.parse(await buildManifest());
   const firefox = JSON.parse(buildFirefoxManifest(JSON.stringify(chromium), await getBuildInfo()));

   // Firefox does not run service workers of extensions
   assert.equal(firefox.background.service_worker, undefined);
   assert.equal(firefox.background.scripts.at(-1), chromium.background.service_worker);

   const background = await readText(chromium.background.service_worker);
   const imported = background.match(/importScripts\(([\s\S]*?)\);/)[1].match(/'[^']+'/g).map(file => file.slice(2, -1));
   assert.deepEqual(firefox.background.scripts.slice(0, -1), imported);
   // in Firefox "importScripts" does not exist
   assert.match(background, /if \(typeof importScripts == 'function'\)/);

   assert.match(firefox.browser_specific_settings.gecko.id, /^[\w.-]+@[\w.-]+$/);
   assert.deepEqual(firefox.browser_specific_settings.gecko.data_collection_permissions, { required: ['none'] });
   assert.equal(firefox.minimum_chrome_version, undefined);

   // everything else is the same extension
   for (const key of ['version', 'permissions', 'host_permissions', 'content_scripts', 'options_ui', 'action']) {
      assert.deepEqual(firefox[key], chromium[key], key);
   }
});

test('every file of the manifest exists', async () => {
   const files = [
      manifest.background.service_worker,
      manifest.action.default_popup,
      manifest.options_ui.page,
      ...Object.values(manifest.icons),
      ...manifest.content_scripts.flatMap(script => script.js),
      ...mainWorldScripts(plugins),
   ];
   for (const file of files) {
      await assert.doesNotReject(readFile(path.join(ROOT, file.split('?')[0])), file);
   }
});

test('the plugin list matches the files in plugins/', async () => {
   const onDisk = (await readdir(path.join(ROOT, 'plugins'), { recursive: true }))
      .map(file => file.split(path.sep).join('/'))
      .filter(file => file.endsWith('.js') && file.includes('/') && !path.basename(file).startsWith('-'))
      .sort();
   assert.deepEqual([...plugins].sort(), onDisk);
   assert.equal(new Set(plugins).size, plugins.length, 'duplicates in the list');
});

test('every plugin registers itself with valid metadata', async () => {
   const ids = new Map(), optionNames = new Map();

   for (const file of plugins) {
      const window = { nova_plugins: [] };
      vm.runInNewContext(await readText('plugins/' + file), { window }, { filename: file });

      assert.equal(window.nova_plugins.length, 1, `${file}: one plugin per file`);
      const plugin = window.nova_plugins[0];

      assert.match(plugin.id, /^[a-z0-9-]+$/, `${file}: id`);
      assert.ok(!ids.has(plugin.id), `${file}: id "${plugin.id}" is already used in ${ids.get(plugin.id)}`);
      ids.set(plugin.id, file);

      assert.ok(plugin.title?.trim(), `${file}: title`);
      assert.ok(plugin.desc?.trim(), `${file}: desc (shown on the settings page)`);
      assert.ok(plugin.run_on_pages?.trim(), `${file}: run_on_pages`);
      assert.ok(plugin.section?.trim(), `${file}: section`);
      assert.equal(typeof plugin._runtime, 'function', `${file}: _runtime`);

      for (const [name, option] of Object.entries(plugin.options || {})) {
         assert.ok(option._tagName, `${file}: option "${name}" has no _tagName`);
         assert.ok(!optionNames.has(name), `${file}: option "${name}" is already used in ${optionNames.get(name)}`);
         optionNames.set(name, file);
      }
   }
});

test('a slimmed script is the same program', async () => {
   const
      parse = { ecmaVersion: 'latest', allowReturnOutsideFunction: true },
      // a regular expression is compared with its characters escaped the same way
      escaped = text => text.replace(/[\u0080-￿]/g, char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0')),
      tokens = src => [...acorn.tokenizer(src, parse)].map(({ type, value }) =>
         type.label + ' ' + (value?.pattern !== undefined ? escaped(`/${value.pattern}/${value.flags}`) : JSON.stringify(value))),
      files = [
         ...mainWorldScripts(plugins),
         'js/libs/settings-migration.js', 'Userscript/compatibility.js', 'Userscript/user.js',
      ];

   for (const file of files) {
      const src = await readText(file), slimmed = slim(src, { file });

      // the same tokens (cooked values of strings) in the same order: only comments and spaces are gone
      assert.deepEqual(tokens(slimmed), tokens(src), file);
      assert.ok(!/[^\x20-\x7e\n\t]/.test(slimmed), `${file}: only ASCII`);
      acorn.parse(slimmed, { ...parse, onComment: () => assert.fail(`${file}: a comment is left`) });

      // The userscript: only comments are removed (script hosts do not accept minified code).
      // Every line of code is as it is written, with its indentation
      const readable = slim(src, { file, readable: true });
      assert.deepEqual(tokens(readable), tokens(src), file + ' (readable)');
      acorn.parse(readable, { ...parse, onComment: () => assert.fail(`${file}: a comment is left (readable)`) });

      // every line is a line of the source, in the same order and with the same indentation,
      // that at most lost a comment
      const indent = line => line.match(/^\s*/)[0];
      const code = line => line.replace(/\/\*.*?\*\//g, ' ').trim().replace(/\s+/g, ' ');
      const sourceLines = src.split('\n');
      let at = 0;
      const changed = readable.split('\n').filter(line => {
         if (!line.trim()) return false;
         const found = sourceLines.findIndex((sourceLine, idx) => idx >= at
            && indent(sourceLine) === indent(line) && code(sourceLine).startsWith(code(line)));
         if (found === -1) return true;
         at = found + 1;
         return false;
      });
      assert.deepEqual(changed, [], `${file}: lines that are not in the source`);
      assert.ok(!/\n{3,}/.test(readable), `${file}: empty lines in a row`);
   }
});

test('the plugin without its description for the settings page still registers and runs', async () => {
   for (const file of plugins) {
      const
         src = await readText('plugins/' + file),
         run = code => {
            const window = { nova_plugins: [] };
            vm.runInNewContext(code, { window }, { filename: file });
            return window.nova_plugins[0];
         },
         full = run(src),
         runtime = run(slim(src, { file, runtimeOnly: true }));

      assert.deepEqual(Object.keys(runtime), Object.keys(full).filter(key => RUNTIME_KEYS.includes(key)), file);
      for (const key of Object.keys(runtime)) {
         if (typeof full[key] != 'function') assert.deepEqual(runtime[key], full[key], `${file}: ${key}`);
         else assert.equal(typeof runtime[key], 'function', `${file}: ${key}`);
      }
      assert.equal(typeof runtime._runtime, 'function', file);
   }

   // the settings page gets the rest
   const meta = pluginsMeta(await Promise.all(plugins.map(async file => ({ file, src: await readText('plugins/' + file) }))));
   assert.equal(meta.length, plugins.length);
   assert.ok(meta.every(plugin => plugin.id && plugin.title && plugin.desc && plugin.section && !('_runtime' in plugin)));
});

test('locales are valid and have the messages the manifest needs', async () => {
   const
      locales = await readdir(path.join(ROOT, '_locales')),
      needed = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map(match => match[1]);

   assert.ok(locales.includes(manifest.default_locale));
   assert.ok(needed.length);

   for (const locale of locales) {
      const messages = await readJson(`_locales/${locale}/messages.json`);
      for (const [key, value] of Object.entries(messages)) {
         assert.equal(typeof value.message, 'string', `${locale}: ${key}`);
      }
      if (locale == manifest.default_locale) {
         needed.forEach(key => assert.ok(messages[key], `${locale}: no message "${key}"`));
      }
   }
});

test('"What\'s new" of the settings page names plugins that exist', async () => {
   const [list] = (await readText('js/optionsBilder.js')).match(/const NEWS = \{[\s\S]*?\n\};/);
   const news = vm.runInNewContext(`${list}\nNEWS;`);
   const ids = pluginsMeta(await Promise.all(plugins.map(async file => ({ file, src: await readText('plugins/' + file) })))).map(plugin => plugin.id);
   for (const id of [...Object.keys(news.added), ...Object.keys(news.changed)]) assert.ok(ids.includes(id), id);
});
