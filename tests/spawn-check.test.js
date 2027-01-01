// tests/spawn-check.test.js
// Tests for .claude/hooks/spawn-check.ps1: a PreToolUse deny on Agent when the spawn's model,
// effort or agent type differs from its seat in seats.json, read from the role tag that starts the description.
'use strict';

const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PS, launcherMissing, skipTitle } = require('./ps-launcher');

const HOOKS = path.join(__dirname, '..', '.claude', 'hooks');
const SCRIPT = path.join(HOOKS, 'spawn-check.ps1');
const { SHIPPED_SEATS: REAL_SEATS } = require('./shipped-seats');
const { CLAUDE_FAMILIES } = require('../scripts/check-seats-core');

// A fixed seats file, so the cases do not move when the shipped seats change.
const SEATS = {
  roles: {
    orchestrator: { agent: 'orchestrator', model: 'claude-sonnet-5-5', effort: 'medium' },
    'issue-reviewer': { agent: 'reviewer', model: 'claude-opus-5-5', effort: 'medium' },
    'code-reviewer': { agent: 'reviewer', model: 'claude-opus-5-5', effort: 'medium' },
    referee: { agent: 'reviewer', model: 'claude-fable-5-1', effort: 'medium' },
  },
  awards: {
    hard: {
      'code-reviewer': { model: 'claude-fable-5-1', effort: 'medium' },
    },
  },
};

let root;

beforeAll(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-'));
  fs.writeFileSync(path.join(root, 'seats.json'), JSON.stringify(SEATS));
  fs.mkdirSync(path.join(root, '.run_state'));
  // An origin, so a bare #N has a repo, and a gh that finds no labels unless a case swaps it.
  spawnSync('git', ['init', '-q', root]);
  spawnSync('git', ['-C', root, 'remote', 'add', 'origin', 'https://github.com/o/r.git']);
  fs.writeFileSync(DEFAULT_GH(), 'exit 0\n');
});

afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const DEFAULT_GH = () => path.join(root, 'gh-none.ps1');
afterEach(() => {
  for (const f of fs.readdirSync(path.join(root, '.run_state'))) {
    fs.rmSync(path.join(root, '.run_state', f), { recursive: true, force: true });
  }
});

// Returns the parsed hookSpecificOutput, or null when the hook printed nothing (an allow).
function run(input, { env = true, project = root, script = SCRIPT } = {}) {
  const childEnv = { ...process.env };
  delete childEnv.CLAUDE_PROJECT_DIR;
  if (env) childEnv.CLAUDE_PROJECT_DIR = project;
  childEnv.GOVERNANCE_GH = process.env.GOVERNANCE_GH || DEFAULT_GH();
  const r = spawnSync(PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script], {
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: childEnv,
  });
  expect(r.status).toBe(0);
  const out = (r.stdout || '').trim();
  return out === '' ? null : JSON.parse(out).hookSpecificOutput;
}

