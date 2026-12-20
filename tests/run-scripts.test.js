// tests/run-scripts.test.js
// Vitest tests for tools/start-run.ps1, tools/ship.ps1 and scripts/check-buildlog-entry.js. Each
// case builds a bare "origin" and a clone that carries this repo's tools/, the buildlog CLI and
// PIPELINE.md, and points GH_PATH at a fake gh that logs its arguments and answers from env vars.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS, launcherMissing, skipTitle } = require('./ps-launcher');

const ROOT = path.join(__dirname, '..');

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
  write(clone, '.gitignore', '.run_state/\n');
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

describe.skipIf(launcherMissing)(launcherMissing ? skipTitle('run-scripts') : 'start-run', () => {
  it('with a backlog issue, makes the worktree, run note, session name and to-do list', () => {
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'Start And Ship', '-Issue', '42']);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('session name: 42 start and ship');
    const wt = path.join(repo.root, 'clone-42-start-and-ship');
    expect(fs.existsSync(path.join(wt, 'tools', 'ship.ps1'))).toBe(true);
    expect(git(wt, ['rev-parse', '--abbrev-ref', 'HEAD']).trim()).toBe('42-start-and-ship');
    const note = fs.readFileSync(path.join(repo.clone, '.run_state', '42.md'), 'utf8');
    expect(note).toContain('## Decisions');
    expect(r.out).toMatch(/to-do:[\s\S]*1\. Isolate[\s\S]*12\. Report/);
    // One read, of the issue's labels, with a filter that holds no space or quote.
    expect(ghLog(repo).trim()).toBe(
      'api repos/{owner}/{repo}/issues/42 --jq (.pull_request!=null),.labels[].name'
    );
  });

  // An outside issue's text is a stranger's, so it never becomes a run's issue (AGENTS.md).
  // Nothing is made before the refusal, so one repo serves every refused run.
  it('refuses an issue carrying an outsideLabels label, naming each, and makes nothing', () => {
    const repo = makeRepo({ outsideLabels: ['bug-report', 'unverified-issue'] });
    const goal = ['-Goal', 'from a report', '-Issue', '584'];
    const nothingMade = () => {
      expect(fs.existsSync(path.join(repo.root, 'clone-584-from-a-report'))).toBe(false);
      expect(fs.existsSync(path.join(repo.clone, '.run_state'))).toBe(false);
    };
    let r = run(repo, repo.clone, 'start-run.ps1', goal, { STUB_LABELS: 'bug,bug-report' });
    expect(r.code).toBe(1);
    expect(r.err).toContain("#584 is labelled 'bug-report', so");
    expect(r.err).toContain("Run again without -Issue, and name #584 under '## From outside'");
    nothingMade();
    // Every match is named, and GitHub's labels match whatever their case.
    r = run(repo, repo.clone, 'start-run.ps1', goal, {
      STUB_LABELS: 'Unverified-Issue,bug-report',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("is labelled 'Unverified-Issue' and 'bug-report', so");
    nothingMade();
  });

  it('with no outsideLabels in the profile, refuses the default label alone', () => {
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Issue', '57'], {
      STUB_LABELS: 'unverified-issue',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("#57 is labelled 'unverified-issue', so");
    expect(fs.existsSync(path.join(repo.root, 'clone-57-x'))).toBe(false);
  });

  it('with an empty outsideLabels list, still refuses the default label', () => {
    // An empty list falls back to the default, so a child cannot switch the check off with one.
    const repo = makeRepo({ outsideLabels: [] });
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Issue', '58'], {
      STUB_LABELS: 'unverified-issue',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("#58 is labelled 'unverified-issue', so");
    expect(fs.existsSync(path.join(repo.root, 'clone-58-x'))).toBe(false);
  });

  it('says so when gh answers nothing', () => {
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Issue', '59'], {
      STUB_PR: ' ',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain(
      'the labels of #59 could not be read, so nothing was made: gh answered nothing.'
    );
  });

  it('refuses a pull request, and stops when the labels cannot be read', () => {
    const repo = makeRepo();
    const goal = ['-Goal', 'x', '-Issue', '9'];
    let r = run(repo, repo.clone, 'start-run.ps1', goal, { STUB_PR: 'true' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('#9 is a pull request, not an issue');
    // gh's own words reach the stop message, on the same line.
    r = run(repo, repo.clone, 'start-run.ps1', goal, { STUB_LABELS_FAIL: '1' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/the labels of #9 could not be read, so nothing was made: .*HTTP 404/);
    // An answer whose first line is neither true nor false is no answer, so it stops too.
    r = run(repo, repo.clone, 'start-run.ps1', goal, { STUB_PR: 'A new release of gh is out' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('the labels of #9 could not be read');
    // A gh that prints the flag and then fails partway is a failed read, not an issue with no labels.
    r = run(repo, repo.clone, 'start-run.ps1', goal, { STUB_LATE_FAIL: '1' });
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/the labels of #9 could not be read, so nothing was made: .*jq: error/);
    // With no gh at all, the read cannot happen, so the run stops. Windows puts ProgramFiles back
    // into a child's environment, so the script clears it itself, as the Resolve-GhPath tests do.
    const script = path.join(repo.clone, 'tools', 'start-run.ps1').replace(/'/g, "''");
    const noGh = spawnSync(
      PS,
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        `$env:ProgramFiles = $null; Remove-Item Env:\\PROGRAMFILES -ErrorAction SilentlyContinue; & '${script}' -Goal x -Issue 9; exit $LASTEXITCODE`,
      ],
      {
        cwd: repo.clone,
        encoding: 'utf8',
        env: { ...process.env, GH_PATH: path.join(repo.root, 'no-gh.exe') },
      }
    );
    expect(noGh.status).toBe(1);
    expect(noGh.stderr).toContain('could not resolve gh');
    expect(noGh.stderr).toContain('The labels of #9 could not be read, so nothing was made.');
    expect(fs.existsSync(path.join(repo.root, 'clone-9-x'))).toBe(false);
    expect(fs.existsSync(path.join(repo.clone, '.run_state'))).toBe(false);
  });

  it('starts on an issue whose labels are not outside ones', () => {
    // A profile list adds to the default, so a list that leaves it out still refuses it.
    const repo = makeRepo({ outsideLabels: ['bug-report'] });
    let r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'own words', '-Issue', '12'], {
      STUB_LABELS: 'bug,hard,unverified-issue',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("#12 is labelled 'unverified-issue', so");
    // A one-item list comes back from the reader as a bare string, and still refuses its label.
    r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'own words', '-Issue', '12'], {
      STUB_LABELS: 'bug-report',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain("#12 is labelled 'bug-report', so");
    r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'own words', '-Issue', '12'], {
      STUB_LABELS: 'bug,hard',
    });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('issue: #12');
    expect(fs.existsSync(path.join(repo.clone, '.run_state', '12.md'))).toBe(true);
  });

  it('reads past a gh notice on the error stream', () => {
    // Only stdout answers, so a notice gh prints first is neither the flag nor a label.
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Issue', '13'], {
      STUB_NOTICE: 'unverified-issue',
    });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('issue: #13');
  });

  it('with no issue, files a placeholder with needs-issue-review and uses its number', () => {
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'make a thing']);
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toMatch(/issues -f title=make a thing .*labels\[\]=needs-issue-review/);
    expect(ghLog(repo)).not.toContain('owner-approved');
    expect(r.out).toContain('session name: 501 make a thing');
    expect(fs.existsSync(path.join(repo.clone, '.run_state', '501.md'))).toBe(true);
  });

  it('reuses the worktree on a second run and keeps the run note', () => {
    const repo = makeRepo();
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'again', '-Issue', '7']).code).toBe(0);
    fs.appendFileSync(path.join(repo.clone, '.run_state', '7.md'), 'kept line\n');
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'again', '-Issue', '7']);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('(reused)');
    expect(fs.readFileSync(path.join(repo.clone, '.run_state', '7.md'), 'utf8')).toContain(
      'kept line'
    );
  });

  it('stops when the worktree is behind the default branch', () => {
    const repo = makeRepo();
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'behind', '-Issue', '8']).code).toBe(0);
    write(repo.clone, 'later.txt', 'x');
    git(repo.clone, ['add', '-A']);
    git(repo.clone, ['commit', '-q', '-m', 'later']);
    git(repo.clone, ['push', '-q', 'origin', 'main']);
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'behind', '-Issue', '8']);
    expect(r.code).toBe(1);
    expect(r.out).toContain('commits behind');
    expect(r.err).toContain('not current');
  });

  it('the lane files no issue and writes no run note', () => {
    const repo = makeRepo();
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'opus to fable', '-Lane']);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('session name: opus to fable');
    expect(fs.existsSync(path.join(repo.root, 'clone-lane-opus-to-fable'))).toBe(true);
    expect(fs.existsSync(path.join(repo.clone, '.run_state'))).toBe(false);
    expect(ghLog(repo)).toBe('');
  });

  it('after filing a placeholder, a stop says to run again with -Issue', () => {
    const repo = makeRepo();
    fs.mkdirSync(path.join(repo.root, 'clone-501-blocked'));
    const r = run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'blocked']);
    expect(r.code).toBe(1);
    expect(r.err).toContain('Run again with -Issue 501');
  });

  it('refuses an empty goal and a bad issue number without filing anything', () => {
    const repo = makeRepo();
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', '   ']).code).toBe(1);
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Issue', '0']).code).toBe(1);
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', '!!!', '-Issue', '3']).code).toBe(1);
    expect(run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'a "quoted" goal']).code).toBe(1);
    expect(
      run(repo, repo.clone, 'start-run.ps1', ['-Goal', 'x', '-Lane', '-Issue', '4']).code
    ).toBe(1);
    expect(ghLog(repo)).toBe('');
  });
});

