# 11-ship

Run `tools/ship.ps1 -Issue <N> -Title "<title>" -Entry "<what shipped, why, what review found>"`. Once the newest PR review holds `Owner list: checked` (step 09), it opens the PR with your decision lines and buildlog fragment and, on green, merges and closes the issue, or, with calls, stops on an `owner:` line. Send him the calls and PR link; chirp, notify, wait. On "merge" or cowabunga, even with picks for his backlog (no new ask), add `Owner: merge <sha7>` to each and run `tools/ship.ps1 -Issue <N> -Merge`, then file the picks. Any other reply goes back to step 08, never onto the line; the Call stays, rewritten. Report once merged.

If it stops red, fix what it names, send any fix beyond formatting, alone, to the PR reviewer and step 09's security triggers, and rerun; it never merges red.

The configuration lane runs `tools/ship.ps1 -Lane -Body "<check:seats output>"` (`-Issue 111` for a model swap) and stops at green. Show the owner the output; on their yes, `tools/ship.ps1 -Lane -Merge`.

If `shipMode` in `repo-profile.json` is `direct`, there is no PR: run every check in `checkCommands`, treat red as above, then push the default branch and watch CI.
