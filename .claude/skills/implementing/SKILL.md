---
name: implementing
description: Use when you are handed a reviewed issue to build, so the work meets its story and the review is uneventful.
metadata:
  reads: 'standards/deciding.md standards/edge-cases.md .claude/skills/writing-acceptance-criteria/SKILL.md'
---

# Implementing

You have a reviewed issue, and the build is yours. A fresh reviewer reads it later. Build it so that review is boring.

## Before you write

Read every prior-art path the issue names, and reuse what is there. Before you call a library or framework API, read its own documentation or source. Memory is often of another version.

## Build to the review bar

- Take the rows of `standards/edge-cases.md` that fit your inputs. Handle each, or say why it cannot happen.
- Trace one concrete input through the changed code before you say done.
- Search the repo for the words that described the old behavior, and fix each one your change made untrue.

## Decide, and keep going

Technical calls inside the criteria are yours (`standards/deciding.md`, "Decide from the goals"). Would a typical user expect it to work? Then build it: a slug that mangles punctuation is a bug, not a follow-up.

Ask the owner as `AGENTS.md`, "Working together", says: in chat, the moment you find it. Log an ask whose answer could change this change as `- Asked: <question>` under `## Decisions` in the run note, add `Answer: <his words>` to that line when he replies, and keep building what does not wait on it; ship stops while one has no answer. Log any other ask, dated, in the issue's note, with his answer. Before a trade-off reaches him, look for the design that keeps both. He reads `- Call: <what and why>` lines to push back, and sends you back for a small fix ("Stay in scope") or anything in the spirit of the story, so do those first, asking him when the fix touches his ground. A Call, written when found, is what only he can settle, such as an open ask or a cost users will feel. It holds the merge (step 11).

## Write it down

Review and commit come after the build, not inside it. Before you call the build done, write these down, so shipping can copy them as written:

- Under `## Decisions` in your run note (`.run_state/<N>.md`): what I changed, then one line under it for each decision, `Asked:` and `Call:` lines included.
- On the issue, under `## Notes`, as `reporting-a-defect` says, or "none".
