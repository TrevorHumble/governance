# 07-issue-review

Start two fresh reviewers in one message: one on the `issue-reviewer` seat, with the `reviewing-issues` skill, on the issue; and one on the `code-reviewer` seat, with the `reviewing-architecture` skill, on the plan. Hand each a separate briefing, with none of your reasoning: `standards/reviewing.md` § "Independence". The architecture specialist's briefing carries the plan, a neutral summary of the components the plan adds or changes, and the repo's top-level listing (`git ls-tree --name-only HEAD`); the reviewer reads `DESIGN.md`.

Fix every `blocker:` and answer every `question:` from either reviewer, then re-check per `standards/reviewing.md` § "Re-check rounds". A fix that adds, removes or rewrites a plan step or its proof also goes to the other reviewer, as an exception to that section, even after a clean pass; this cross-routing ends once a round adds nothing new. A fix that changes a criterion goes back to the owner first: step 05.

On a pass from both (the issue reviewer passes, and no architecture `blocker:` or `question:` is open), clear the label:

```
gh issue edit <N> --remove-label needs-issue-review
```

If the issue reviewer's passing reply ended in an `AWARD hard` line (a re-check repeats it), also run:

```
gh issue edit <N> --add-label hard
```

This moves up only the agents with a `hard` award that you start from now on. The session's own seat stays.
