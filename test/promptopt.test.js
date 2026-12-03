import { test } from 'node:test';
import assert from 'node:assert/strict';
import { workerAgentsMd, mapWithout, squeeze } from '../src/promptopt.js';

test('workerAgentsMd removes both marked blocks and retains project text', () => {
  const input = `# Project\nKeep this.\n\n<!-- sanchalak:start -->\ncontroller text\n<!-- sanchalak:end -->\n\n<!-- sanchalak:rules:start -->\ngeneric rules\n<!-- sanchalak:rules:end -->\n\n# Only heading left`;
  assert.equal(workerAgentsMd(input), '# Project\nKeep this.\n\n# Only heading left');
  assert.equal(workerAgentsMd('<!-- sanchalak:start -->\nx\n<!-- sanchalak:end -->\n## Heading\n\n'), '');
});

test('mapWithout removes inlined file entries, including other files', () => {
  assert.equal(mapWithout('src/a.js: alpha\nsrc/b.js: beta\nother files: README.md, package.json', ['src/a.js', 'README.md']),
    'src/b.js: beta\nother files: package.json');
  assert.equal(mapWithout('src/a.js: alpha\nother files: README.md', ['src/a.js', 'README.md']), '');
});

test('squeeze trims trailing spaces and collapses blank lines without changing fenced code spacing', () => {
  const input = 'one   \n\n\n\ntwo\n```js   \n\n\nkeep  \n```\n\n\nend   ';
  assert.equal(squeeze(input), 'one\n\ntwo\n```js\n\n\nkeep\n```\n\nend');
});

