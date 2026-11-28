// tests/check-doc-map.test.js
// Tests for the doc-map check: the rules in scripts/check-doc-map-core.js, and the wrapper's
// default and --worktree modes on temp git repos.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { run, matches, docsFor } = require('../scripts/check-doc-map-core');
const { main } = require('../scripts/check-doc-map');
const { GLOB_CASES: CASES, BAD_MAPS } = require('./doc-map-glob-cases');

const text = (r) => r.lines.join('\n');
const has =
  (...docs) =>
  (d) =>
    docs.includes(d);
const check = (profile, { exists = () => true, trackedFiles = [], isShared } = {}) =>
  run({ profile, exists, trackedFiles, isShared });

describe('the glob rule', () => {
  it.each(CASES)('%s against %s is %s', (entry, file, hit) => {
    expect(matches(entry, file)).toBe(hit);
  });
});

describe('the rules', () => {
  it('passes a missing field, an empty list, a list of paths, and an empty map', () => {
    for (const profile of [
      {},
      { docCurrencyPaths: null },
      { docCurrencyPaths: [] },
      { docCurrencyPaths: ['src/'] },
    ]) {
      expect(check(profile).exitCode).toBe(0);
    }
    expect(text(check({ docCurrencyPaths: {} }))).toContain('ok, 0 glob(s)');
  });

  it('passes a map whose docs exist, and a glob mapped to []', () => {
    const r = check(
      { docCurrencyPaths: { 'src/*.js': ['docs/api.md'], 'package-lock.json': [] } },
      { exists: has('docs/api.md') }
    );
    expect(r.exitCode).toBe(0);
    expect(text(r)).toContain('ok, 2 glob(s)');
  });

  it('fails a bad shape, naming the key', () => {
    const bad = [
      [42, 'neither a list nor a map'],
      [[1], 'not a path'],
      [{ 'src/*.js': 'docs/api.md' }, 'glob "src/*.js" is not a list of doc paths'],
      [{ 'src/*.js': [''] }, 'glob "src/*.js" is not a list of doc paths'],
      [{ 'src/?.js': ['d.md'] }, 'glob "src/?.js" uses ? or ['],
      [{ 'src/[ab].js': ['d.md'] }, 'glob "src/[ab].js" uses ? or ['],
      [{ '': ['d.md'] }, 'an empty glob'],
    ];
    for (const [map, says] of bad) {
      const r = check({ docCurrencyPaths: map });
      expect(r.exitCode).toBe(1);
      expect(text(r)).toContain(says);
    }
    expect(text(check({ docMapComplete: 'yes' }))).toContain('not true or false');
    expect(text(check({ docCurrencyPaths: { 'src/': ['../x.md'] } }))).toContain(
      'names "../x.md", which is not a path inside the repo'
    );
  });

  it.each(BAD_MAPS.map((m) => [JSON.stringify(m), m]))(
    'fails %s, which the hook refuses too',
    (_, map) => {
      expect(check({ docCurrencyPaths: map }).exitCode).toBe(1);
    }
  );

  it('fails a mapped doc that does not exist, naming the glob and the doc', () => {
    const r = check(
      { docCurrencyPaths: { 'src/*.js': ['docs/api.md', 'docs/gone.md'] } },
      { exists: has('docs/api.md') }
    );
    expect(r.exitCode).toBe(1);
    expect(text(r)).toContain('glob "src/*.js" names docs/gone.md, which does not exist');
    expect(text(r)).not.toContain('docs/api.md,');
  });

  it('fails docMapComplete with a list, or with no field', () => {
    expect(text(check({ docCurrencyPaths: ['src/'], docMapComplete: true }))).toContain(
      'is not a map'
    );
    expect(check({ docMapComplete: true }).exitCode).toBe(1);
  });

  it('with docMapComplete, fails each tracked file no glob matches, and passes when all match', () => {
    const profile = {
      docCurrencyPaths: { 'src/**/*.js': ['README.md'], 'README.md': [] },
      docMapComplete: true,
    };
    const all = check(profile, { trackedFiles: ['src/a.js', 'src/x/b.js', 'README.md'] });
    expect(all.exitCode).toBe(0);
    expect(text(all)).toContain('complete');
    const some = check(profile, { trackedFiles: ['src/a.js', 'tools/t.ps1', '.gitignore'] });
    expect(some.exitCode).toBe(1);
    expect(text(some)).toContain('map to no glob: tools/t.ps1, .gitignore.');
  });

  it('caps the unmapped list at 20 names', () => {
    const files = Array.from({ length: 25 }, (_, i) => `f${i}.txt`);
    const r = check({ docCurrencyPaths: {}, docMapComplete: true }, { trackedFiles: files });
    expect(text(r)).toContain('f19.txt, and 5 more.');
  });

  it('with docMapComplete, leaves out files isShared says the parent owns', () => {
    const r = check(
      { docCurrencyPaths: { 'src/': ['README.md'] }, docMapComplete: true },
      { trackedFiles: ['src/a.js', 'AGENTS.md'], isShared: (f) => f === 'AGENTS.md' }
    );
    expect(r.exitCode).toBe(0);
  });

  it('docsFor names each doc once, in map order, and none for a list', () => {
    const map = { 'src/*.js': ['a.md', 'b.md'], 'src/api.js': ['b.md', 'c.md'], 'lib/': ['d.md'] };
    expect(docsFor(map, ['src/api.js'])).toEqual(['a.md', 'b.md', 'c.md']);
    expect(docsFor(map, ['other.js'])).toEqual([]);
    expect(docsFor(['src/'], ['src/a.js'])).toEqual([]);
  });
});

