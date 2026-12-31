## One function lists git's files for the hooks and the sync

2026-12-31, #253, replacing "NUL-safe git output: one home" at the governance-v1 tag

Decided: `Get-GitPathList` in `tools/governance-sync-core.ps1` reads git's list from the running process, and throws when git fails. Both commit hooks and the sync use the function. `commit-msg` blocks on a failed read, as `pre-commit` does.

Why: `Start-Process` writes git's output to a file. On Linux it can return before the file is written, so a hook saw nothing staged and let the commit through: 6 of 12,000 reads on a busy machine.

Gave up: a separate copy in `tools/issue-core.ps1`, which meant fixing this twice. A hook that also refuses an empty list: `git commit --allow-empty` and an amended message stage nothing on purpose. A test that repeats the read until it fails, since luck can pass it.
