## Review first, then one green on the pull request

2026-12-15, #246

Decided: The reviewer sees only the tests a change adds or touches. The full set runs after the review, as the pull request's checks. Red sends any fix beyond formatting back for a re-check of that fix. `ciCheckNames` must list the job that runs the tests, and that job must never skip on a build's pull request, since ship counts a skipped check as green.

Why: A full run before the review was thrown away when the review changed the code, then repeated on the pull request (Flatland #262).

Gave up: A full result in front of the reviewer. The local run as a second net. The full run beside the review, wasted whenever the review changes the code.
