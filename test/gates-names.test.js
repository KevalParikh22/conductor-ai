import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isolateHome, makeRepo } from './helpers.js';

isolateHome();
const { contractNames, missingContract, exportNames } = await import('../src/gates.js');

test('contract names omit camelCase methods of built-in value types', () => {
  assert.deepEqual(contractNames('`toISOString()` `padStart()` `getTime()` `toFixed()` `searchParams.toString()` `arrayBuffer()`'), []);
  assert.deepEqual(contractNames(''), []);
});

test('package imports satisfy contract names but relative imports do not', () => {
  const { dir } = makeRepo({ files: {
    'src/a.js': [
      "import './side-effect.js'",
      "// comment from 'x'",
      "import { getCookie } from 'hono/cookie';",
      "import { a as aliasCookie, } from 'x';",
      "import defaultCookie, { b as comboCookie } from 'x';",
      "const { requiredCookie, c: reqAlias, reqDefault = null } = require('x');",
      "import { relativeCookie } from './local.js';",
      "import { parentCookie } from '../up.js';",
      "const { absCookie } = require('/abs/path.js');",
    ].join('\n'),
  } });
  assert.deepEqual(
    missingContract(dir, '`getCookie()` `aliasCookie()` `defaultCookie()` `comboCookie()` `requiredCookie()` `reqAlias()` `reqDefault()` `relativeCookie()` `parentCookie()` `absCookie()`'),
    ['relativeCookie', 'parentCookie', 'absCookie'],
  );
});

test('export names skip async and function keywords and JavaScript keywords', () => {
  assert.deepEqual(
    exportNames('The module exports `async cleanup`; exports `function recover`; exports `async function runTask()`; exports `class Cart`; exports `default`'),
    ['cleanup', 'recover', 'runTask', 'Cart'],
  );
  const kws = ['async', 'await', 'function', 'default', 'class', 'const', 'let', 'var', 'new', 'return', 'export', 'import'];
  assert.deepEqual(exportNames(kws.map((k) => `exports \`${k}\``).join('; ')), []);
  assert.deepEqual(exportNames(''), []);
});

test('a genuinely missing contract name remains reported', () => {
  const { dir } = makeRepo({ files: { 'src/a.js': 'export const present = () => {};\n' } });
  assert.deepEqual(missingContract(dir, '`makeThing()`'), ['makeThing']);
});

test('generic method names a task asks for (keys, add, find) are still checked', () => {
  assert.deepEqual(contractNames('`cache.keys()` lists them; `add(a, b)`; `find(x)`; `date.toISOString()`; `toISOString()`').sort(), ['add', 'find']);
});
