// tests/run-scripts.test.js
// Vitest tests for tools/start-run.ps1 and scripts/check-buildlog-entry.js. tools/ship.ps1 is in
// tests/ship.test.js; the shared setup is tests/helpers/run-scripts-helpers.js.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS, launcherMissing, skipTitle } = require('./ps-launcher');
const { ENTRY, git, write, makeRepo, run, ghLog } = require('./helpers/run-scripts-helpers');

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
    // ship.ps1 stops reading decisions at the next heading, so Approved must come first.
    expect(note).toMatch(/## Approved\s+## Decisions\s*$/);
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
