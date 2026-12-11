// NOVA.waitUntil (plugins/NOVA.js): the method alone, taken from the source
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, test } from 'node:test';
import vm from 'node:vm';
import * as acorn from 'acorn';
import { ROOT } from '../../scripts/build.mjs';

const src = (await readFile(path.join(ROOT, 'plugins/NOVA.js'), 'utf8')).replaceAll('\r\n', '\n');

let method;
(function find(node) {
   if (!node || typeof node.type != 'string' || method) return;
   if (node.type == 'Property' && node.key?.name == 'waitUntil') return method = src.slice(node.start, node.end);
   Object.values(node).forEach(child => Array.isArray(child) ? child.forEach(find) : (child && typeof child == 'object') && find(child));
})(acorn.parse(src, { ecmaVersion: 'latest' }));

const errors = [];
// the checks that never end (no time limit) are stopped after the tests: else the process does not exit
let stopped = false;
after(() => stopped = true);
const waitUntil = vm.runInNewContext(`({ ${method} }).waitUntil`, {
   setTimeout: (fn, ms) => !stopped && setTimeout(fn, ms),
   Promise, Date, Error, Number,
   console: { error: (...args) => errors.push(args.join(' ')) },
   required: () => { throw new Error('required'); },
});

// settles within "ms", or "pending"
const settle = (promise, ms) => Promise.race([
   promise.then(value => ({ value }), error => ({ error: error.message })),
   new Promise(resolve => setTimeout(() => resolve('pending'), ms)),
]);

test('waitUntil resolves with the first truthy value', async () => {
   let calls = 0;
   const values = [undefined, null, false, 0, '', NaN, 'found'];
   // the time limits are wide: a busy machine runs timers late, and a result ends the wait at once
   assert.deepEqual(await settle(waitUntil(() => values[calls++], 5), 5000), { value: 'found' });
   assert.equal(calls, values.length);

   const list = [1, 2];
   assert.deepEqual(await settle(waitUntil(() => list.length && list, 5), 5000), { value: list });
});

test('waitUntil keeps waiting while the value is falsy (an empty list, false)', async () => {
   assert.equal(await settle(waitUntil(() => [].length, 5), 100), 'pending');
   assert.equal(await settle(waitUntil(() => false, 5), 100), 'pending');
});

test('waitUntil has no time limit by default, and rejects after "destroy_after" seconds when it is given', async () => {
   let calls = 0;
   const unlimited = waitUntil(() => { calls++; }, 5);
   assert.equal(await settle(unlimited, 300), 'pending');
   assert.ok(calls >= 3, 'still checking: ' + calls);

   const limited = await settle(waitUntil(() => false, 10, 0.1), 5000);
   assert.deepEqual(limited, { error: 'Timeout reached' });
});

test('waitUntil rejects when the condition throws, and checks its arguments', async () => {
   assert.deepEqual(await settle(waitUntil(() => { throw new Error('broken'); }, 5), 100), { error: 'broken' });

   assert.ok((await settle(waitUntil('not a function'), 100)).error);
   assert.ok((await settle(waitUntil(() => true, Infinity), 100)).error);
   assert.ok((await settle(waitUntil(() => true, 5, -1), 100)).error);
   assert.equal(errors.length, 3);
});
