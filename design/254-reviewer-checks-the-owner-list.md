## The PR reviewer checks the owner's list before the merge

2026-12-20, #254, building on #251

Decided: The session writes each thing for the owner as a `Call:` line when found. Every PR review round reads the run note, notes and saved replies, marks each item `listed:` or `missing:`, and ends with `Owner list: checked`. Ship merges a build only when the newest round (`<N>-pr-<round>.md`) holds that line and every `missing:` item has a Call.

Why: Runs wrote things for the owner as plain lines, so #251's gate never saw them (flatland #1058, #1069).

Gave up: The reviewer's blocker on an unasked note; it becomes a Call. Binding the line to the tree id. A checked line in the run note, which the session writes. Direct-mode repos, which have no PR.
