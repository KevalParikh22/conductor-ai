import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { contractNames, missingContract, exportNames } = await import('../src/gates.js');

test('contract names omit built-in prototype methods', () => {
  assert.deepEqual(contractNames('`toISOString()` `slice()` `json()` `get()`'), []);
});

test('package imports satisfy contract names but relative imports do not', () => {
  const { dir } = makeRepo({ files: {
    'src/a.js': "import { getCookie } from 'hono/cookie';\nimport { a as aliasCookie } from 'x';\nimport defaultCookie from 'x';\nconst { requiredCookie } = require('x');\nimport { relativeCookie } from './local.js';\n",
  } });
  assert.deepEqual(missingContract(dir, '`getCookie()` `aliasCookie()` `defaultCookie()` `requiredCookie()` `relativeCookie()`'), ['relativeCookie']);
});

test('export names skip async and function keywords and JavaScript keywords', () => {
  assert.deepEqual(exportNames('The module exports `async cleanup`; exports `function recover`; exports `class Cart`; exports `default`'), ['cleanup', 'recover', 'Cart']);
});

test('a genuinely missing contract name remains reported', () => {
  const { dir } = makeRepo({ files: { 'src/a.js': 'export const present = () => {};\n' } });
  assert.deepEqual(missingContract(dir, '`makeThing()`'), ['makeThing']);
});
