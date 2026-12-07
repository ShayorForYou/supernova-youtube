// Builds everything that can be installed:
//   dist/extension/                        unpacked extension ("Load unpacked")
//   dist/supernova-youtube-v*.zip     the same, zipped
//   dist/supernova.user.js                 userscript (Tampermonkey, Violentmonkey)
//   dist/pages/                            settings page of the userscript (GitHub Pages)
//
// "--sync-only" only updates manifest.json (version, plugin list) and builds nothing.

import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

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
   };
}

/** Scripts of the page (MAIN world), in order of loading. */
export const mainWorldScripts = plugins => [
   'js/plugins-container.js',
   'plugins/NOVA.js',
   ...plugins.map(plugin => 'plugins/' + plugin),
   'js/plugins.js',
   'js/main.js',
];

export async function buildManifest() {
   const [manifest, plugins, info] = await Promise.all([readJSON('manifest.json'), getPluginList(), getBuildInfo()]);
   const mainWorld = manifest.content_scripts.find(script => script.world == 'MAIN');
   if (!mainWorld) throw new Error('manifest.json has no content script with "world": "MAIN"');

   manifest.version = info.version;
   manifest.homepage_url = info.homepage;
   mainWorld.js = mainWorldScripts(plugins);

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

async function buildExtension(manifestText, plugins, info) {
   const files = ['LICENSE', 'manifest.json'];
   for (const dir of ['_locales', 'css', 'html', 'icons', 'js']) {
      files.push(...(await listFiles(path.join(ROOT, dir))).map(file => `${dir}/${file}`));
   }
   // only the plugins that are loaded
   files.push(...mainWorldScripts(plugins).filter(file => file.startsWith('plugins/')));

   const outDir = path.join(DIST, 'extension');
   const zipEntries = {};
   for (const file of [...new Set(files)].sort()) {
      const content = (file == 'manifest.json') ? Buffer.from(manifestText) : await readFile(path.join(ROOT, file));
      await mkdir(path.dirname(path.join(outDir, file)), { recursive: true });
      await writeFile(path.join(outDir, file), content);
      // fixed date: the same input gives the same archive
      zipEntries[file] = [new Uint8Array(content), { mtime: new Date(2020, 0, 1) }];
   }

   const zipName = `supernova-youtube-v${info.version}.zip`;
   await writeFile(path.join(DIST, zipName), zipSync(zipEntries, { level: 9 }));
   return { zipName, count: Object.keys(zipEntries).length };
}

async function buildUserscript(plugins, info) {
   const meta = (await read('Userscript/meta.js'))
      .replaceAll('{{version}}', info.version)
      .replaceAll('{{repo}}', info.repo)
      .replaceAll('{{homepage}}', info.homepage)
      .replaceAll('{{settingsPage}}', info.settingsPage);
   if (/\{\{\w+\}\}/.test(meta)) throw new Error('Userscript/meta.js has an unknown placeholder');

   const body = [
      await read('Userscript/compatibility.js'),
      `const BUILD_INFO = ${JSON.stringify({ settingsPage: info.settingsPage, issuesUrl: info.issuesUrl })};`,
      await read('js/plugins-container.js'),
      await read('plugins/NOVA.js'),
      ...await Promise.all(plugins.map(plugin => read('plugins/' + plugin))),
      await read('js/libs/settings-migration.js'),
      await read('js/plugins.js'),
      await read('Userscript/user.js'),
   ].join('\n');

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
   for (const file of ['js/libs/localization.js', 'js/libs/options.js', 'js/optionsBilder.js', 'Userscript/settings-page.js']) {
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
      '   <script src="./js/settings-page.js"></script>',
      '   <script src="./js/localization.js"></script>',
      '   <script src="./js/options.js"></script>',
      '   <script src="./js/optionsBilder.js"></script>',
      '</head>',
   ].join('\n'));
   // import/export is in the menu of the script manager
   replaceOnce(/ *<fieldset>\s*<legend>__MSG_opt_legend_settings_transfer__[\s\S]*?<\/fieldset>\n/, [
      '                  <div class="between">',
      '                     <label for="disable_setting_button"',
      '                        tooltip="__MSG_opt_userscript_disable_setting_button_tooltip__">__MSG_opt_userscript_disable_setting_button__</label>',
      '                     <input type="checkbox" name="disable_setting_button" id="disable_setting_button" />',
      '                  </div>',
      '',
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
   const [manifestText, plugins, info] = await Promise.all([buildManifest(), getPluginList(), getBuildInfo()]);

   // manifest.json in the repository is kept ready to "Load unpacked"
   if (await read('manifest.json') !== manifestText) {
      await writeFile(path.join(ROOT, 'manifest.json'), manifestText);
      console.log('manifest.json updated');
   }
   if (syncOnly) return;

   await rm(DIST, { recursive: true, force: true });
   await mkdir(DIST, { recursive: true });

   const { zipName, count } = await buildExtension(manifestText, plugins, info);
   await buildUserscript(plugins, info);
   await buildSettingsPage(info);

   console.log(`v${info.version}, ${plugins.length} plugins, repository ${info.repo}`);
   console.log(`  dist/extension/ (${count} files)`);
   console.log(`  dist/${zipName}`);
   console.log('  dist/supernova.user.js');
   console.log(`  dist/pages/ => ${info.settingsPage}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
   await main();
}
