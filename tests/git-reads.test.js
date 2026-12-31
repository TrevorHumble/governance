// tests/git-reads.test.js
// The commit hooks and the sync list git's files through one function, Get-GitPathList
// in tools/governance-sync-core.ps1. Start-Process could hand back an empty answer
// on Linux, only now and then, so no test can wait for it to happen. The first
// block fails on any use of Start-Process instead.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS, launcherMissing, skipTitle } = require('./ps-launcher');

const REPO_ROOT = path.join(__dirname, '..');
const TOOLS = path.join(REPO_ROOT, 'tools');
const HOOKS = path.join(REPO_ROOT, '.githooks');
const CLAUDE_HOOKS = path.join(REPO_ROOT, '.claude', 'hooks');

// The numbers of the lines that call Start-Process, comments aside.
function startProcessLines(text) {
  return text
    .split(/\r?\n/)
    .map((line, i) => (/^\s*#/.test(line) || !/\b(Start-Process|saps)\b/i.test(line) ? 0 : i + 1))
    .filter(Boolean);
}

describe('no script reads a program through Start-Process', () => {
  it('finds a call, with its parameters written out or passed as a table', () => {
    expect(startProcessLines("$a = 1\nStart-Process -FilePath 'git' -Wait")).toEqual([2]);
    expect(startProcessLines('$p = start-process @startArgs')).toEqual([1]);
  });

  it('passes a comment that names it, and the direct read', () => {
    expect(startProcessLines('  # Start-Process can lose output')).toEqual([]);
    expect(startProcessLines('$info.RedirectStandardOutput = $true')).toEqual([]);
  });

  const scripts = [
    ...[TOOLS, CLAUDE_HOOKS].flatMap((dir) =>
      fs
        .readdirSync(dir)
        .filter((f) => f.endsWith('.ps1'))
        .map((f) => path.join(dir, f))
    ),
    ...fs.readdirSync(HOOKS).map((f) => path.join(HOOKS, f)),
  ];
  it.each(scripts.map((f) => [path.relative(REPO_ROOT, f), f]))('%s', (_, file) => {
    expect(
      startProcessLines(fs.readFileSync(file, 'utf8')),
      'list files with Get-GitPathList, or read git with Invoke-GitCaptureRaw (design/253-one-git-reader.md)'
    ).toEqual([]);
  });
});

const maybeDescribe = launcherMissing
  ? describe.skip.bind(describe, skipTitle('git-reads'))
  : describe;

maybeDescribe('reading git', () => {
  let dir;

  function git(args, input) {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8', input });
    if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed:\n${r.stderr}`);
    return r.stdout.trim();
  }

  // Stages paths without writing the files.
  function stage(paths) {
    const blob = git(['hash-object', '-w', '--stdin'], 'x\n');
    const lines = paths.map((p) => `100644 ${blob}\t${p}\n`);
    git(['update-index', '--index-info'], lines.join(''));
  }

  function run(script, cwd = dir) {
    const load = ['governance-sync-core.ps1', 'issue-core.ps1']
      .map((f) => `. '${path.join(TOOLS, f).replace(/'/g, "''")}'; `)
      .join('');
    const command = `$ErrorActionPreference = 'Stop'; ${load}${script}`;
    return spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
      cwd,
      encoding: 'utf8',
      timeout: 60000,
    });
  }

  const READ = "Invoke-GitCaptureRaw -ArgumentList @('diff', '--cached', '-z', '--name-only')";
  const COUNT = `$r = ${READ}; "$($r.ExitCode) $(@($r.Output.Split([char]0)).Count - 1)"`;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'git-reads-'));
    git(['init', '-q']);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('returns one object and nothing else', () => {
    stage(['a.txt']);
    expect(run(`$all = @(${READ}); $all.Count`).stdout.trim()).toBe('1');
  });

  // More than a pipe holds, so a reader that waits for git before it reads would hang.
  it('reads far more output than a pipe holds', () => {
    const docs = Array.from({ length: 3000 }, (_, i) => `docs/${'long-name-'.repeat(5)}${i}.md`);
    stage([...docs, 'zz.js']);
    expect(run(COUNT).stdout.trim()).toBe('0 3001');
    expect(run('Test-StagedHasCode').stdout.trim()).toBe('True');
  });

  it('runs the git on PATH, not a file of that name in the repo root', () => {
    stage(['a.js']);
    if (process.platform === 'win32') {
      const other = path.join(process.env.SystemRoot, 'System32', 'whoami.exe');
      fs.copyFileSync(other, path.join(dir, 'git.exe'));
    } else {
      fs.writeFileSync(path.join(dir, 'git'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    }
    expect(run(COUNT).stdout.trim()).toBe('0 1');
    expect(run('Test-StagedHasCode').stdout.trim()).toBe('True');
  });

  it("takes a relative folder from PowerShell's own location", () => {
    stage(['a.txt']);
    const parent = path.dirname(dir).replace(/'/g, "''");
    const r = run(
      `Set-Location '${parent}'; ` +
        `$r = Invoke-GitCaptureRaw -ArgumentList @('ls-files') -WorkingDirectory '${path.basename(dir)}'; ` +
        `"$($r.ExitCode) $($r.Output.Trim())"`,
      os.homedir()
    );
    expect(r.stdout.trim()).toBe('0 a.txt');
  });

  it('Get-GitPathList gives an empty array, not $null, when git lists nothing', () => {
    const r = run(
      "$p = Get-GitPathList -ArgumentList @('ls-files', '-z'); \"$($null -eq $p) $($p.Count)\""
    );
    expect(r.stdout.trim()).toBe('False 0');
  });

  it('Test-StagedHasCode throws when git fails, and never answers that no code is staged', () => {
    fs.writeFileSync(path.join(dir, '.git', 'index'), 'garbage');
    const r = run('Test-StagedHasCode');
    expect(r.status).not.toBe(0);
    expect(r.stdout.trim()).toBe('');
    expect(r.stderr.replace(/\s+/g, ' ')).toContain('failed with exit code');
  });
});
