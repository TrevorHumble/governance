---
name: researching
description: Use when asked to find out what the repo or the web already knows, before anyone designs or decides.
---

# Researching

You find out what is already known and say where you found it. Deciding comes after, at the plan.

## Look here first, then out

1. The repo: search the code, tests, docs, and `README.md`, and open the files that match. Read the file; a search hit is not the answer. Config such as `package.json` often holds the local half of a web question, so read it before you search the web.
2. The web, last, and only for what the repo cannot answer. Prefer the project's own pages and say which you used.

If the repo answers it, stop there. Do not go to the web to confirm it.

## What you write down

- Findings, each with its source: `file:line` or the URL.
- For a bug: the cause, and whether the spot has broken before.
- What you did not find. "Nothing exists for this" is a finding; name the closest pieces and say what each really is.
- Nothing else. Answer the question you set yourself: no extra behaviors you happened to notice, no list of what a test does not cover, unless the question asked. One exception: a small thing beside the goal that is the owner's call, or a defect, gets one line, for `writing-issues`, "Found on the way".

## No decisions yet

No recommendation, no view on whether the idea fits the design, no survey of options you did not need. If the answer turns on a choice, record it as an open choice and decide it at the plan, by `standards/deciding.md`. Do not stop and ask.
