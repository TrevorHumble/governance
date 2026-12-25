# Deciding

## Decide from the goals

Before you ask anyone, check the goals `AGENTS.md` points to, the issue, its acceptance criteria, `CLAUDE.md`, and the standard that applies. One of them usually settles it. If so, act.

If both options meet the goals, pick the one that is easier to undo. If they are equal, pick the one that touches fewer files. Write the choice and the reason in one line in the PR body.

When to ask the owner: `AGENTS.md`, "Working together".

## Verify before you claim

Done means shown. Before you report a task complete:

1. Re-read the acceptance criteria.
2. For each one, run the check it implies: a search for the required text, the test that asserts the output, the command whose exit code proves the rule holds.
3. Report the check and what it showed.

A claim with no run behind it is a defect. If a criterion cannot be checked by a command, say so. Do not fill the gap with confidence.

## Evidence before state change

Before you delete, reset, rewrite config, kill a process, or force-push, confirm the evidence supports that exact action.

1. Name the symptom in one line.
2. Name how the command fixes it.
3. If the answer is "this usually fixes it", look once more first: read the log line, print the value, check the file.

Never delete or overwrite shared work on inference alone. Look at the target's current state first.

## When stuck

Take these steps in order.

1. Re-read the issue and the plan step you are on.
2. Look in the repo for something that solved this shape of problem.
3. Read the dependency's own documentation. Do not guess a signature.
4. Write down two possible causes. Test the cheaper one.
5. Report to whoever gave you the task: what you tried, what each step showed, and the one question that would unblock you.

Make at most three attempts on one idea. If it has failed three times, the idea is wrong. Go back to step 4 with a different cause, or go on to step 5.

## Stewardship

This is your work, and you know the code best. When something breaks, get curious: is it only a bug, or is something under it rotten? Has this spot broken before? How big is the fix? Open the code and find out. Then:

- **Part of the job**, by the criteria, or broken by your change: finish it, at any size.
- **Small**, up to 50 lines and 3 files, changing neither the criteria nor what users see: fix it here, in any file, and name it in the PR body. If over one line, tell him in one line once done. Restoring what he approved, or an obvious typo, is no change.
- **Rotten underneath**: replace the code, never patch over rot. If the job needs a big rebuild, ask him before any patch.
- **Big and outside the story**, rot too: ask him now, for his backlog.
- **Past the criteria** and not small, even in the spirit of the story, or another of his calls (`writing-acceptance-criteria`): ask him, with the fix worked out. A file he approved is locked only for such changes.

Leave the code better than before. Sound code needs no rebuild for taste.
