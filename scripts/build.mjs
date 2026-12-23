// Builds everything that can be installed:
//   dist/extension/                        unpacked extension ("Load unpacked")
//   dist/supernova-youtube-v*.zip          the same, zipped
//   dist/firefox/                          the extension for Firefox ("Load Temporary Add-on")
//   dist/supernova-youtube-firefox-v*.zip  the same, zipped
//   dist/supernova.user.js                 userscript (Tampermonkey, Violentmonkey)
//   dist/pages/                            settings page of the userscript (GitHub Pages)
//
// "--sync-only" only updates manifest.json (version) and js/plugins-index.js (plugin list), and builds nothing.

import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { pluginsMeta, slim } from './slim.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
// the address written in html/options.html
const DEFAULT_HOMEPAGE = 'https://github.com/ShayorForYou/supernova-youtube';

// a checkout on Windows may have CRLF (git "core.autocrlf"): the build works with LF
const read = async file => (await readFile(path.join(ROOT, file), 'utf8')).replaceAll('\r\n', '\n');
const readJSON = async file => JSON.parse(await read(file));

/** List of plugins from js/plugins.js. The only place where it is defined. */
export async function getPluginList() {
   const { list } = vm.runInNewContext(await read('js/plugins.js') + '\n;Plugins;');
   const missing = list.filter(plugin => !existsSync(path.join(ROOT, 'plugins', plugin)));
   if (missing.length) throw new Error('plugins from js/plugins.js not found: ' + missing.join(', '));
   if (new Set(list).size !== list.length) throw new Error('duplicates in the plugin list of js/plugins.js');
   return [...list];
}

/** Version, repository and addresses derived from them. */
export async function getBuildInfo() {
   const pkg = await readJSON('package.json');
   // on CI the repository where the build runs
   const repo = process.env.GITHUB_REPOSITORY || pkg.repository.replace(/^github:/, '');
   const [owner, name] = repo.split('/');
   if (!owner || !name) throw new Error(`invalid repository "${repo}"`);

   const settingsPage = process.env.NOVA_SETTINGS_PAGE || `https://${owner.toLowerCase()}.github.io/${name}/`;
   if (!settingsPage.endsWith('/')) throw new Error('NOVA_SETTINGS_PAGE must end with "/"');

   return {
      version: pkg.version,
      repo,
      homepage: `https://github.com/${repo}`,
      issuesUrl: `https://github.com/${repo}/issues/new`,
      settingsPage,
      // the id of the extension in Firefox. Must never change: an update with another id is another extension
      firefoxId: `${name}@${owner}`.toLowerCase(),
   };
}

/** Scripts of the page (MAIN world): before and after the plugins. */
const PAGE_HEAD = ['js/plugins-container.js', 'plugins/NOVA.js'];
const PAGE_TAIL = ['js/plugins.js', 'js/main.js'];

/** All scripts that can be loaded into the page, in order of loading. */
export const mainWorldScripts = plugins => [
   ...PAGE_HEAD,
   ...plugins.map(plugin => 'plugins/' + plugin),
   ...PAGE_TAIL,
];

/** Read by the service worker (js/background.js): it loads into the page only the plugins that are enabled. */
export const PAGE_SCRIPTS_INDEX = 'js/plugins-index.js';

export async function buildPageScriptsIndex() {
   const plugins = await getPluginList();
   const meta = pluginsMeta(await Promise.all(plugins.map(async file => ({ file, src: await read('plugins/' + file) }))));
   const index = {
      head: PAGE_HEAD,
      tail: PAGE_TAIL,
      // id of the plugin (the name of its setting) => its file. In order of loading
      plugins: Object.fromEntries(meta.map((plugin, idx) => [plugin.id, 'plugins/' + plugins[idx]])),
   };
   if (Object.keys(index.plugins).length !== plugins.length) throw new Error('two plugins have the same id');

   return '// Made by "npm run sync" from js/plugins.js and the plugins. Do not edit\n'
      + '// eslint-disable-next-line no-unused-vars -- used by js/background.js\n'
      + `const PAGE_SCRIPTS = ${JSON.stringify(index, null, 3)};\n`;
}

export async function buildManifest() {
   const [manifest, info] = await Promise.all([readJSON('manifest.json'), getBuildInfo()]);
   // the scripts of the page are not listed here: the service worker registers them
   if (manifest.content_scripts.length !== 1 || manifest.content_scripts[0].world) {
      throw new Error('manifest.json: one content script is expected, the bridge in the isolated world');
   }

   manifest.version = info.version;
   manifest.homepage_url = info.homepage;
   manifest.permissions = ['storage', 'scripting'];
   // to load scripts into the same pages where the bridge runs
   manifest.host_permissions = manifest.content_scripts[0].matches;

   return JSON.stringify(manifest, null, 3) + '\n';
}

