# Hook notes

## before-issue-create

This command was judged as a filing or a label add: {why}. File an issue one way: gh issue create --label {label} --body-file <file>, or in a cloud session gh api repos/{owner}/{repo}/issues -f title=T -f 'labels[]={label}' -F body=@<file>. File without {approved}, send the hand-off ending "Approve?", and after the owner's yes run gh issue edit <N> -R owner/name --add-label {approved} as the whole command (pipeline/steps/05-hand-off.md). Text that only mentions issue creation belongs in a file written with the Write tool (then git commit -F <file>, --body-file) or a Grep tool search.

## before-issue-create-filed

When filing for later, check the issue carries the whole picture (writing-issues, "Filing for later"), and fix a missing part as github-write, "Change part of a body", says.

## edit-gate

Nothing changes until the owner starts the work. {what} Ask him to type /build, or /buildlog, /rca, /realign, /resume or /slop. Reading and read-only commands still run.

## goal-check

The owner's answer stands. Before the next question, check the goals and standards/deciding.md first.

## after-edit

You edited {path}. Check {docs} still match the code.

## after-edit-call

Small or part of the job? Fix it now. Otherwise ask him; a Call is only for while he is away.

## before-reply

2 paragraphs or less is a message, 4 is an essay.

## reviewer-done

The {role} has returned. Look for the cause under each finding. Fix what its evidence proves, say why for the rest, then re-review.

## spawn-check

no-tag: Start the description with a role tag: [role], or [role hard] on a hard run. Roles: {roles}.
unknown: '{tag}' is not a seat.
hard-run: Issue {issue} is labeled hard. Tag it [{role} hard].
no-issue-named: Name this {role} spawn's issue as #<N>, or #0 if it has none.
hard-unread: The labels of the issues this spawn names could not be read. Drop any #N that is not an issue and try again; tag it [{role} hard] only if the run is hard.
foreground: Spawn reviewers with run_in_background false; several in one message still run in parallel.
wrong-seat: The {tag} seat is model {alias}, effort {effort}. You passed model {model}, effort {passed}.
wrong-agent: Start the {tag} seat with subagent_type {agent}.
unreadable: The spawn input was unreadable. Try again.
no-issue: Name the one issue as #<N>, or <owner>/<name>#<N>, in the description.
not-approved: Issue #{number} is not approved{why}. It needs the owner's approve first (pipeline/steps/05-hand-off.md).

## session-greeting

hello: Hooks here nudge; only issue filing, adding owner-approved, agent spawns, and edits and non-read-only commands before the owner types /build are denied. Seats: seats.json.
githooks: Git hooks: commit-msg is {commitMsg}, pre-commit is {preCommit}.
githooks-kept: A custom core.hooksPath is kept.
githooks-missing: No .githooks/commit-msg here.
githooks-elsewhere: This is not a repo root, so nothing was set.
env: {name} is set and overrides the seats.
fork: Fork mode is on, so reviewers may not start in front. Set CLAUDE_CODE_FORK_SUBAGENT to 0 in the env block of .claude/settings.json.
cap: maxEffortLevel {cap} is below the {role} seat's effort ({effort}).