const ENTRY =
  'Steps 01, 02 and 11 now run as two scripts, so a run spends fewer tokens and cannot skip the buildlog fragment. Review found two plan gaps, both fixed; CI is expected green.';

// A clone on branch 42-x with one committed change and a run note.
function shipRepo(decisions = 'Changed the thing.\n- Kept the old name.', profile) {
  const repo = makeRepo(profile);
  git(repo.clone, ['checkout', '-q', '-b', '42-x']);
  write(repo.clone, 'change.txt', 'new');
  git(repo.clone, ['add', '-A']);
  git(repo.clone, ['commit', '-q', '-m', 'Change (#42)']);
  write(repo.clone, '.run_state/42.md', `# 42 x\n\nStep: 11.\n\n## Decisions\n\n${decisions}\n`);
  return repo;
}

const SHIP = ['-Issue', '42', '-Title', 'Start and ship scripts', '-Entry', ENTRY];

describe.skipIf(launcherMissing)(launcherMissing ? skipTitle('run-scripts') : 'ship', () => {
  it('opens the PR with the decisions, adds a checked fragment, merges on green and closes the issue', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    const log = ghLog(repo);
    expect(log).toMatch(/pulls -f head=42-x -f base=main -f title=Start and ship scripts/);
    const head = git(repo.clone, ['rev-parse', 'HEAD']).trim();
    expect(log).toContain(`pulls/77/merge -f merge_method=squash -f sha=${head}`);
    expect(log).toMatch(/-X PATCH repos\/\{owner\}\/\{repo\}\/issues\/42 -f state=closed/);
    const frag = fs.readFileSync(path.join(repo.clone, 'buildlog', '42-77.md'), 'utf8');
    expect(frag).toMatch(/^- \d{4}-\d{2}-\d{2} - #42 Start and ship scripts \(PR #77\)\. Steps/);
    expect(git(repo.origin, ['log', '--format=%s', '42-x'])).toContain('Buildlog fragment for #42');
  });

  it('stops on red CI, names the check, and merges nothing', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS: 'build\tcompleted\tfailure\thttps://ci/9',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain('failure');
    expect(r.err).toContain('https://ci/9');
    expect(r.err).toContain('as pipeline/steps/11-ship.md says');
    expect(ghLog(repo)).not.toContain('/merge');
    expect(ghLog(repo)).not.toMatch(/issues\/\d+ -f state=closed/);
  });

  const BUILD_GREEN = 'build\tcompleted\tsuccess\thttps://ci/1';

  it('waits for every check in ciCheckNames, and merges only after the last one is green', () => {
    const repo = shipRepo(undefined, { ciCheckNames: ['build', 'core'] });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS_FIRST: `${BUILD_GREEN}\ncore\tin_progress\t\thttps://ci/2`,
      STUB_CHECKS: `${BUILD_GREEN}\ncore\tcompleted\tsuccess\thttps://ci/2`,
    });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('waiting for build, core');
    const calls = ghLog(repo).split('\n');
    const merge = calls.findIndex((l) => l.includes('/merge'));
    expect(merge).toBeGreaterThan(-1);
    expect(calls.slice(0, merge).filter((l) => l.includes('check-runs')).length).toBe(2);
  });

  it('a required check with no run yet counts as still waiting', () => {
    const repo = shipRepo(undefined, { ciCheckNames: ['build', 'core'] });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS_FIRST: BUILD_GREEN,
      STUB_CHECKS: `${BUILD_GREEN}\ncore\tcompleted\tsuccess\thttps://ci/2`,
    });
    expect(r.code, r.err).toBe(0);
    const calls = ghLog(repo).split('\n');
    const merge = calls.findIndex((l) => l.includes('/merge'));
    expect(merge).toBeGreaterThan(-1);
    expect(calls.slice(0, merge).filter((l) => l.includes('check-runs')).length).toBe(2);
  });

  it('stops on a red required check other than build, names it, and merges nothing', () => {
    const repo = shipRepo(undefined, { ciCheckNames: ['build', 'core'] });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS: `${BUILD_GREEN}\ncore\tcompleted\tfailure\thttps://ci/7`,
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain('the core check finished failure');
    expect(r.err).toContain('https://ci/7');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  // The fake gh is a PowerShell script, so a call to it never goes through native argument
  // passing and 5.1 never splits it here. Asserting the filter's shape catches it under either shell.
  it('reads checks with a --jq filter Windows PowerShell 5.1 passes to gh whole', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    const file = path.join(repo.root, 'gh-checkargs.txt');
    const argv = fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean);
    expect(argv).toHaveLength(4);
    expect(argv[0]).toBe('api');
    expect(argv[1]).toMatch(/\/check-runs/);
    expect(argv[2]).toBe('--jq');
    expect(argv[3]).not.toMatch(/["\s]/);
  });

  it('a skipped or neutral required check counts as green', () => {
    const repo = shipRepo(undefined, { ciCheckNames: ['build', 'core', 'lint'] });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS: [
        BUILD_GREEN,
        'core\tcompleted\tskipped\thttps://ci/2',
        'lint\tcompleted\tneutral\thttps://ci/3',
      ].join('\n'),
    });
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toContain('/merge');
  });

  it('a required check reported as a commit status is waited on, then counted', () => {
    const profile = { ciCheckNames: ['build', 'deploy-preview'] };
    const pending = shipRepo(undefined, profile);
    const r = run(pending, pending.clone, 'ship.ps1', [...SHIP, '-TimeoutMinutes', '0'], {
      STUB_STATUSES: 'deploy-preview\tpending\thttps://ci/4',
    });
    expect(r.code).toBe(1);
    expect(r.err).toContain('not green after 0 minutes: deploy-preview');
    expect(ghLog(pending)).not.toContain('/merge');

    const red = shipRepo(undefined, profile);
    const f = run(red, red.clone, 'ship.ps1', SHIP, {
      STUB_STATUSES: 'deploy-preview\terror\thttps://ci/5',
    });
    expect(f.code).toBe(1);
    expect(f.err).toContain('the deploy-preview check finished error');
    expect(f.err).toContain('https://ci/5');
    expect(ghLog(red)).not.toContain('/merge');

    const green = shipRepo(undefined, profile);
    const g = run(green, green.clone, 'ship.ps1', SHIP, {
      STUB_STATUSES: 'deploy-preview\tsuccess\thttps://ci/6',
    });
    expect(g.code, g.err).toBe(0);
    expect(ghLog(green)).toContain('/merge');
  });

  it('a red check that is not in ciCheckNames does not stop the merge', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS: `${BUILD_GREEN}\nextra\tcompleted\tfailure\thttps://ci/8`,
    });
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toContain('/merge');
  });

  it('a re-run after red reuses the open PR and the fragment', () => {
    const repo = shipRepo();
    run(repo, repo.clone, 'ship.ps1', SHIP, {
      STUB_CHECKS: 'build\tcompleted\tfailure\thttps://ci/9',
    });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, { STUB_OPEN_PR: '77' });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('already open');
    expect(r.out).toContain('already there');
  });

  it('merges nothing when the PR head is not the commit this worktree checked', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, { STUB_HEAD_SHA: 'deadbeef' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('deadbeef');
    expect(ghLog(repo)).not.toContain('/merge');
    const m = run(repo, repo.clone, 'ship.ps1', ['-Lane', '-Merge'], {
      STUB_OPEN_PR: '77',
      STUB_HEAD_SHA: 'deadbeef',
    });
    expect(m.code).toBe(1);
    expect(ghLog(repo)).not.toContain('/merge');
  });

  // Main moves on after the branch forked: `file` is what the later commit on main changes.
  function mainMovesOn(repo, file) {
    git(repo.clone, ['checkout', '-q', 'main']);
    write(repo.clone, file, 'later on main');
    git(repo.clone, ['add', '-A']);
    git(repo.clone, ['commit', '-q', '-m', 'later']);
    git(repo.clone, ['push', '-q', 'origin', 'main']);
    git(repo.clone, ['checkout', '-q', '42-x']);
  }

  it('ships a branch behind the default branch when main changed none of its files', () => {
    const repo = shipRepo();
    mainMovesOn(repo, 'later.txt');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(r.out).not.toContain('OVERLAP');
    expect(ghLog(repo)).toContain('/merge');
  });

  it('stops before pushing when main changed a file the branch also changed', () => {
    const repo = shipRepo();
    mainMovesOn(repo, 'change.txt');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('OVERLAP: change.txt');
    expect(git(repo.origin, ['branch', '--list', '42-x']).trim()).toBe('');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('a re-run after the merge only closes the issue, even with main ahead', () => {
    const repo = shipRepo();
    git(repo.clone, ['checkout', '-q', 'main']);
    write(repo.clone, 'change.txt', 'merged');
    git(repo.clone, ['add', '-A']);
    git(repo.clone, ['commit', '-q', '-m', 'squash of 42-x']);
    git(repo.clone, ['push', '-q', 'origin', 'main']);
    git(repo.clone, ['checkout', '-q', '42-x']);
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, { STUB_MERGED_PR: '77' });
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('already shipped');
    expect(ghLog(repo)).toMatch(/issues\/42 -f state=closed/);
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('writes the fragment in the repo root when run from a subfolder', () => {
    const repo = shipRepo();
    const r = run(repo, path.join(repo.clone, 'tools'), 'ship.ps1', SHIP, {}, repo.clone);
    expect(r.code, r.err).toBe(0);
    expect(fs.existsSync(path.join(repo.clone, 'buildlog', '42-77.md'))).toBe(true);
    expect(fs.existsSync(path.join(repo.clone, 'tools', 'buildlog'))).toBe(false);
  });

  it('refuses an empty Decisions section before pushing anything', () => {
    const repo = shipRepo('');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('Decisions');
    expect(git(repo.origin, ['branch', '--list', '42-x']).trim()).toBe('');
  });

  it('stops on a question to the owner with no answer, before pushing anything', () => {
    const repo = shipRepo('Changed the thing.\n- Asked: should the tooltip say Editable?');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('Asked: should the tooltip say Editable?');
    expect(r.err).toContain('Nothing was merged');
    expect(git(repo.origin, ['branch', '--list', '42-x']).trim()).toBe('');
  });

  it('treats an empty answer as no answer', () => {
    const repo = shipRepo(
      'Changed the thing.\n- Asked: should the tooltip say Editable? Answer:  '
    );
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('no answer');
  });

  it('ships once the question carries his answer', () => {
    const repo = shipRepo(
      'Changed the thing.\n- Asked: should the tooltip say Editable? Answer: yes, keep it short'
    );
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toContain('pulls/77/merge');
  });

  // #251: a run with calls stops at green; only -Merge with his merge on this head merges it.
  const CALL = 'Changed the thing.\n- Call: kept the label "Edit"';
  const MERGE = ['-Issue', '42', '-Merge'];

  it('stops at green when the run holds a call, and merges nothing', () => {
    const repo = shipRepo(CALL);
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('owner: PR #77 is green at');
    expect(r.out).toContain('-Issue 42 -Merge');
    expect(r.out).not.toContain('closed:');
    expect(ghLog(repo)).not.toContain('/merge');
    expect(ghLog(repo)).not.toMatch(/issues\/42 -f state=closed/);
  });

  // The head -Merge pins, which is the last commit the build run pushed.
  function shippedHead(repo, decisions) {
    run(repo, repo.clone, 'ship.ps1', SHIP);
    const head = git(repo.clone, ['rev-parse', 'HEAD']).trim();
    write(
      repo.clone,
      '.run_state/42.md',
      `# 42 x\n\nStep: 11.\n\n## Decisions\n\n${decisions(head.slice(0, 7))}\n`
    );
    return head;
  }

  // One case per test: each starts two PowerShell runs, which fits the per-test timeout.
  it.each([
    ['no merge', () => CALL],
    ['a send-back', () => `${CALL} Owner: change the label`],
    ['a stale head', () => `${CALL} Owner: merge 0000000`],
    [
      'a second call with no merge',
      (sha) => `- Call: renamed the step Owner: merge ${sha}\n${CALL}`,
    ],
  ])('-Merge refuses %s, and names the call', (_, decisions) => {
    const repo = shipRepo(CALL);
    shippedHead(repo, decisions);
    const r = run(repo, repo.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('Call: kept the label');
    expect(r.err).toContain('Nothing was merged');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('a bold Call label still holds the merge', () => {
    const repo = shipRepo('Changed the thing.\n- **Call:** kept the label');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('owner: PR #77');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('-Merge refreshes the PR body and merges once each call carries his merge on this head', () => {
    const repo = shipRepo(CALL);
    const head = shippedHead(repo, (sha) => `${CALL} Owner: merge ${sha}`);
    const r = run(repo, repo.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(r.code, r.err).toBe(0);
    const log = ghLog(repo);
    expect(log).toMatch(/-X PATCH repos\/\{owner\}\/\{repo\}\/pulls\/77 -F body=@/);
    expect(log.indexOf('pulls/77 -F body')).toBeLessThan(log.indexOf('/merge'));
    expect(log).toContain(`pulls/77/merge -f merge_method=squash -f sha=${head}`);
    expect(log).toMatch(/issues\/42 -f state=closed/);
  });

  it('-Merge takes a second round: an older merge on the line does not hide the new one', () => {
    const repo = shipRepo(CALL);
    shippedHead(repo, (sha) => `${CALL} Owner: merge 0000000 Owner: merge ${sha.toUpperCase()}`);
    const r = run(repo, repo.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toContain('pulls/77/merge');
  });

  it('-Merge refuses a run with no call', () => {
    const none = shipRepo();
    shippedHead(none, () => 'Changed the thing.');
    const r = run(none, none.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('no Call line');
  });

  it('-Merge stops when main changed a file the branch changed', () => {
    const repo = shipRepo(CALL);
    shippedHead(repo, (sha) => `${CALL} Owner: merge ${sha}`);
    mainMovesOn(repo, 'change.txt');
    const m = run(repo, repo.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(m.code).toBe(1);
    expect(m.err).toContain('OVERLAP: change.txt');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('a re-run with the PR open refreshes its body from the run note', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', SHIP, { STUB_OPEN_PR: '77' });
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toMatch(/-X PATCH repos\/\{owner\}\/\{repo\}\/pulls\/77 -F body=@/);
  });

  it('refuses a stub entry, removes the fragment, and merges nothing', () => {
    const repo = shipRepo();
    const r = run(repo, repo.clone, 'ship.ps1', [
      '-Issue',
      '42',
      '-Title',
      'T',
      '-Entry',
      'too short',
    ]);
    expect(r.code).toBe(1);
    expect(r.err).toContain('stub');
    expect(fs.existsSync(path.join(repo.clone, 'buildlog', '42-77.md'))).toBe(false);
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('refuses uncommitted changes', () => {
    const repo = shipRepo();
    write(repo.clone, 'loose.txt', 'x');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('uncommitted');
  });

  it('the lane stops at green with no fragment, merge or close; -Lane -Merge then merges and closes nothing', () => {
    const repo = shipRepo('');
    const r = run(repo, repo.clone, 'ship.ps1', [
      '-Lane',
      '-Issue',
      '111',
      '-Body',
      'check:seats: ok',
    ]);
    expect(r.code, r.err).toBe(0);
    expect(r.out).toContain('-Lane -Merge');
    expect(fs.existsSync(path.join(repo.clone, 'buildlog'))).toBe(false);
    expect(ghLog(repo)).not.toContain('/merge');
    const m = run(repo, repo.clone, 'ship.ps1', ['-Lane', '-Merge'], { STUB_OPEN_PR: '77' });
    expect(m.code, m.err).toBe(0);
    expect(ghLog(repo)).toContain('pulls/77/merge');
    expect(ghLog(repo)).not.toMatch(/issues\/\d+ -f state=closed/);
  });

  it('refuses -Merge with neither -Lane nor -Issue, and shipMode direct', () => {
    const repo = shipRepo();
    expect(run(repo, repo.clone, 'ship.ps1', ['-Merge']).err).toContain('-Merge needs -Lane');
    const direct = shipRepo(undefined, { shipMode: 'direct' });
    const r = run(direct, direct.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('11-ship.md');
  });
});

describe('check-buildlog-entry', () => {
  const { check } = require('../scripts/check-buildlog-entry');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'entry-'));
  const at = (name, text) => {
    const f = path.join(dir, name);
    fs.writeFileSync(f, text);
    return f;
  };

  it('passes a full entry', () => {
    expect(check(at('42-77.md', `- 2026-11-15 - #42 Scripts (PR #77). ${ENTRY}\n`)).code).toBe(0);
  });

  it('refuses a stub, a number mismatch, a bad name and a missing file', () => {
    expect(
      check(at('42-78.md', '- 2026-11-15 - #42 Scripts (PR #78). Short.\n')).message
    ).toContain('stub');
    expect(
      check(at('43-79.md', `- 2026-11-15 - #42 Scripts (PR #79). ${ENTRY}\n`)).message
    ).toContain('number-mismatch');
    expect(
      check(at('notes.md', `- 2026-11-15 - #42 Scripts (PR #80). ${ENTRY}\n`)).message
    ).toContain('filename');
    expect(check(path.join(dir, 'gone.md')).code).toBe(1);
  });
});
