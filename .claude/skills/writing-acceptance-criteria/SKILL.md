---
name: writing-acceptance-criteria
description: Use when writing or changing the "Done when" list of an issue.
---

# Writing acceptance criteria

The owner brings the vision and approves the criteria. You turn the vision into criteria that say what the user should be able to do. Get them right, because later agents will reason from them.

## What one looks like

A plain "Done when" sentence, yes or no. Check it by looking at something, or by running a named command. No Given/When/Then.

- Yes: "The page shows the saved recipe's title." "`npm run check:budget` passes."
- No: "feels fast", "root cause documented", "tests cover it", "no duplicated logic remains". Say what someone would see instead, or drop it.

## Carry the intent

Make the first criterion the story's why, as something to look at. The rest serve it. An agent who meets a case nobody listed can then decide from that line.

## Name the failure

Where the change can fail, one criterion says what fails or is refused, and what the user sees.

## Keep it small

Three to six criteria. Add no design the owner did not ask for (approval records, retries, offline, duplicates) unless the story needs it. Before adding a case, check whether a criterion already covers it; two that say the same thing become one.

Never fence the diff ("touches only this file"). Say what the user sees stays the same; a fence blocks the fixes `standards/deciding.md`, "Stewardship", asks for.

## Whose call

The owner's ground is changes to the interface (how it looks, how it works, what it says), the story, the criteria, the North Star, what to build, whether a `Found:` criterion stays (`writing-issues`), anything that spends money, publishes, deletes the owner's data or cannot be undone, and any rule cut or cap raise `AGENTS.md` reserves. Write those from the owner's words. A changed criterion follows the hand-off step.

Records of how the product works (notes, docs, comments, plans) are yours to write and keep true. Something a change made wrong is never an owner's call; when its fix touches his ground, ask him, as `AGENTS.md`, "Working together", says. Everything else is yours to decide.
