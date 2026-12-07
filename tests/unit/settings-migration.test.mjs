import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { ROOT } from '../../scripts/build.mjs';

const code = await readFile(path.join(ROOT, 'js/libs/settings-migration.js'), 'utf8');
const SettingsMigration = vm.runInNewContext(code + '\n;SettingsMigration');
const plain = value => JSON.parse(JSON.stringify(value));

test('renames an outdated key', () => {
   const { settings, renamed } = SettingsMigration.apply({ 'custom-api-key': 'abc', 'video-rate': true });
   assert.deepEqual(plain(settings), { 'video-rate': true, 'user-api-key': 'abc' });
   assert.deepEqual(plain(renamed), [['custom-api-key', 'user-api-key']]);
});

test('follows a chain of renames', () => {
   assert.equal(SettingsMigration.resolveKey('comments-sidebar-position-exchange'), 'move-to-sidebar');
   assert.equal(SettingsMigration.resolveKey('thumbnails_title_normalize_show_full'), 'thumbs-title-show-full');
});

test('a value under the current name wins over the outdated one', () => {
   const { settings } = SettingsMigration.apply({ 'volume-wheel': false, 'video-volume': true });
   assert.deepEqual(plain(settings), { 'video-volume': true });
});

test('keeps unknown keys and does not change the source', () => {
   const source = { 'something': 1, 'rate-wheel': true };
   const { settings } = SettingsMigration.apply(source);
   assert.deepEqual(plain(settings), { 'something': 1, 'video-rate': true });
   assert.deepEqual(source, { 'something': 1, 'rate-wheel': true });
});

test('survives broken input', () => {
   for (const input of [undefined, null, 'text', 5]) {
      assert.deepEqual(plain(SettingsMigration.apply(input)), { settings: {}, renamed: [] });
   }
});

test('the table has no loops and no key renamed to itself', () => {
   for (const key of Object.keys(SettingsMigration.keyRenames)) {
      assert.notEqual(SettingsMigration.keyRenames[key], key);
      assert.equal(typeof SettingsMigration.resolveKey(key), 'string'); // would hang or throw on a loop
   }
});