describe('the wrapper, on temp git repos', () => {
  let dir;
  const sh = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8' });
  const write = (rel, body) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), body);
  };
  const profile = (p) => write('repo-profile.json', JSON.stringify(p));
  const go = (...argv) => main({ root: dir, argv: [...argv, '--base', 'base'], env: {} });

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'doc-map-'));
    sh('init', '-q', '-b', 'main');
    sh('config', 'user.email', 't@t');
    sh('config', 'user.name', 't');
    profile({ docCurrencyPaths: { 'src/': ['docs/api.md'], 'repo-profile.json': [] } });
    write('src/a.js', 'a\n');
    write('docs/api.md', 'doc\n');
    sh('add', '-A');
    sh('commit', '-qm', 'base');
    sh('branch', 'base');
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('checks the map against the files on disk', () => {
    expect(go().exitCode).toBe(0);
    fs.rmSync(path.join(dir, 'docs', 'api.md'));
    expect(text(go())).toContain('names docs/api.md, which does not exist');
    profile({ docCurrencyPaths: { 'src/': ['docs'] } });
    expect(text(go())).toContain('names docs, which does not exist');
  });

  it('with docMapComplete, fails an unmapped tracked file', () => {
    profile({
      docCurrencyPaths: { 'src/': ['docs/api.md'], 'repo-profile.json': [] },
      docMapComplete: true,
    });
    sh('add', '-A');
    expect(text(go())).toContain('map to no glob: docs/api.md.');
  });

  it('in a child, leaves shared files out of the complete test; in the parent, does not', () => {
    const map = { 'src/': ['docs/api.md'], 'repo-profile.json': [], 'docs/': [] };
    write('AGENTS.md', 'shared\n');
    write('governance-manifest.json', JSON.stringify({ sharedPaths: ['AGENTS.md'] }));
    profile({ governanceHome: 'owner/governance', docCurrencyPaths: map, docMapComplete: true });
    sh('add', '-A');
    const child = go();
    expect(text(child)).toContain('map to no glob: governance-manifest.json.');
    expect(text(child)).not.toContain('AGENTS.md');
    profile({ governanceHome: 'self', docCurrencyPaths: map, docMapComplete: true });
    expect(text(go())).toContain('AGENTS.md');
  });

  it('--worktree prints the docs for changed, uncommitted and new files', () => {
    expect(go('--worktree').lines).toEqual([]);
    write('src/a.js', 'changed\n');
    expect(go('--worktree').lines).toEqual(['docs/api.md']);
    sh('checkout', '-q', '--', 'src/a.js');
    write('src/new.js', 'new\n');
    expect(go('--worktree').lines).toEqual(['docs/api.md']);
  });

  it('--worktree reports a bad shape instead of a list', () => {
    profile({ docCurrencyPaths: { 'src/?.js': ['docs/api.md'] } });
    const r = go('--worktree');
    expect(r.exitCode).toBe(1);
    expect(text(r)).toContain('uses ? or [');
  });
});
