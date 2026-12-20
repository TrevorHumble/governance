// tests/helpers/run-scripts-helpers.js
// Shared setup for the tests of tools/start-run.ps1 and tools/ship.ps1: a bare origin, a clone
// carrying this repo's tools/, and a fake gh. Not a .test.js file, so Vitest does not collect it.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS } = require('../ps-launcher');

const ROOT = path.join(__dirname, '..', '..');

function git(cwd, args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${cwd}:\n${r.stderr}`);
  return r.stdout;
}

function write(dir, rel, content) {
  const full = path.join(dir, rel);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content);
}

// The fake gh. Every call is logged as one line of its arguments. Answers:
//   issues POST -> STUB_ISSUE (default 501); pulls?...state=open -> STUB_OPEN_PR or nothing;
//   pulls?...state=closed -> STUB_MERGED_PR or nothing; pulls POST -> 77;
//   check-runs -> STUB_CHECKS, one tab-separated line per run: name, status, conclusion, url
//   (default: build, completed, success); STUB_CHECKS_FIRST, when set, answers the first call only;
//   each argument of the latest check-runs call goes on its own line in gh-checkargs.txt;
//   commits/<sha>/status -> STUB_STATUSES or nothing, one line per status: context, state, url;
//   pulls/<n> head sha -> STUB_HEAD_SHA, else the local HEAD;
//   issues/<n> read -> STUB_PR (default false) then each comma-separated STUB_LABELS on its own
//   line, after STUB_NOTICE on the error stream when set, or an error and exit 1 when
//   STUB_LABELS_FAIL is set, or `false` then an error and exit 1 when STUB_LATE_FAIL is set.
//   Write-Error reaches the caller's 2>&1 as an ErrorRecord, as a real
//   gh.exe line on stderr does. Anything else -> ok.
function makeGh(dir) {
  const stub = path.join(dir, 'gh-stub.ps1');
  const log = path.join(dir, 'gh-log.txt').replace(/'/g, "''");
  const count = path.join(dir, 'gh-checks-count.txt').replace(/'/g, "''");
  const checkArgs = path.join(dir, 'gh-checkargs.txt').replace(/'/g, "''");
  fs.writeFileSync(
    stub,
    [
      '$a = $args',
      `Add-Content -LiteralPath '${log}' -Value ($a -join ' ')`,
      '$all = $a -join " "',
      "if ($all -match '^api repos/\\{owner\\}/\\{repo\\}/pulls/\\d+ --jq') { if ($env:STUB_HEAD_SHA) { Write-Output $env:STUB_HEAD_SHA } else { git rev-parse HEAD }; exit 0 }",
      `if ($all -match 'check-runs') { Set-Content -LiteralPath '${checkArgs}' -Value $a; $n = 0; if (Test-Path -LiteralPath '${count}') { $n = [int](Get-Content -LiteralPath '${count}') }; Set-Content -LiteralPath '${count}' -Value ($n + 1); if ($n -eq 0 -and $env:STUB_CHECKS_FIRST) { Write-Output $env:STUB_CHECKS_FIRST } elseif ($env:STUB_CHECKS) { Write-Output $env:STUB_CHECKS } else { Write-Output "build\`tcompleted\`tsuccess\`thttps://ci/1" }; exit 0 }`,
      "if ($all -match '/commits/\\w+/status') { if ($env:STUB_STATUSES) { Write-Output $env:STUB_STATUSES }; exit 0 }",
      "if ($all -match 'pulls\\?head=.*state=open') { if ($env:STUB_OPEN_PR) { Write-Output $env:STUB_OPEN_PR }; exit 0 }",
      "if ($all -match 'pulls\\?head=.*state=closed') { if ($env:STUB_MERGED_PR) { Write-Output $env:STUB_MERGED_PR }; exit 0 }",
      "if ($all -match '^api repos/\\{owner\\}/\\{repo\\}/pulls -f head=') { Write-Output '77'; exit 0 }",
      "if ($all -match '^api repos/\\{owner\\}/\\{repo\\}/issues -f title=') { if ($env:STUB_ISSUE) { Write-Output $env:STUB_ISSUE } else { Write-Output '501' }; exit 0 }",
      "if ($all -match '^api repos/\\{owner\\}/\\{repo\\}/issues/\\d+ --jq') { if ($env:STUB_LABELS_FAIL) { Write-Error 'HTTP 404: Not Found'; exit 1 }; if ($env:STUB_LATE_FAIL) { Write-Output 'false'; Write-Error 'jq: error'; exit 1 }; if ($env:STUB_NOTICE) { Write-Error $env:STUB_NOTICE }; if ($env:STUB_PR) { Write-Output $env:STUB_PR } else { Write-Output 'false' }; if ($env:STUB_LABELS) { $env:STUB_LABELS -split ',' | ForEach-Object { Write-Output $_ } }; exit 0 }",
      'exit 0',
    ].join('\n')
  );
  return stub;
}

function makeRepo(profile = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'run-scripts-'));
  const origin = path.join(root, 'origin.git');
  const clone = path.join(root, 'clone');
  git(root, ['init', '--bare', '-b', 'main', origin]);
  git(root, ['clone', '-q', origin, clone]);
  git(clone, ['config', 'user.email', 't@example.invalid']);
  git(clone, ['config', 'user.name', 'T']);
  git(clone, ['config', 'core.autocrlf', 'false']);
  fs.mkdirSync(path.join(clone, 'tools'));
  for (const f of fs.readdirSync(path.join(ROOT, 'tools'))) {
    fs.copyFileSync(path.join(ROOT, 'tools', f), path.join(clone, 'tools', f));
  }
  for (const f of [
    'scripts/check-buildlog-entry.js',
    'scripts/buildlog-glue-core.js',
    'pipeline/PIPELINE.md',
  ]) {
    write(clone, f, fs.readFileSync(path.join(ROOT, f)));
  }
  write(
    clone,
    'repo-profile.json',
    JSON.stringify({ defaultBranch: 'main', governanceHome: 'self', ...profile })
  );
  write(clone, '.gitignore', '.run_state/\n.review_state/\n');
  git(clone, ['add', '-A']);
  git(clone, ['commit', '-q', '-m', 'seed']);
  git(clone, ['push', '-q', 'origin', 'main']);
  return { root, origin, clone, gh: makeGh(root), log: path.join(root, 'gh-log.txt') };
}

function run(repo, cwd, script, args, env = {}, root = cwd) {
  const r = spawnSync(
    PS,
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      path.join(root, 'tools', script),
      ...args,
    ],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GH_PATH: repo.gh, SHIP_POLL_SECONDS: '0', ...env },
    }
  );
  return { code: r.status, out: r.stdout, err: r.stderr };
}

const ghLog = (repo) => (fs.existsSync(repo.log) ? fs.readFileSync(repo.log, 'utf8') : '');

// A buildlog detail long enough to pass the entry check.
const ENTRY =
  'Steps 01, 02 and 11 now run as two scripts, so a run spends fewer tokens and cannot skip the buildlog fragment. Review found two plan gaps, both fixed; CI is expected green.';

module.exports = { ROOT, ENTRY, git, write, makeRepo, run, ghLog };
