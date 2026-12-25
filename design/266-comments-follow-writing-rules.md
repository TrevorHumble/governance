## The PR reviewer judges code comments

2026-12-24, #266

Decided: The builder and the PR reviewer both read `standards/writing.md`. The PR reviewer judges comments, not the design reviewer, and a breach is a `blocker:`, though the same breach in a doc stays a `minor:`. Headers and docstrings have a separate rule there.

Why: The owner wants comments that read like a person wrote them, and none that breaks a rule to merge. Only a `blocker:` gets its fix checked.

Gave up: A `minor:`, which costs no re-check, but nobody confirms the fix. Two reviewers judging comments. The docs reviewer as the judge, since docs review is skipped on a diff with no docs. One rule for every comment, which would block honest usage headers and `@param` lines.
