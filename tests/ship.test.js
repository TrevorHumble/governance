// tests/ship.test.js
// Vitest tests for tools/ship.ps1, on a clone with a fake gh (tests/helpers/run-scripts-helpers.js).
'use strict';

const fs = require('fs');
const path = require('path');
const { launcherMissing, skipTitle } = require('./ps-launcher');
const { ROOT, ENTRY, git, write, makeRepo, run, ghLog } = require('./helpers/run-scripts-helpers');

// A clone on branch 42-x with one committed change and a run note.
function shipRepo(decisions = 'Changed the thing.\n- Kept the old name.', profile) {
  const repo = makeRepo(profile);
  git(repo.clone, ['checkout', '-q', '-b', '42-x']);
  write(repo.clone, 'change.txt', 'new');
  git(repo.clone, ['add', '-A']);
  git(repo.clone, ['commit', '-q', '-m', 'Change (#42)']);
  write(repo.clone, '.run_state/42.md', `# 42 x\n\nStep: 11.\n\n## Decisions\n\n${decisions}\n`);
  review(repo, 'pr-1', true);
  return repo;
}

// A saved PR review at .review_state/42-<name>.md, with or without the owner's list check (#254).
function review(
  repo,
  name,
  checked,
  issue = 42,
  extra = '',
  first = `Reviewed tree: ${'a'.repeat(40)}`
) {
  const list = checked ? '\nOwner list: checked\n' : '';
  write(repo.clone, `.review_state/${issue}-${name}.md`, `${first}\n\nPASS\n${extra}${list}`);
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

  it.each([
    ['a bold label', '- **Asked:** should the tooltip say Editable?'],
    ['an underscore label', '- __Asked:__ should the tooltip say Editable?'],
    ['an empty underscore answer', '- Asked: should the tooltip say Editable? __Answer:__'],
    ['a date after the label', '- Asked (2026-12-24): should the tooltip say Editable?'],
    ['a numbered line', '1. Asked: should the tooltip say Editable?'],
    ['another bullet', '* Asked: should the tooltip say Editable?'],
    ['an empty bold answer', '- Asked: should the tooltip say Editable? **Answer:**'],
  ])('stops on an open question written with %s', (_, line) => {
    const repo = shipRepo(`Changed the thing.\n${line}`);
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code).toBe(1);
    expect(r.err).toContain('no answer');
    expect(ghLog(repo)).not.toContain('/merge');
  });

  it('ships once a bold question carries a bold answer', () => {
    const repo = shipRepo('Changed the thing.\n- **Asked:** say Editable? **Answer:** yes');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(ghLog(repo)).toContain('pulls/77/merge');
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

  it.each(['- **Call:**', '- __Call:__', '- Call (2026-12-24):', '1. Call:'])(
    'a loose label, %s, still holds the merge',
    (label) => {
      const repo = shipRepo(`Changed the thing.\n${label} kept the label`);
      const r = run(repo, repo.clone, 'ship.ps1', SHIP);
      expect(r.code, r.err).toBe(0);
      expect(r.out).toContain('owner: PR #77');
      expect(ghLog(repo)).not.toContain('/merge');
    }
  );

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

  // #254: ship merges a build only once its newest PR review checked the owner's list.
  const SHIPS_NOTHING = (repo, r) => {
    expect(r.code).toBe(1);
    expect(r.err).toContain('Nothing was merged');
    expect(git(repo.origin, ['branch', '--list', '42-x']).trim()).toBe('');
  };

  it('refuses a build with no saved PR review, before pushing anything', () => {
    const repo = shipRepo();
    fs.rmSync(path.join(repo.clone, '.review_state'), { recursive: true });
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, r);
    expect(r.err).toContain('.review_state/42-pr-<round>.md');
  });

  it("refuses when only another issue's review, or an unnumbered one, holds the check", () => {
    const repo = shipRepo();
    fs.rmSync(path.join(repo.clone, '.review_state'), { recursive: true });
    review(repo, 'pr-1', true, 4);
    review(repo, 'pr-recheck', true);
    review(repo, 'pr2', true);
    SHIPS_NOTHING(repo, run(repo, repo.clone, 'ship.ps1', SHIP));
  });

  it('reads the highest round as a number: round 10 without the check refuses over round 9 with it', () => {
    const repo = shipRepo();
    review(repo, 'pr-9', true);
    review(repo, 'pr-10', false);
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, r);
    expect(r.err).toContain('42-pr-10.md');
  });

  it('refuses a review whose first line is not a tree echo, and takes one after a blank line', () => {
    const repo = shipRepo();
    write(repo.clone, '.review_state/42-pr-2.md', '');
    expect(run(repo, repo.clone, 'ship.ps1', SHIP).err).toContain(
      "does not start with 'Reviewed tree: <id>'"
    );
    review(repo, 'pr-2', true, 42, '', 'PASS');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, r);
    expect(r.err).toContain("does not start with 'Reviewed tree: <id>'");
    review(repo, 'pr-2', true, 42, '', `\nReviewed tree: ${'b'.repeat(64)}`);
    expect(run(repo, repo.clone, 'ship.ps1', SHIP).code).toBe(0);
  });

  it('counts a missing item whose label is bold', () => {
    const repo = shipRepo();
    review(repo, 'pr-2', true, 42, '- __missing:__ the new stop, in the run note\n');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, r);
    expect(r.err).toContain('1 missing item(s)');
  });

  it('refuses while a missing item has no Call line, and stops at green once it has one', () => {
    const repo = shipRepo();
    review(repo, 'pr-2', true, 42, '- missing: the new stop, in the run note\n');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, r);
    expect(r.err).toContain('1 missing item(s)');
    review(repo, 'pr-2', true, 42, '- missing: none\n');
    expect(run(repo, repo.clone, 'ship.ps1', SHIP).code).toBe(0);
    const withCall = shipRepo(CALL);
    review(withCall, 'pr-2', true, 42, '- missing: the new stop, in the run note\n');
    const ok = run(withCall, withCall.clone, 'ship.ps1', SHIP);
    expect(ok.code, ok.err).toBe(0);
    expect(ok.out).toContain('owner:');
  });

  it('merges on green once a missing item was asked, answered and re-checked as listed', () => {
    const repo = shipRepo(
      'Changed the thing.\n- Asked: rebuild the export module? Answer: yes, in its own issue'
    );
    review(repo, 'pr-1', true, 42, '- missing: the export module, in the run note\n');
    const early = run(repo, repo.clone, 'ship.ps1', SHIP);
    SHIPS_NOTHING(repo, early);
    review(repo, 'pr-2', true, 42, '- listed: the export module\n');
    const r = run(repo, repo.clone, 'ship.ps1', SHIP);
    expect(r.code, r.err).toBe(0);
    expect(r.out).not.toContain('owner:');
    expect(ghLog(repo)).toContain('/merge');
  });

  it('the skill and step 09 still name the line and file ship reads', () => {
    const skill = fs.readFileSync(
      path.join(ROOT, '.claude', 'skills', 'reviewing-prs', 'SKILL.md'),
      'utf8'
    );
    const step = fs.readFileSync(path.join(ROOT, 'pipeline', 'steps', '09-pr-review.md'), 'utf8');
    expect(skill).toContain('`Owner list: checked`');
    expect(skill).toContain('`missing:`');
    expect(step).toContain('`<N>-pr-<round>.md`');
  });

  it('-Merge refuses when the newest PR review has no owner list check', () => {
    const repo = shipRepo(CALL);
    shippedHead(repo, (sha) => `${CALL} Owner: merge ${sha}`);
    review(repo, 'pr-2', false);
    const r = run(repo, repo.clone, 'ship.ps1', MERGE, { STUB_OPEN_PR: '77' });
    expect(r.code).toBe(1);
    expect(r.err).toContain('Owner list: checked');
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
