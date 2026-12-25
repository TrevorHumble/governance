---
name: implementing
description: Use when you are handed a reviewed issue to build, so the work meets its story and the review is uneventful.
metadata:
  reads: 'standards/deciding.md standards/edge-cases.md standards/writing.md .claude/skills/writing-acceptance-criteria/SKILL.md'
---

# Implementing

A fresh reviewer reads your build later. Make that review boring.

## Before you write

Read every prior-art path the issue names, and reuse what is there. Before you call a library or framework API, read its own documentation or source. Memory is often of another version. Read `standards/writing.md`, and write every comment by its rules.

## Build to the review bar

- Take the rows of `standards/edge-cases.md` that fit your inputs. Handle each, or say why it cannot happen.
- Trace one concrete input through the changed code before you say done.
- Search the repo for the words that described the old behavior, and fix each one your change made untrue.

## Decide, and keep going

Technical calls inside the criteria are yours (`standards/deciding.md`, "Decide from the goals"). If a typical user would expect it to work, build it: a slug that mangles punctuation is a bug, not a follow-up.

Ask the owner as `AGENTS.md`, "Working together", says, and about a cost users will feel. Log each ask as `- Asked: <question>` under `## Decisions` in the run note, and add `Answer: <his words>` to that line when he replies; ship stops until then. Put a find there in a user's words: what goes wrong, the test result (or why none), the cause, the fix and its size, and what you would do. Before a trade-off reaches him, look for the design that keeps both. While he is away, a big find outside the story is a `- Call:` line instead. It holds the merge (step 11); if he answers before ship stops for him, make it an `Asked:` line.

## Write it down

Review and commit come after the build, not inside it. Before you call the build done, write under `## Decisions` in your run note (`.run_state/<N>.md`), as shipping copies it: what I changed, then one line under it for each decision, `Asked:` and `Call:` lines included.