/** The scripts that js/background.js imports as a service worker. Firefox loads them from its manifest */
const BACKGROUND_SCRIPTS = [
   'js/libs/browser-support.js', 'js/libs/storage.js', 'js/libs/settings-migration.js', 'js/libs/update-check.js', PAGE_SCRIPTS_INDEX, 'js/background.js',
];
// "scripting" with "world: MAIN", which loads the plugins into the page, is in Firefox since 128.
// "data_collection_permissions", which the store of Firefox requires, since 140 (142 on Android)
const FIREFOX_MIN_VERSION = '140.0', FIREFOX_ANDROID_MIN_VERSION = '142.0';

/** The manifest of the Firefox build: the same extension with what Firefox asks for. */
export function buildFirefoxManifest(manifestText, info) {
   const manifest = JSON.parse(manifestText);

   delete manifest.minimum_chrome_version;
   manifest.background = { scripts: BACKGROUND_SCRIPTS };
   manifest.browser_specific_settings = {
      gecko: {
         id: info.firefoxId,
         strict_min_version: FIREFOX_MIN_VERSION,
         // nothing is collected: the settings stay in the browser
         data_collection_permissions: { required: ['none'] },
      },
      gecko_android: { strict_min_version: FIREFOX_ANDROID_MIN_VERSION },
   };

   return JSON.stringify(manifest, null, 3) + '\n';
}

async function listFiles(dir, base = dir) {
   const result = [];
   for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name.startsWith('-')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) result.push(...await listFiles(full, base));
      else result.push(path.relative(base, full).split(path.sep).join('/'));
   }
   return result.sort();
}

/** In the built extension the settings page gets the description of plugins from this file instead of loading the plugins. */
export const PLUGINS_META = 'js/plugins-meta.js';

/** Not for Firefox: there only the store updates an add-on, and it does not accept code that does it */
const SELF_UPDATE = 'js/libs/self-update.js';

async function buildExtension(manifestText, plugins, info) {
   const
      pageScripts = mainWorldScripts(plugins),
      // made here, not copied
      generated = { 'manifest.json': manifestText };

   // Loaded into YouTube pages: without comments and without what only the settings page needs (see scripts/slim.mjs)
   for (const file of pageScripts) {
      generated[file] = slim(await read(file), {
         file,
         runtimeOnly: file.startsWith('plugins/') && !PAGE_HEAD.includes(file),
      });
   }

   const meta = pluginsMeta(await Promise.all(plugins.map(async file => ({ file, src: await read('plugins/' + file) }))));
   generated[PLUGINS_META] = `window.nova_plugins = ${JSON.stringify(meta)};\n`;

   const optionsPage = 'html/options.html', listScript = '<script src="/js/plugins.js"></script>';
   const html = await read(optionsPage);
   if (html.split(listScript).length !== 2) throw new Error(`${optionsPage}: expected one ${listScript}`);
   generated[optionsPage] = html.replace(listScript, `<script src="/${PLUGINS_META}"></script>`);

   const files = ['LICENSE', ...Object.keys(generated)];
   for (const dir of ['_locales', 'css', 'html', 'icons', 'js']) {
      files.push(...(await listFiles(path.join(ROOT, dir)))
         .map(file => `${dir}/${file}`));
   }

   const fileList = [...new Set(files)].sort();

   const selfUpdateScript = `   <script src="/${SELF_UPDATE}"></script>\n`;
   if (html.split(selfUpdateScript).length !== 2) throw new Error(`${optionsPage}: expected one ${selfUpdateScript}`);
   const firefoxFiles = { [optionsPage]: generated[optionsPage].replace(selfUpdateScript, '') };

   // the same files for both browsers. Only the manifest and the self-update differ
   const pack = async (dirName, zipName, manifest, fileList, changed = {}) => {
      const outDir = path.join(DIST, dirName);
      const zipEntries = {};
      for (const file of fileList) {
         const content = (file == 'manifest.json') ? Buffer.from(manifest)
            : (file in changed) ? Buffer.from(changed[file])
            : (file in generated) ? Buffer.from(generated[file]) : await readFile(path.join(ROOT, file));
         await mkdir(path.dirname(path.join(outDir, file)), { recursive: true });
         await writeFile(path.join(outDir, file), content);
         // fixed date: the same input gives the same archive
         zipEntries[file] = [new Uint8Array(content), { mtime: new Date(2020, 0, 1) }];
      }
      await writeFile(path.join(DIST, zipName), zipSync(zipEntries, { level: 9 }));
      return zipName;
   };

   return {
      zipName: await pack('extension', `supernova-youtube-v${info.version}.zip`, manifestText, fileList),
      firefoxZipName: await pack('firefox', `supernova-youtube-firefox-v${info.version}.zip`, buildFirefoxManifest(manifestText, info),
         fileList.filter(file => file != SELF_UPDATE), firefoxFiles),
      count: fileList.length,
   };
}

