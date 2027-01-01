## A stuck builder tries first, then asks the advisor

2026-12-31, #276, replacing part of #155

Decided: `standards/deciding.md`, "When stuck", has a builder research outside sources and try two different angles, then bring the `advisor` seat a written brief. The advisor is read-only and gives one direction. Separate agents are for review and advice. It has its own agent file, since the `reviewer` agent must start in the foreground, can hold an award and replies with a review. `spawn-check` now denies any seat started as another agent type, since read-only comes from the agent file. It lists no skill, so #231 does not apply.

Why: The owner runs Sonnet daily and finds that models "tend to not believe in their own capabilities". He wants research and a couple of angles first.

Gave up: Claude Code's built-in advisor. It is deprecated, always reads the whole conversation, and cannot require a brief.
