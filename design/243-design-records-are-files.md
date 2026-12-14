## A design record is its own file, and ship stops only on a shared file

2026-12-14, #243, replacing part of #123

Decided: A new record is `design/<issue>-<slug>.md`, checked beside `DESIGN.md`, whose header and every failure line name the folder. Ship merges a branch behind the default branch unless both sides changed one of its files.

Why: Every build wrote at the top of `DESIGN.md`, so two open builds always overlapped, and each catch-up cost a CI run (Flatland #929).

Gave up: `merge=union`, which GitHub's merge ignores. A fold into `DESIGN.md`, which brings the overlap back. Checks that ran before another build landed: two green builds can still break each other without sharing a file, such as a new caller of a changed function, a shared total, or a gated-file list, and main's push run shows it.
