/* global document, location, window -- used in functions that run in the browser */
// Runs the built extension on the real YouTube and reports what breaks.
// Needs network. It is not a part of CI: YouTube changes without notice and may block automated browsers.
//
//   npm run test:live                                  all plugins on all pages
//   npm run test:live -- --only=video-rate,video-volume
//   npm run test:live -- --pages=watch,home --headed --wait=15
//   npm run test:live -- --browser="/Applications/Brave Browser.app/Contents/MacOS/Brave Browser"   in another browser

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, enablePlugins, launchWithExtension, watchPage } from '../helpers/browser.mjs';

const args = Object.fromEntries(process.argv.slice(2).map(arg => {
   const [key, value = 'true'] = arg.replace(/^--/, '').split('=');
   return [key, value];
}));

const PAGES = {
   home: 'https://www.youtube.com/',
   results: 'https://www.youtube.com/results?search_query=big+buck+bunny',
   watch: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
   channel: 'https://www.youtube.com/@BlenderOfficial/videos',
   playlist: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ&list=PLbpi6ZahtOH6Blw3RGYpWkSByi_T7Rygb',
   embed: 'https://www.youtube.com/embed/aqz-KE-bpKQ',
};

const
   only = args.only ? args.only.split(',') : [],
   pageNames = args.pages ? args.pages.split(',') : Object.keys(PAGES),
   waitSec = +args.wait || 10,
   outDir = path.join(ROOT, 'test-results', 'live');

await mkdir(outDir, { recursive: true });

const browser = await launchWithExtension({
   headless: !args.headed,
   audit: Boolean(args.audit),
   executablePath: (args.browser && args.browser != 'true') ? args.browser : undefined,
});
const report = { options: {}, pages: {} };
let failed = false;

try {
   // 1. options page
   const options = await browser.context.newPage();
   const optionsLog = watchPage(options);
   await options.goto(browser.optionsUrl);
   const allPlugins = await enablePlugins(options, only);
   const settings = (await browser.getSettings()) || {};
   const enabled = allPlugins.filter(id => settings[id]);
   report.options = { plugins: allPlugins.length, enabled: enabled.length, ...optionsLog };
   console.log(`options page: ${allPlugins.length} plugins, enabled ${enabled.length}, settings keys ${Object.keys(settings).length}`);
   printLog(optionsLog);
   await options.close();

   // 2. YouTube
   for (const name of pageNames) {
      if (!PAGES[name]) throw new Error(`unknown page "${name}". Known: ${Object.keys(PAGES).join(', ')}`);

      const page = await browser.context.newPage();
      const log = watchPage(page);
      await page.goto(PAGES[name], { waitUntil: 'domcontentloaded', timeout: 60_000 });
      await page.waitForTimeout(waitSec * 1000);

      const state = await page.evaluate(() => ({
         url: location.href,
         title: document.title,
         // eslint-disable-next-line no-undef -- globals of the page
         core: typeof NOVA, currentPage: typeof NOVA === 'object' ? NOVA.currentPage : null,
         registered: window.nova_plugins?.length,
         started: window.nova_plugins?.filter(plugin => plugin.was_init).map(plugin => plugin.id),
         video: (video => video && { readyState: video.readyState, paused: video.paused, time: video.currentTime })(document.querySelector('video')),
      })).catch(err => ({ error: err.message }));

      // only what the extension reports
      const own = log.errors.filter(({ text, url }) =>
         url.startsWith('chrome-extension://') || text.includes('chrome-extension://') || /PLUGIN|[Pp]lugin|NOVA|nova/.test(text));

      await page.screenshot({ path: path.join(outDir, name + '.png') }).catch(() => { });
      report.pages[name] = { ...state, errors: own, otherErrors: log.errors.length - own.length, dialogs: log.dialogs };

      console.log(`\n[${name}] ${state.url}\n  "${state.title}" page=${state.currentPage} core=${state.core}`
         + ` registered=${state.registered} started=${state.started?.length} video=${JSON.stringify(state.video)}`);
      printLog({ errors: own, dialogs: log.dialogs });

      if (args.audit) {
         const audit = await page.evaluate(() => ({
            waits: window.__nova_audit.waits.filter(wait => !wait.resolved).map(({ plugin, fn, selector }) => ({ plugin, fn, selector })),
            css: window.__nova_audit.deadCss(),
         })).catch(err => ({ waits: [], css: [], error: err.message }));
         report.pages[name].audit = audit;

         const byPlugin = {};
         audit.waits.forEach(({ plugin, selector }) => (byPlugin[plugin] ||= { waits: [], css: [] }).waits.push(selector));
         audit.css.forEach(({ plugin, selector }) => (byPlugin[plugin] ||= { waits: [], css: [] }).css.push(selector));
         console.log(`  AUDIT: elements not found ${audit.waits.length}, css without target ${audit.css.length}`);
         Object.entries(byPlugin).sort().forEach(([plugin, { waits, css }]) => {
            [...new Set(waits)].forEach(selector => console.log(`    ${plugin}  WAIT  ${selector}`));
            [...new Set(css)].forEach(selector => console.log(`    ${plugin}  CSS   ${selector}`));
         });
      }

      // only the enabled plugins are loaded into the page
      if (state.core !== 'object' || state.registered !== enabled.length || own.length || log.dialogs.length) failed = true;
      await page.close();
   }
} finally {
   await writeFile(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
   await browser.close();
}

console.log(`\nreport and screenshots: ${path.relative(ROOT, outDir)}/`);
console.log(failed ? 'RESULT: problems found' : 'RESULT: no errors');
process.exitCode = failed ? 1 : 0;

function printLog({ errors = [], dialogs = [] }) {
   dialogs.forEach(dialog => console.log('  DIALOG', dialog.replaceAll('\n', ' | ')));
   errors.forEach(({ text, url }) => console.log('  ERROR', text.replaceAll('\n', ' | ').slice(0, 400), url ? `(${url.split('/').slice(-2).join('/')})` : ''));
}
