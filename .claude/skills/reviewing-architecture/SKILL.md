---
name: reviewing-architecture
description: Use when reviewing a plan, or the built code at PR review, against the repo's components, layers and recorded decisions.
metadata:
  reads: 'standards/reviewing.md DESIGN.md repo-profile.json'
---

# Reviewing architecture

Read `standards/reviewing.md` first. You get either the plan or the built code. Read `DESIGN.md` and `design/`, and any archive `DESIGN.md` links to when the change touches older decisions.

## Checks

1. **No duplicate component.** Name the existing component that does the job, and ask for reuse.
2. **Layer fit.** Each layer holds one kind of work. A screen that reaches past the layer below is one violation; a rule in a layer with no rules of that kind, such as a business rule in a database view, is another. Name the layer and the work the layer holds.
3. **Placement.** A new component that fits no layer is a `blocker:`; name the right layer.
4. **Big files.** On a plan, open each file the plan grows and judge from the plan whether the file would go past `fileSize.limit` in `repo-profile.json`. At PR review, the briefing lists each grown file past the limit. For each file, propose a split, or the reason the file is one job; the author records the reason in `fileSize.allowed`.
5. **Recorded decisions.** A decision is a choice that gave up an alternative named in the plan or issue. Making or undoing one with no `design/` record is a `blocker:` naming the choice and the later change that would undo it unseen. Skip this where the repo has no `DESIGN.md`, or on a plan when a plan step writes the record. A decision a check could guard, with no guarding check, is a `nitpick:` naming the check.
6. **Separable deferrals.** The criteria pass without the deferred work. A button that ships while the backing work is deferred does nothing visible to the user.

Name each problem and the existing component the problem collides with. Do not write a revised plan; the author redesigns.

## Owner calls

A fix that drops or rewords a criterion, or leaves deferred work unseparated, is the owner's call: prefer a plan fix, and where only a criterion change will do, raise a `question:` (as `reviewing-issues` does) instead of a `blocker:`.

## Long-term fit

Picture the design six months on. What does the design couple that should be separate? What becomes hard to change? What would a strong architect do? Checks catch broken rules; you judge conceptual integrity, and whether each part sits at the right level of abstraction. Design and security have dedicated reviewers.
