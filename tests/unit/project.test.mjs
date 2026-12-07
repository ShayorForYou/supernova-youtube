import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT, buildManifest, getPluginList, mainWorldScripts } from '../../scripts/build.mjs';

const
   // a checkout on Windows may have CRLF
   readText = async file => (await readFile(path.join(ROOT, file), 'utf8')).replaceAll('\r\n', '\n'),
   readJson = async file => JSON.parse(await readText(file)),
   plugins = await getPluginList(),
   manifest = await readJson('manifest.json'),
   pkg = await readJson('package.json');

test('manifest.json is in sync with package.json and the plugin list ("npm run sync")', async () => {
   assert.equal(await readText('manifest.json'), await buildManifest());
   assert.equal(manifest.version, pkg.version);
   assert.equal(manifest.manifest_version, 3);
   assert.deepEqual(manifest.content_scripts.find(script => script.world == 'MAIN').js, mainWorldScripts(plugins));
});

test('every file of the manifest exists', async () => {
   const files = [
      manifest.background.service_worker,
      manifest.action.default_popup,
      manifest.options_ui.page,
      ...Object.values(manifest.icons),
      ...manifest.content_scripts.flatMap(script => script.js),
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
