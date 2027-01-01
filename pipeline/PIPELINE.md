# PIPELINE

## Hard test

A task is hard, and the reviewers run on the `hard` award in `seats.json`, when any condition below is true.

- The task needs math past high school competition level, or a famously hard algorithm, such as two people editing one document at once.
- A mistake risks a loss outside git, such as user data, someone else's work, money or a public post.
- Your initial research leads you to suspect a risk that the scope of work is deeper and more pervasive than the issue suggests. Examples include, among others:
  - a. A request that reaches into numerous features, like adding undo.
  - b. A failure that comes and goes, like a login that fails once in fifty tries.
  - c. A simple-sounding operation with many hidden edge cases, like welding overlapping curves.
- The owner marks the task hard.

Step 05 judges the research condition from what step 03 found.

If it is hard, only reviewers with a `hard` award in `seats.json` move up, and your seat stays. `npm run check:seats` rejects an award for a role that is not a reviewer.

Mid-run, it is hard when the same finding fails review three times. Then commit the attempt to the branch as a wip commit naming the issue, and revert it in a second commit, so the attempt stays in history and the tree is back where step 08 began. Add the `hard` label (`gh issue edit <N> --add-label hard`), a pipeline call. Restart step 08 from the issue, starting each reviewer with a `hard` award on that award from then on, as above. Only `Advisor:` lines, and `Asked:` and `Call:` lines still true without the attempt, carry over. Nothing goes back to the owner.

## The steps

Run these twelve steps in order. Each line says what the step is for and what it hands on. The step file says how. Read a step's file when you reach it, not before.

1. **Isolate** (`pipeline/steps/01-isolate.md`). Work in your own worktree, cut from the current default branch, never the shared checkout. Hands on: a clean, current tree.
2. **Sync** (`pipeline/steps/02-sync.md`). Pull the parent governance's updates, which land on a later run. Hands on: the rules in the tree.
3. **Research** (`pipeline/steps/03-research.md`). Look at what this repo already has first, and the web last. Hands on: what you found and where.
4. **Pre-review** (`pipeline/steps/04-pre-review.md`). A repo with a pre-review surface settles it with the owner first. Others skip to step 5. Hands on: the owner's settled answer, or nothing.
5. **Hand-off** (`pipeline/steps/05-hand-off.md`). Write the draft into the run's issue, then one short message to the owner: number, title, story, criteria, whether it is hard, token change, any proposed cut. Hands on: an issue waiting for the owner's approve.
6. **Issue** (`pipeline/steps/06-issue.md`). After the owner's approve, the issue gets its tag. Hands on: an approved issue.
7. **Issue review** (`pipeline/steps/07-issue-review.md`). A fresh reviewer reads the issue, and the architecture specialist reviews its plan, at the same time. Hands on: a passing issue.
8. **Implement** (`pipeline/steps/08-implement.md`). You build what the issue asks, by the `implementing` skill. Hands on: the change.
9. **PR review** (`pipeline/steps/09-pr-review.md`). Review, fix, and re-check until it passes. Hands on: a passing change.
10. **Commit** (`pipeline/steps/10-commit.md`). Commit the change, naming the issue. Hands on: a commit.
11. **Ship** (`pipeline/steps/11-ship.md`). Open the PR; merge on green, or on the owner's merge for calls. Hands on: a merged change.
12. **Report** (`pipeline/steps/12-report.md`). Tell the owner what happened and what needs them, using `pipeline/report-template.md`. Hands on: the report.

## The configuration lane

A model swap, which only changes provider, model, or effort values in `seats.json`, runs steps 1, 10, 11, and 12, with no issue and no review. Cite the standing "Seat changes" issue, #111, in the commit.

An edit that only touches a skill the owner starts (the `notCounted` folders in `governance-manifest.json`) runs the same steps plus one `reviewing-skills` pass, and its commit cites no issue. Fix the pass's findings and merge, with no re-check round, even for a `blocker:`. That is an exception to `standards/reviewing.md` § "Re-check rounds".

`npm run check:seats` decides whether a PR qualifies, against the PR base, and names the path that keeps it out. A PR with anything else runs all twelve steps.

## When you are unsure

Before you ask the owner anything, follow `standards/deciding.md`.