// The agent type defaults to the tagged seat's own, as a real spawn passes it.
const seatAgent = (description) => {
  const role = /^\[([\w-]+)/.exec(description ?? '')?.[1];
  return (SEATS.roles[role] ?? REAL_SEATS.roles[role])?.agent ?? 'general-purpose';
};

const spawn = (description, model, effort, extra = {}, toolExtra = {}) => ({
  hook_event_name: 'PreToolUse',
  tool_name: 'Agent',
  tool_input: {
    description,
    model,
    effort,
    subagent_type: seatAgent(description),
    prompt: 'Go.',
    run_in_background: false,
    ...toolExtra,
  },
  cwd: root,
  ...extra,
});

const maybeDescribe = launcherMissing
  ? describe.skip.bind(describe, skipTitle('spawn-check'))
  : describe;

maybeDescribe('.claude/hooks/spawn-check.ps1: a spawn that matches its seat', () => {
  it('prints nothing for a match, with a trailing description', () => {
    expect(run(spawn('[orchestrator] build #99', 'sonnet', 'medium'))).toBeNull();
    expect(run(spawn('[code-reviewer] review the PR #0', 'opus', 'medium'))).toBeNull();
    expect(run(spawn('[referee] decide', 'fable', 'medium'))).toBeNull();
  });

  it('accepts the hard award values for a hard tag', () => {
    expect(run(spawn('[code-reviewer hard] review #0', 'fable', 'medium'))).toBeNull();
  });

  it('accepts the effort as an object with a level, and a full model ID', () => {
    const input = spawn('[orchestrator] build', 'claude-sonnet-5-5', undefined);
    input.tool_input.effort = { level: 'medium' };
    expect(run(input)).toBeNull();
  });

  it('matches every seat and award in the shipped seats.json', () => {
    const real = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-real-'));
    try {
      fs.writeFileSync(path.join(real, 'seats.json'), JSON.stringify(REAL_SEATS));
      for (const [name, seat] of Object.entries(REAL_SEATS.roles)) {
        const alias = seat.model.split('-')[1];
        expect(run(spawn(`[${name}] x #0`, alias, seat.effort), { project: real })).toBeNull();
      }
      for (const [name, seat] of Object.entries(REAL_SEATS.awards.hard)) {
        const alias = seat.model.split('-')[1];
        expect(run(spawn(`[${name} hard] x #0`, alias, seat.effort), { project: real })).toBeNull();
      }
    } finally {
      fs.rmSync(real, { recursive: true, force: true });
    }
  });
});

// Every reviewer seat with no hard award stays on its seat on a hard run (#231 docs, #234 design,
// skill and security). Roles and families come from the shipped seats, so the seat drill and any
// later seat swap need no change here.
const NO_AWARD = Object.keys(REAL_SEATS.roles).filter(
  (r) => REAL_SEATS.roles[r].agent === 'reviewer' && !(r in REAL_SEATS.awards.hard)
);
for (const role of NO_AWARD) {
  maybeDescribe(`.claude/hooks/spawn-check.ps1: ${role} on a hard run`, () => {
    const family = (seat) => seat.model.split('-')[1];
    const own = REAL_SEATS.roles[role];
    // The model these reviews rode on a hard run before their own seat, else any other family.
    const code = family(
      REAL_SEATS.awards.hard['code-reviewer'] ?? REAL_SEATS.roles['code-reviewer']
    );
    const heavy = code !== family(own) ? code : CLAUDE_FAMILIES.find((f) => f !== family(own));
    let real;

    beforeEach(() => {
      real = fs.mkdtempSync(path.join(os.tmpdir(), `spawn-check-${role}-`));
      fs.writeFileSync(path.join(real, 'seats.json'), JSON.stringify(REAL_SEATS));
    });
    afterEach(() => fs.rmSync(real, { recursive: true, force: true }));

    it(`allows the ${role} seat while the run is hard`, () => {
      const input = spawn(`[${role}] review #77`, family(own), own.effort, { cwd: real });
      expect(run(input, { project: real })).toBeNull();
    });

    it(`denies ${role} on any model but its seat, naming the seat`, () => {
      const input = spawn(`[${role}] review #77`, heavy, own.effort, { cwd: real });
      const res = run(input, { project: real });
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain(
        `The ${role} seat is model ${family(own)}, effort ${own.effort}.`
      );
    });

    it(`denies a hard tag on ${role}, even on its own seat`, () => {
      const input = spawn(`[${role} hard] review #77`, family(own), own.effort, { cwd: real });
      const res = run(input, { project: real });
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain(`'${role} hard' is not a seat`);
    });
  });
}

it('finds the docs and steady seats among the seats with no award', () => {
  expect(NO_AWARD).toEqual(expect.arrayContaining(['docs-reviewer', 'steady-reviewer']));
});

maybeDescribe('.claude/hooks/spawn-check.ps1: the advisor seat', () => {
  const own = REAL_SEATS.roles.advisor;
  const family = own.model.split('-')[1];
  const advise = (model, more = {}) =>
    spawn('[advisor] stuck on #77', model, own.effort, {}, { run_in_background: true, ...more });
  let real;

  beforeEach(() => {
    real = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-advisor-'));
    fs.writeFileSync(path.join(real, 'seats.json'), JSON.stringify(REAL_SEATS));
  });
  afterEach(() => fs.rmSync(real, { recursive: true, force: true }));

  it('allows its seat, in the background too', () => {
    expect(run(advise(family), { project: real })).toBeNull();
  });

  it('denies another model, and names the right one', () => {
    const other = CLAUDE_FAMILIES.find((f) => f !== family);
    const res = run(advise(other), { project: real });
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain(
      `The advisor seat is model ${family}, effort ${own.effort}.`
    );
  });

  it('holds a reviewer seat to its agent type too', () => {
    const input = spawn(
      '[code-reviewer] review #0',
      'opus',
      'medium',
      {},
      {
        subagent_type: 'general-purpose',
      }
    );
    const res = run(input);
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain('subagent_type reviewer');
  });

  it('denies another agent type or none, since read-only comes from the agent file', () => {
    for (const type of ['general-purpose', undefined, ['advisor'], 'Advisor']) {
      const res = run(advise(family, { subagent_type: type }), { project: real });
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain('subagent_type advisor');
    }
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: a spawn that differs from its seat', () => {
  it('denies a wrong model, and names the seat and what was passed', () => {
    const res = run(spawn('[orchestrator] build', 'opus', 'medium'));
    expect(res.hookEventName).toBe('PreToolUse');
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain(
      'The orchestrator seat is model sonnet, effort medium. You passed model opus, effort medium.'
    );
  });

  it('denies a wrong effort', () => {
    const res = run(spawn('[orchestrator] build', 'sonnet', 'high'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain(
      'effort medium. You passed model sonnet, effort high.'
    );
  });

  it('denies a missing model or effort, shown as none', () => {
    const noModel = run(spawn('[orchestrator] build', undefined, 'medium'));
    expect(noModel.permissionDecisionReason).toContain('model none');
    const noEffort = run(spawn('[orchestrator] build', 'sonnet', undefined));
    expect(noEffort.permissionDecisionReason).toContain('effort none');
  });

  it('denies the default seat values on a hard tag, naming the hard seat', () => {
    const res = run(spawn('[code-reviewer hard] review #0', 'sonnet', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain(
      'The code-reviewer hard seat is model fable, effort medium.'
    );
  });

  it('prefixes the reason with the hook name', () => {
    expect(run(spawn('[orchestrator] build', 'opus', 'low')).permissionDecisionReason).toMatch(
      /^spawn-check: /
    );
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: the role tag', () => {
  it('denies a missing tag and lists the roles', () => {
    for (const d of ['build #99', '', '[] build', 'build [orchestrator]', '[Orchestrator] build']) {
      const res = run(spawn(d, 'sonnet', 'medium'));
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain('Start the description with a role tag');
      expect(res.permissionDecisionReason).toContain(
        'Roles: orchestrator, issue-reviewer, code-reviewer, referee'
      );
    }
  });

  it('lets an untagged web-fetch helper read a page, and nothing else that is untagged', () => {
    expect(
      run(spawn('read the render docs', undefined, undefined, {}, { subagent_type: 'web-fetch' }))
    ).toBeNull();
    for (const type of [
      'general-purpose',
      'Web-Fetch',
      'my-plugin:web-fetch',
      undefined,
      null,
      '',
      'web-fetch ',
      ['web-fetch'],
    ]) {
      const res = run(
        spawn('read the render docs', 'sonnet', 'medium', {}, { subagent_type: type })
      );
      expect(res.permissionDecisionReason).toContain('Start the description with a role tag');
    }
  });

  it('still judges a tagged web-fetch spawn against its seat', () => {
    const res = run(
      spawn('[code-reviewer] review #0', 'haiku', 'low', {}, { subagent_type: 'web-fetch' })
    );
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).not.toContain('Start the description');
  });

  it('wants a tag on web-fetch when a repo agent takes that name, in any file, quoted or not', () => {
    const dir = path.join(root, '.claude', 'agents', 'tools');
    fs.mkdirSync(dir, { recursive: true });
    try {
      const lines = [
        'name: web-fetch',
        'name: "web-fetch"',
        "name: 'web-fetch'",
        'name: web-fetch  # reads pages',
      ];
      for (const line of lines) {
        fs.writeFileSync(
          path.join(dir, 'fetcher.md'),
          `---\r\n${line}\r\ntools: Bash\r\n---\r\nGo.\r\n`
        );
        const res = run(
          spawn('read a page', 'sonnet', 'medium', {}, { subagent_type: 'web-fetch' })
        );
        expect(res.permissionDecisionReason).toContain('Start the description with a role tag');
      }
      fs.writeFileSync(path.join(dir, 'fetcher.md'), '---\nname: web-fetcher\n---\n');
      expect(
        run(spawn('read a page', 'sonnet', 'medium', {}, { subagent_type: 'web-fetch' }))
      ).toBeNull();
    } finally {
      fs.rmSync(path.join(root, '.claude'), { recursive: true, force: true });
    }
  });

  it('denies a tag with no description field at all', () => {
    const input = spawn('x', 'sonnet', 'medium');
    delete input.tool_input.description;
    expect(run(input).permissionDecision).toBe('deny');
  });

  it('denies an unknown role, and says which', () => {
    const res = run(spawn('[reviewer] review', 'opus', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain("'reviewer' is not a seat.");
    expect(res.permissionDecisionReason).toContain(
      'Roles: orchestrator, issue-reviewer, code-reviewer, referee'
    );
  });

  it('denies a hard tag for a role with no hard award', () => {
    const res = run(spawn('[referee hard] decide', 'fable', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain("'referee hard' is not a seat.");
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: reviewers spawn in the foreground', () => {
  const noFlag = (description, model, effort) => {
    const input = spawn(description, model, effort);
    delete input.tool_input.run_in_background;
    return input;
  };

  it('denies a reviewer role without run_in_background, and says several still run in parallel', () => {
    const res = run(noFlag('[code-reviewer] review #0', 'opus', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain('run_in_background false');
    expect(res.permissionDecisionReason).toContain('still run in parallel');
  });

  it.each([true, 'false', 0, null])('denies a reviewer when run_in_background is %j', (value) => {
    const input = spawn('[referee] decide', 'fable', 'medium', {}, { run_in_background: value });
    expect(run(input).permissionDecision).toBe('deny');
  });

  it('denies a hard-tagged reviewer in the background too', () => {
    const input = spawn(
      '[code-reviewer hard] review #0',
      'fable',
      'medium',
      {},
      { run_in_background: true }
    );
    expect(run(input).permissionDecision).toBe('deny');
  });

  it('allows a reviewer when run_in_background is exactly false', () => {
    expect(run(spawn('[referee] decide', 'fable', 'medium'))).toBeNull();
  });

  it('leaves a role that is not a reviewer free to run in the background', () => {
    expect(run(noFlag('[orchestrator] build', 'sonnet', 'medium'))).toBeNull();
    const bg = spawn('[orchestrator] build', 'sonnet', 'medium', {}, { run_in_background: true });
    expect(run(bg)).toBeNull();
  });

  it('reads the reviewer roles from seats.json, not from a list in the hook', () => {
    const own = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-own-'));
    try {
      fs.writeFileSync(
        path.join(own, 'seats.json'),
        JSON.stringify({
          roles: {
            auditor: { agent: 'reviewer', model: 'claude-opus-5-5', effort: 'medium' },
            referee: { agent: 'referee', model: 'claude-opus-5-5', effort: 'medium' },
          },
        })
      );
      const bg = (d, type) =>
        spawn(d, 'opus', 'medium', {}, { run_in_background: true, subagent_type: type });
      expect(
        run(bg('[auditor] check', 'reviewer'), { project: own, env: true }).permissionDecision
      ).toBe('deny');
      expect(run(bg('[referee] check', 'referee'), { project: own, env: true })).toBeNull();
    } finally {
      fs.rmSync(own, { recursive: true, force: true });
    }
  });

  it('checks the seat after the foreground rule', () => {
    const res = run(spawn('[referee] decide', 'opus', 'medium'));
    expect(res.permissionDecisionReason).toContain('The referee seat is model fable');
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: a reviewer on the session model', () => {
  const turn = (model) =>
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', model } });
  const withTranscript = (lines, description, model, effort) => {
    const file = path.join(root, `session-${Math.random().toString(36).slice(2)}.jsonl`);
    fs.writeFileSync(file, lines.join('\n') + '\n');
    return spawn(description, model, effort, { transcript_path: file });
  };

  it('allows a reviewer whose seat model is the one the session runs on', () => {
    expect(
      run(withTranscript([turn('claude-opus-5-5')], '[code-reviewer] review #0', 'opus', 'medium'))
    ).toBeNull();
    expect(
      run(
        withTranscript(
          [turn('claude-fable-5-1')],
          '[code-reviewer hard] review #0',
          'fable',
          'medium'
        )
      )
    ).toBeNull();
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: the hard label', () => {
  const stubWith = (body) => {
    const stub = path.join(root, 'gh-label.ps1');
    fs.writeFileSync(stub, body);
    process.env.GOVERNANCE_GH = stub;
  };
  // A gh that answers 'hard' for the issues listed, nothing for any other, and logs each call.
  const log = () => path.join(root, 'gh-calls.txt');
  const hardFor = (...issues) =>
    stubWith(
      `Add-Content -LiteralPath '${log()}' -Value ($args -join ' ')\n` +
        issues
          .map(
            (i) => `if (($args -join ' ') -ceq 'api repos/${i} --jq .labels[].name') { 'hard' }\n`
          )
          .join('') +
        'exit 0\n'
    );
  const calls = () =>
    fs.existsSync(log()) ? fs.readFileSync(log(), 'utf8').trim().split(/\r?\n/) : [];
  afterEach(() => {
    delete process.env.GOVERNANCE_GH;
    fs.rmSync(log(), { force: true });
  });

  it('denies an untagged spawn naming an issue labeled hard, reading it from the origin repo', () => {
    hardFor('o/r/issues/42');
    const res = run(spawn('[code-reviewer] review #42', 'opus', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain(
      'Issue #42 is labeled hard. Tag it [code-reviewer hard].'
    );
    expect(calls()).toEqual(['api repos/o/r/issues/42 --jq .labels[].name']);
  });

  it('lets an untagged spawn through when its issue has no hard label', () => {
    hardFor('o/r/issues/42');
    expect(run(spawn('[code-reviewer] review #7', 'opus', 'medium'))).toBeNull();
  });

  it('reads owner/name#N in its own repo, and #042 as #42', () => {
    hardFor('x/y/issues/7', 'o/r/issues/42');
    expect(
      run(spawn('[code-reviewer] review x/y#7', 'opus', 'medium')).permissionDecisionReason
    ).toContain('Issue x/y#7 is labeled hard.');
    expect(run(spawn('[code-reviewer] review #042', 'opus', 'medium')).permissionDecision).toBe(
      'deny'
    );
  });

  it('moves up a spawn naming a PR and a hard issue', () => {
    hardFor('o/r/issues/42');
    expect(run(spawn('[code-reviewer] PR #240 for #42', 'opus', 'medium')).permissionDecision).toBe(
      'deny'
    );
  });

  it('never reads #0, so a spawn with no issue of its own passes even when gh fails', () => {
    stubWith(`Add-Content -LiteralPath '${log()}' -Value 'called'\nexit 1\n`);
    expect(run(spawn('[code-reviewer] skill pass #0', 'opus', 'medium'))).toBeNull();
    expect(calls()).toEqual([]);
  });

  it('denies an award role that names no issue, tagged or not', () => {
    for (const [d, m] of [
      ['[code-reviewer] review', 'opus'],
      ['[code-reviewer hard] review', 'fable'],
    ]) {
      const res = run(spawn(d, m, 'medium'));
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain('#0 if it has none');
    }
  });

  it('makes no read for a hard-tagged spawn', () => {
    stubWith(`Add-Content -LiteralPath '${log()}' -Value 'called'\nexit 1\n`);
    expect(run(spawn('[code-reviewer hard] review #42', 'fable', 'medium'))).toBeNull();
    expect(calls()).toEqual([]);
  });

  it('denies an untagged spawn when a read fails, even if another issue read clean', () => {
    stubWith("if (($args -join ' ') -like '*issues/7 *') { exit 1 }\nexit 0\n");
    for (const d of ['[code-reviewer] review #7', '[code-reviewer] PR #42 for #7']) {
      const res = run(spawn(d, 'opus', 'medium'));
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toContain(
        'could not be read. Drop any #N that is not an issue and try again'
      );
    }
  });

  it('denies an untagged spawn when gh cannot start', () => {
    process.env.GOVERNANCE_GH = path.join(root, 'no-such-gh.exe');
    const res = run(spawn('[code-reviewer] review #42', 'opus', 'medium'));
    expect(res.permissionDecision).toBe('deny');
    expect(res.permissionDecisionReason).toContain('could not be read');
  });

  it('shares one 5-second deadline across reads, so two 3-second reads deny', () => {
    // Each read alone fits in 5 seconds; only a shared deadline stops the second.
    stubWith('Start-Sleep -Seconds 3\nexit 0\n');
    const started = Date.now();
    const res = run(spawn('[code-reviewer] PR #42 for #7', 'opus', 'medium'));
    expect(res.permissionDecisionReason).toContain('could not be read');
    expect(Date.now() - started).toBeLessThan(8000);
  });

  it('matches the hard label in any case', () => {
    stubWith("'Hard'\nexit 0\n");
    expect(run(spawn('[code-reviewer] review #42', 'opus', 'medium')).permissionDecision).toBe(
      'deny'
    );
  });

  it('leaves a role the award does not cover on its seat with no read', () => {
    stubWith(`Add-Content -LiteralPath '${log()}' -Value 'called'\nexit 1\n`);
    expect(run(spawn('[issue-reviewer] look #42', 'opus', 'medium'))).toBeNull();
    expect(calls()).toEqual([]);
  });

  it('reads nothing from .run_state, so a leftover hard marker changes no spawn', () => {
    fs.writeFileSync(path.join(root, '.run_state', 'hard-42'), '');
    fs.writeFileSync(path.join(root, '.run_state', 'hard'), '42');
    hardFor();
    expect(run(spawn('[code-reviewer] review #42', 'opus', 'medium'))).toBeNull();
    expect(run(spawn('[code-reviewer] review #0', 'opus', 'medium'))).toBeNull();
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: project root and failure modes', () => {
  it('falls back to the input cwd when CLAUDE_PROJECT_DIR is unset', () => {
    expect(run(spawn('[orchestrator] build', 'sonnet', 'medium'), { env: false })).toBeNull();
    expect(
      run(spawn('[orchestrator] build', 'opus', 'medium'), { env: false }).permissionDecision
    ).toBe('deny');
  });

  it('allows, printing nothing, on empty input, null, and input with no tool_input', () => {
    expect(run('')).toBeNull();
    expect(run('  \n')).toBeNull();
    expect(run('null')).toBeNull();
    expect(run({ hook_event_name: 'PreToolUse' })).toBeNull();
  });

  it('denies, failing closed, when the input is not empty but cannot be parsed', () => {
    for (const bad of ['not json at all', '{"tool_input": {', '<xml/>']) {
      const res = run(bad);
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toBe(
        'spawn-check: The spawn input was unreadable. Try again.'
      );
    }
  });

  it('allows when seats.json cannot be read', () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-empty-'));
    try {
      expect(run(spawn('[orchestrator] build', 'opus', 'low'), { project: empty })).toBeNull();
    } finally {
      fs.rmSync(empty, { recursive: true, force: true });
    }
  });

  it('still denies, with one generic line, when notes.md cannot be read', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-lone-'));
    try {
      const lone = path.join(dir, 'spawn-check.ps1');
      fs.copyFileSync(SCRIPT, lone);
      fs.copyFileSync(path.join(HOOKS, 'hook-core.ps1'), path.join(dir, 'hook-core.ps1'));
      const res = run(spawn('[orchestrator] build', 'opus', 'medium'), { script: lone });
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toBe('spawn-check: denied; see .claude/hooks/notes.md.');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('denies, with one generic line, when hook-core.ps1 cannot be loaded', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-nocore-'));
    try {
      const lone = path.join(dir, 'spawn-check.ps1');
      fs.copyFileSync(SCRIPT, lone);
      const res = run(spawn('[orchestrator] build', 'sonnet', 'medium'), { script: lone });
      expect(res.permissionDecision).toBe('deny');
      expect(res.permissionDecisionReason).toBe('spawn-check: denied; see .claude/hooks/notes.md.');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: the approval gate on the issue review', () => {
  let gated;
  const stubWith = (body) => {
    const stub = path.join(gated, 'gh-stub.ps1');
    fs.writeFileSync(stub, body);
    process.env.GOVERNANCE_GH = stub;
  };
  const review = (description = '[issue-reviewer] review issue #42') =>
    run(spawn(description, 'opus', 'medium'), { project: gated });

  beforeAll(() => {
    gated = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-gate-'));
    fs.writeFileSync(path.join(gated, 'seats.json'), JSON.stringify(SEATS));
    fs.mkdirSync(path.join(gated, '.claude'));
    fs.writeFileSync(
      path.join(gated, '.claude', 'settings.json'),
      JSON.stringify({
        hooks: { PreToolUse: [{ hooks: [{ command: '.claude/hooks/before-issue-create.ps1' }] }] },
      })
    );
    spawnSync('git', ['init', '-q', gated]);
    spawnSync('git', ['-C', gated, 'remote', 'add', 'origin', 'https://github.com/o/r.git']);
  });
  afterEach(() => delete process.env.GOVERNANCE_GH);
  afterAll(() => fs.rmSync(gated, { recursive: true, force: true }));

  it('lets an approved issue through, reading its labels from the origin repo', () => {
    stubWith(
      "if (($args -join ' ') -cne 'api repos/o/r/issues/42 --jq .labels[].name') { exit 1 }\n" +
        "Write-Output 'bug'\nWrite-Output 'owner-approved'\n"
    );
    expect(review()).toBeNull();
  });

  it("denies an issue without the label, and says it needs the owner's approve", () => {
    stubWith("Write-Output 'needs-issue-review'\n");
    const out = review();
    expect(out.permissionDecision).toBe('deny');
    expect(out.permissionDecisionReason).toContain('#42 is not approved');
    expect(out.permissionDecisionReason).toContain("owner's approve");
  });

  it('denies a spawn that names no issue, or only #0', () => {
    stubWith("Write-Output 'owner-approved'\n");
    expect(review('[issue-reviewer] review the issue').permissionDecisionReason).toContain('#<N>');
    expect(review('[issue-reviewer] review #0').permissionDecisionReason).toContain(
      'Name the one issue'
    );
  });

  it('reads the labels once when the issue review has a hard award too', () => {
    const seats = path.join(gated, 'seats.json');
    const awarded = JSON.parse(JSON.stringify(SEATS));
    awarded.awards.hard['issue-reviewer'] = { model: 'claude-fable-5-1', effort: 'medium' };
    fs.writeFileSync(seats, JSON.stringify(awarded));
    const log = path.join(gated, 'gh-calls.txt');
    try {
      stubWith(
        `Add-Content -LiteralPath '${log}' -Value 'called'\nWrite-Output 'owner-approved'\n`
      );
      expect(review()).toBeNull();
      expect(fs.readFileSync(log, 'utf8').trim().split(/\r?\n/)).toEqual(['called']);
      stubWith("Write-Output 'owner-approved'\nWrite-Output 'hard'\n");
      expect(review().permissionDecisionReason).toContain('Issue #42 is labeled hard.');
      // gh that cannot start at all still denies, through both checks.
      process.env.GOVERNANCE_GH = path.join(gated, 'no-such-gh.exe');
      expect(review().permissionDecisionReason).toContain('could not be read');
    } finally {
      fs.writeFileSync(seats, JSON.stringify(SEATS));
      fs.rmSync(log, { force: true });
    }
  });

  it('denies when the lookup fails or runs past 5 seconds', () => {
    stubWith('exit 1\n');
    expect(review().permissionDecisionReason).toContain('could not be read');
    stubWith("Start-Sleep -Seconds 8\nWrite-Output 'owner-approved'\n");
    const started = Date.now();
    expect(review().permissionDecision).toBe('deny');
    expect(Date.now() - started).toBeLessThan(8000);
  });

  it('does not gate other roles, or a repo whose settings do not wire before-issue-create.ps1', () => {
    stubWith('exit 1\n');
    expect(
      run(spawn('[code-reviewer hard] review #42', 'fable', 'medium'), { project: gated })
    ).toBeNull();
    expect(run(spawn('[issue-reviewer] review #42', 'opus', 'medium'))).toBeNull();
  });
});

maybeDescribe('.claude/hooks/spawn-check.ps1: which issue the gate reads', () => {
  let gated;
  beforeAll(() => {
    gated = fs.mkdtempSync(path.join(os.tmpdir(), 'spawn-check-which-'));
    fs.writeFileSync(path.join(gated, 'seats.json'), JSON.stringify(SEATS));
    fs.mkdirSync(path.join(gated, '.claude'));
    fs.writeFileSync(
      path.join(gated, '.claude', 'settings.json'),
      '"hooks/before-issue-create.ps1"'
    );
    spawnSync('git', ['init', '-q', gated]);
    const stub = path.join(gated, 'gh-stub.ps1');
    // Approved only when the call is exactly the expected one for o/r#42 or x/y#7.
    fs.writeFileSync(
      stub,
      "$a = $args -join ' '\n" +
        "if ($a -ceq 'api repos/o/r/issues/42 --jq .labels[].name' -or $a -ceq 'api repos/x/y/issues/7 --jq .labels[].name') { Write-Output 'owner-approved'; exit 0 }\n" +
        "Write-Output 'owner-approved'\nexit 3\n"
    );
    process.env.GOVERNANCE_GH = stub;
  });
  afterAll(() => {
    delete process.env.GOVERNANCE_GH;
    fs.rmSync(gated, { recursive: true, force: true });
  });
  const review = (d) => run(spawn(d, 'opus', 'medium'), { project: gated });
  const setOrigin = (url) => {
    spawnSync('git', ['-C', gated, 'remote', 'remove', 'origin']);
    spawnSync('git', ['-C', gated, 'remote', 'add', 'origin', url]);
  };

  it('reads an owner/name#N from the description over the origin repo', () => {
    setOrigin('https://github.com/a/b.git');
    expect(review('[issue-reviewer] review x/y#7')).toBeNull();
    expect(review('[issue-reviewer] review #7').permissionDecision).toBe('deny');
  });

  it('denies a description that names two issues', () => {
    setOrigin('https://github.com/o/r.git');
    expect(review('[issue-reviewer] after #12, review #42').permissionDecisionReason).toContain(
      'one issue'
    );
    expect(review('[issue-reviewer] review #42, #42 again')).toBeNull();
  });

  it('denies an origin that would add words to the gh command line', () => {
    setOrigin('https://github.com/o/r --jq "\\"owner-approved\\"" -H "x:');
    expect(review('[issue-reviewer] review #42').permissionDecision).toBe('deny');
  });
});
