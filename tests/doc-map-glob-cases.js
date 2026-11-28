// tests/doc-map-glob-cases.js
// One table for the doc map's glob rule, and one of maps of the wrong shape, run against
// scripts/check-doc-map-core.js (tests/check-doc-map.test.js) and .claude/hooks/after-edit.ps1
// (tests/after-edit.test.js), so the two copies of each rule cannot drift apart.
'use strict';

// [entry, repo-relative file, matches].
const GLOB_CASES = [
  ['src/*.js', 'src/a.js', true],
  ['src/*.js', 'src/deep/a.js', true],
  ['src/*.js', 'src/a.ts', false],
  ['src/*.js', 'lib/src/a.js', false],
  ['src/**/*.js', 'src/a.js', true],
  ['src/**/*.js', 'src/x/y/a.js', true],
  ['**/*.md', 'README.md', true],
  ['**/*.md', 'docs/a.md', true],
  ['SRC/*.JS', 'src/a.js', true],
  ['./tools/*.ps1', 'tools/a.ps1', true],
  ['a.b/*', 'axb/c', false],
  ['src/(x)/*', 'src/(x)/a', true],
  ['lib', 'lib/x.js', true],
  ['lib/', 'lib/deep/x.js', true],
  ['lib', 'library/x.js', false],
  ['src/api.js', 'src/api.js', true],
  ['src/api.js', 'src/api.jsx', false],
  ['src\\*.js', 'src/a.js', true],
  ['src\\*.js', 'lib/src/a.js', false],
  ['my dir/*.md', 'my dir/a.md', true],
  ['docs/my doc.md', 'docs/my doc.md', true],
  ['my dir/*.md', 'mydir/a.md', false],
];

// Each holds a glob that would match src/a.js, so the hook's silence shows it refused the map.
const BAD_MAPS = [
  { 'src/*.js': 'docs/a.md' },
  { 'src/*.js': [''] },
  { 'src/*.js': [3] },
  { 'src/?.js': ['d.md'], 'src/*.js': ['d.md'] },
  { 'src/[ab].js': ['d.md'], 'src/*.js': ['d.md'] },
  { './': ['d.md'], 'src/*.js': ['d.md'] },
  { 'src/*.js': ['../outside.md'] },
  { 'src/*.js': ['/etc/passwd'] },
  { 'src/*.js': ['C:/x.md'] },
  { 'src/*.js': ['a`b.md'] },
  { 'src/*.js': ['d.md'], 'SRC/*.js': ['e.md'] },
];

module.exports = { GLOB_CASES, BAD_MAPS };
