## The owner sees a run's calls before the merge

2026-12-19, #251

Decided: A build whose run note holds a `Call:` line stops at green. `ship.ps1 -Issue <N> -Merge` merges only when every Call carries `Owner: merge <sha>` for the PR's head, after the overlap check again. #220 still holds for runs with no Call.

Why: The owner wants to make the call, or send work back, before the merge. A yes tied to a commit makes a send-back need a fresh yes.

Gave up: #216's rule that an ask in the issue's notes does not hold the merge; step 11 makes it a Call. A check that reads his "merge" from the chat, as `before-issue-create` does for "approve"; the agent writes the line, as in the lane.
