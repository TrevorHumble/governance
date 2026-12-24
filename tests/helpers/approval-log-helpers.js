// tests/helpers/approval-log-helpers.js
// Shared setup for the tests that add owner-approved: a chat log in Claude Code's own shape, and a
// run of .claude/hooks/before-issue-create.ps1 against it. Not a .test.js file, so Vitest does not
// collect it.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS } = require('../ps-launcher');

const SCRIPT = path.join(__dirname, '..', '..', '.claude', 'hooks', 'before-issue-create.ps1');
const HANDOFF = '#5 Title: Fix it\nStory: As the owner...\nDone when:\n1. x\nApprove?';

// Call inside a describe: it makes a temp repo with origin o/r and a fake gh, forgets
// past approvals before each test, and removes the repo after.
function approvalLog() {
  let repo;
  let n = 0;
  const human = (text) => ({
    type: 'user',
    uuid: `h-${++n}`,
    origin: { kind: 'human' },
    message: { role: 'user', content: text },
  });
  const said = (text) => ({
    type: 'assistant',
    message: { role: 'assistant', content: [{ type: 'text', text }] },
  });
  const toolResult = () => ({
    type: 'user',
    message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] },
  });
  const tag = (issue = 5, r = 'o/r') => `gh issue edit ${issue} -R ${r} --add-label owner-approved`;

  // Runs the hook on a tag add with a chat log made of the given entries.
  function runLog(command, entries, extra = {}) {
    const log = path.join(repo, `log-${++n}.jsonl`);
    fs.writeFileSync(log, entries.map((e) => JSON.stringify(e)).join('\n') + '\n');
    const r = spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT], {
      input: JSON.stringify({ tool_input: { command }, cwd: repo, transcript_path: log, ...extra }),
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: repo, GOVERNANCE_GH: path.join(repo, 'gh.ps1') },
    });
    expect(r.status).toBe(0);
    const out = JSON.parse((r.stdout || '').trim());
    return {
      decision: out.hookSpecificOutput.permissionDecision,
      shown: out.systemMessage,
      reason: out.hookSpecificOutput.permissionDecisionReason,
    };
  }

  // Forgets which yes tagged which issue.
  const clearApprovals = () =>
    fs.rmSync(path.join(repo, '.run_state'), { recursive: true, force: true });

  beforeAll(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'before-issue-create-yes-'));
    spawnSync('git', ['init', '-q', repo]);
    spawnSync('git', ['-C', repo, 'remote', 'add', 'origin', 'https://github.com/o/r.git']);
    fs.writeFileSync(path.join(repo, 'gh.ps1'), "Write-Output 'Fix it'\n");
  });
  beforeEach(clearApprovals);
  afterAll(() => fs.rmSync(repo, { recursive: true, force: true }));

  return { human, said, toolResult, tag, runLog, clearApprovals, repoDir: () => repo };
}

module.exports = { approvalLog, HANDOFF };
