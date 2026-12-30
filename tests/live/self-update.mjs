// To try the self-update by hand, with the real window with folders and without a release on GitHub.
//   npm run build && node tests/live/self-update.mjs
// Makes dist/update-test: a copy of the built extension that finds two new versions, one after the other.
// They are inside the copy itself (test-release/) instead of GitHub. The rest works as in the real one.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';

const
   ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'),
   OUT = path.join(ROOT, 'dist/update-test'),
   { version } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')),
   built = unzipSync(await readFile(path.join(ROOT, `dist/supernova-youtube-v${version}.zip`))),
   text = file => Buffer.from(built[file]).toString();

function replace(source, from, to) {
   if (source.split(from).length != 2) throw new Error('expected once: ' + from);
   return source.replace(from, () => to);
}

const LATEST = "browser.runtime.getURL('/test-release/latest.json')";
const patched = {
   'js/libs/update-check.js': replace(replace(replace(text('js/libs/update-check.js'),
      '`${API_URL}/${path}`', LATEST),
      '`${PAGES_URL}/latest.json`', LATEST),
      "manifest.homepage_url + '/releases/latest/download/supernova-youtube.zip'", "browser.runtime.getURL('/test-release/supernova-youtube.zip')"),
   'js/libs/self-update.js': replace(replace(text('js/libs/self-update.js'),
      '`https://api.github.com/repos/${owner}/${repo}/releases/latest`', LATEST),
      '`https://${owner.toLowerCase()}.github.io/${repo}/${name}`', "browser.runtime.getURL('/test-release/' + name)"),
};

/** Files of the extension with this version. "next" is the release it finds, by default itself: the last one */
function makeExtension(version, next = { version }) {
   const name = `supernova-youtube-v${next.version}.zip`, files = { ...built };
   for (const [file, content] of Object.entries(patched)) files[file] = Buffer.from(content);
   files['manifest.json'] = Buffer.from(JSON.stringify({
      ...JSON.parse(text('manifest.json')), name: 'Supernova UPDATE TEST', version,
   }, null, 3));
   files['test-release/latest.json'] = Buffer.from(JSON.stringify({
      version: next.version, // the file of GitHub Pages, the rest is the answer of the API
      tag_name: 'v' + next.version,
      body: `**New**\n- Something new in ${next.version}\n- One more thing\n\n**Fixed**\n- A bug that was there before`,
      assets: next.zip ? [{ name, digest: 'sha256:' + createHash('sha256').update(next.zip).digest('hex') }] : [],
   }));
   if (next.zip) files['test-release/' + name] = files['test-release/supernova-youtube.zip'] = next.zip;
   return files;
}

const
   [second, first] = [version + '.2', version + '.1'],
   secondZip = zipSync(makeExtension(second)),
   firstZip = zipSync(makeExtension(first, { version: second, zip: secondZip })),
   files = makeExtension(version, { version: first, zip: firstZip });

await rm(OUT, { recursive: true, force: true });
for (const [file, content] of Object.entries(files)) {
   await mkdir(path.dirname(path.join(OUT, file)), { recursive: true });
   await writeFile(path.join(OUT, file), content);
}
console.log(`${OUT}\n  ${version} => ${first} => ${second}`);
