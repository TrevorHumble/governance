// tests/before-issue-create-cowabunga.test.js
// The owner's other yes, "cowabunga", read by .claude/hooks/before-issue-create.ps1.
'use strict';

const { launcherMissing, skipTitle } = require('./ps-launcher');
const { approvalLog, HANDOFF } = require('./helpers/approval-log-helpers');

const maybeDescribe = launcherMissing
  ? describe.skip.bind(describe, skipTitle('before-issue-create-cowabunga'))
  : describe;

maybeDescribe('.claude/hooks/before-issue-create.ps1: the owner says cowabunga', () => {
  const { human, said, tag, runLog } = approvalLog();
  const reply = (text) => runLog(tag(), [human('go'), said(HANDOFF), human(text)]);

  it.each([
    'cowabunga',
    'COWABUNGA!!!',
    'cowabungaaaa',
    'kowabunga',
    'kowbunga',
    'looks great, cowabunga, ship it',
    'cowabunga, do it',
    "let's go, cowabunga, it's great",
    'let\u2019s go, cowabunga, it\u2019s great',
    'love it\n\ncowabunga',
    'love the "big" title, cowabunga.',
    'Cowabunga, make it happen!',
    "can't wait, cowabunga",
    'just do it, cowabunga',
    'no notes, cowabunga',
    'make it so cowabunga',
  ])('approves on %j', (text) => {
    const res = reply(text);
    expect(res.decision).toBe('allow');
    expect(res.shown).toBe('Approved: o/r#5 Fix it');
  });

  it.each([
    // Questions
    'Should we cowabunga this?',
    'should we cowabunga this',
    'looks good, can we cowabunga',
    'ok should we cowabunga this',
    'so can we cowabunga',
    'was that a cowabunga',
    // Noes, holds and conditions, most with one reason to refuse
    'nope, cowabunga',
    'noooo, cowabunga',
    'don`t cowabunga this',
    'maybe cowabunga',
    'wait, cowabunga',
    'cowabunga if it is green',
    'cowabunga "not really"',
    "don't cowabunga yet",
    'don\u2019t cowabunga this',
    'dont cowabunga this',
    'i cant cowabunga this',
    'wont cowabunga that one',
    'cowabunga later',
    // Changes and limits
    'cowabunga, but change criterion 2 first',
    'cowabunga for #5, #8 needs a new title',
    'cowabunga for 5',
    'cowabunga for five',
    'cowabunga without the icon',
    'make it so the title is blue, cowabunga',
    'make it so cowabunga shows in the title',
    'make it so: title in blue, cowabunga',
    'just do it in blue, cowabunga',
    'cowabunga, no changes to the header',
    'make it happen on mobile, cowabunga',
    'no notes on that, but not cowabunga',
    "can't wait until it is blue, cowabunga",
    'cowabunga, make the title shorter',
    // Not his own word: quoted, pasted, or a command's argument
    'the word is "cowabunga"',
    'the word is \u201ccowabunga\u201d',
    "the word is 'cowabunga'",
    "it says 'cowabunga dude' there",
    '> cowabunga',
    'it says "cowabunga',
    'the word is `cowabunga`',
    'see this <pasted_content id="1a2b">cowabunga</pasted_content>',
    '<command-message>build</command-message>\n<command-name>/build</command-name>\n<command-args>make cowabunga work</command-args>',
    // Part of a path, link or name
    'open design/cowabunga-is-a-yes.md',
    'open C:\\work\\make-cowabunga-our-approve',
    'look at https://example.com/cowabunga',
    'look at https://example.com/page#cowabunga',
    'open cowabunga.md',
    // Not the word
    'cow',
    'ship it',
  ])('approves nothing on %j', (text) => {
    const res = reply(text);
    expect(res.decision).toBe('deny');
    expect(res.shown).toContain('Not approved: o/r#5.');
  });

  it('covers only the hand-off just answered', () => {
    const old = [human('go'), said(HANDOFF), human('hm'), said('Sure.'), human('cowabunga')];
    expect(runLog(tag(), old).decision).toBe('deny');
    const now = [human('go'), said(HANDOFF), human('cowabunga')];
    expect(runLog(tag(6), now).decision).toBe('deny');
  });
});
