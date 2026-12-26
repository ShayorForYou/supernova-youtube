// NOVA.searchInObjectBy.key (plugins/NOVA.js): the method alone, taken from the source
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { ROOT } from '../../scripts/build.mjs';

const src = (await readFile(path.join(ROOT, 'plugins/NOVA.js'), 'utf8')).replaceAll('\r\n', '\n');

let property;
(function find(node) {
   if (!node || typeof node.type != 'string' || property) return;
   if (node.type == 'Property' && node.key?.name == 'searchInObjectBy') return property = src.slice(node.start, node.end);
   Object.values(node).forEach(child => Array.isArray(child) ? child.forEach(find) : (child && typeof child == 'object') && find(child));
})(acorn.parse(src, { ecmaVersion: 'latest' }));

const { key: search } = vm.runInNewContext(`({ ${property} }).searchInObjectBy`, {
   required: () => { throw new Error('required'); },
});

test('searchInObjectBy.key skips null values of the page data', () => {
   const obj = {
      empty: null,
      response: { list: [null, { inner: { empty: null } }], empty: null },
      owner: { channelId: 'UC123' },
   };
   assert.equal(search({ obj, key: 'channelId' })?.data, 'UC123');
   assert.equal(search({ obj, key: 'absent' }), undefined);
});

test('searchInObjectBy.key skips objects without a constructor', () => {
   const obj = { bare: Object.create(null), odd: { constructor: null }, owner: { channelId: 'UC123' } };
   assert.equal(search({ obj, key: 'channelId' })?.data, 'UC123');
});
