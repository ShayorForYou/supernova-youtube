// Who has to install a new version by hand and is told about it (js/libs/update-check.js)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../../scripts/build.mjs';

const source = await readFile(path.join(ROOT, 'js/libs/update-check.js'), 'utf8');

function isManualInstall({ scheme, userAgent, update_url }) {
   const browser = {
      runtime: {
         getManifest: () => ({ version: '1.0', homepage_url: 'https://github.com/owner/repo', update_url }),
         getURL: file => `${scheme}://id/${file}`,
      },
   };
   return vm.runInNewContext(source + '\nUpdateCheck.isManualInstall', { browser, navigator: { userAgent }, URL });
}

test('the reminder about a new version is only where the browser does not update the extension', () => {
   const
      chrome = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
      firefox = 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
      ladybird = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Ladybird/1.0 Chrome/146.0.0.0 Safari/537.36';
   assert.equal(isManualInstall({ scheme: 'chrome-extension', userAgent: chrome }), true);
   assert.equal(isManualInstall({ scheme: 'chrome-extension', userAgent: chrome, update_url: 'https://store.example' }), false);
   assert.equal(isManualInstall({ scheme: 'moz-extension', userAgent: firefox }), false);
   assert.equal(isManualInstall({ scheme: 'moz-extension', userAgent: ladybird }), true);
});
