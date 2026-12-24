## Package updates start their merge job on pull_request

2026-12-24, #263, building on #118

Decided: `dependabot-auto-merge.yml` starts on `pull_request`, and "Allow auto-merge" is on in the repo's settings. The outside action runs in a job that can only read; a second job merges.

Why: GitHub blocks `pull_request_target` on public repos since 2026-12-02, and the setting was off. Each stopped the job alone.

Gave up: A GitHub policy that allows the old trigger again. Always running the job from main's copy of the workflow. Sure merges for updates to workflow files, which need another credential. As before, main gets no push run after such a merge, which #243 counts on: GitHub starts no run for this token, whatever the trigger.