async function buildUserscript(plugins, info) {
   const meta = (await read('Userscript/meta.js'))
      .replaceAll('{{version}}', info.version)
      .replaceAll('{{repo}}', info.repo)
      .replaceAll('{{homepage}}', info.homepage)
      .replaceAll('{{settingsPage}}', info.settingsPage);
   if (/\{\{\w+\}\}/.test(meta)) throw new Error('Userscript/meta.js has an unknown placeholder');

   // The script manager injects the whole text into every frame: without comments it is less than a half of the size.
   // Only comments are removed, the code is as it is written: script hosts (Greasy Fork) do not accept minified code.
   // The description of plugins stays: the settings page gets it from the installed script
   const part = async file => slim(await read(file), { file, readable: true });
   const body = [
      await part('Userscript/compatibility.js'),
      `const BUILD_INFO = ${JSON.stringify({ settingsPage: info.settingsPage, issuesUrl: info.issuesUrl })};\n`,
      await part('js/plugins-container.js'),
      await part('plugins/NOVA.js'),
      ...await Promise.all(plugins.map(plugin => part('plugins/' + plugin))),
      await part('js/libs/settings-migration.js'),
      await part('js/plugins.js'),
      await part('js/libs/settings-button.js'),
      await part('Userscript/user.js'),
   ].join(';\n');

   // script managers wrap the script into a function (it has "return" at the top level)
   new vm.Script(`(function () {${body}\n})`, { filename: 'supernova.user.js' });

   await writeFile(path.join(DIST, 'supernova.user.js'), meta + body);
   // only the header. Script managers read it to check for an update
   await writeFile(path.join(DIST, 'supernova.meta.js'), meta);
}

async function buildSettingsPage(info) {
   const outDir = path.join(DIST, 'pages');
   for (const dir of ['css', 'icons']) {
      await cp(path.join(ROOT, dir), path.join(outDir, dir), { recursive: true });
   }
   await mkdir(path.join(outDir, 'js'), { recursive: true });
   for (const file of ['js/libs/localization.js', 'js/libs/options.js', 'js/libs/settings-migration.js', 'js/optionsBilder.js', 'Userscript/settings-page.js']) {
      await cp(path.join(ROOT, file), path.join(outDir, 'js', path.basename(file)));
   }

   // all locales in one file
   const locales = {};
   for (const lang of (await readdir(path.join(ROOT, '_locales'))).sort()) {
      const messages = await readJSON(`_locales/${lang}/messages.json`);
      locales[lang] = Object.fromEntries(Object.entries(messages).map(([key, { message }]) => [key, message]));
   }
   await writeFile(path.join(outDir, 'js', 'locales.js'), `const NOVA_LOCALES = ${JSON.stringify(locales)};\n`);

   // the page is made from the options page of the extension
   let html = await read('html/options.html');
   const replaceOnce = (pattern, to) => {
      if ((html.match(new RegExp(pattern, 'g')) || []).length !== 1) {
         throw new Error(`html/options.html: expected one occurrence of ${pattern}`);
      }
      html = html.replace(pattern, to);
   };
   // scripts of the extension => scripts of the page
   replaceOnce(/ *<!-- libs -->[\s\S]*?<\/head>/, [
      '   <script src="./js/locales.js"></script>',
      '   <script src="./js/settings-migration.js"></script>',
      '   <script src="./js/settings-page.js"></script>',
      '   <script src="./js/localization.js"></script>',
      '   <script src="./js/options.js"></script>',
      '   <script src="./js/optionsBilder.js"></script>',
      '</head>',
   ].join('\n'));
   html = html
      .replaceAll('href="/', 'href="./')
      .replaceAll('src="/', 'src="./')
      // links to the repository of this build (the extension sets them from manifest.json)
      .replaceAll(DEFAULT_HOMEPAGE + '/issues/new', info.issuesUrl)
      .replaceAll(`href="${DEFAULT_HOMEPAGE}"`, `href="${info.homepage}"`);
   if (/(href|src)="\//.test(html)) throw new Error('settings page has a link from the site root');

   await writeFile(path.join(outDir, 'index.html'), html);
   await writeFile(path.join(outDir, '.nojekyll'), '');
}

async function main() {
   const syncOnly = process.argv.includes('--sync-only');
   const [manifestText, indexText, plugins, info] = await Promise.all([buildManifest(), buildPageScriptsIndex(), getPluginList(), getBuildInfo()]);

   // these files in the repository are kept ready to "Load unpacked"
   for (const [file, text] of [['manifest.json', manifestText], [PAGE_SCRIPTS_INDEX, indexText]]) {
      if (existsSync(path.join(ROOT, file)) && await read(file) === text) continue;
      await writeFile(path.join(ROOT, file), text);
      console.log(file + ' updated');
   }
   if (syncOnly) return;

   await rm(DIST, { recursive: true, force: true });
   await mkdir(DIST, { recursive: true });

   const { zipName, firefoxZipName, count } = await buildExtension(manifestText, plugins, info);
   await buildUserscript(plugins, info);
   await buildSettingsPage(info);

   console.log(`v${info.version}, ${plugins.length} plugins, repository ${info.repo}`);
   console.log(`  dist/extension/ (${count} files)`);
   console.log(`  dist/${zipName}`);
   console.log(`  dist/firefox/, dist/${firefoxZipName}`);
   console.log('  dist/supernova.user.js');
   console.log(`  dist/pages/ => ${info.settingsPage}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
   await main();
}
