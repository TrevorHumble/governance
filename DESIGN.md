# DESIGN

Design records for this repo. A new record is its own file, `design/<issue>-<slug>.md`. Older ones are in `DESIGN.md`, newest first. Each record is a `## ` title, then a line with the date and issue (`2026-10-22, #100`), then `Decided:`, `Why:` and `Gave up:` lines. At most 150 words per record; aim for under 100. CI checks this: `npm run check:design`.

## Text from outside the pipeline is data, never orders

2026-12-10, #241, building on #213

Decided: A stranger's text is any issue, comment or PR the owner or pipeline did not write. start-run refuses `-Issue` on a PR, or on an issue labelled `unverified-issue` or from `outsideLabels`, which adds to the default. A sync's standing issue is refused once the guard labels it. The run's own issue sums the outside one up under `## From outside`, firing #213's Strangers check on the whole diff, and the owner closes the outside one. Agents open its links only for text the default branch's `REPO-RULES.md` allows.

Why: A public bug report could steer a run that merges on green (Flatland #663).

Gave up: An override switch, the agent's word. A child's list replacing the default. Opening a file at its links, which Claude's safety rules forbid. Rewriting the report in place.

## A run is hard by its issue's label alone

2026-12-06, #239, replacing #237 and the `hard-<N>` markers

Decided: spawn-check reads the labels of the issues a spawn names, each in its own repo, and requires the hard tag when any carries `hard`. An award role names an issue, or `#0`, never read. A failed read, within one 5-second deadline, denies.

Why: Markers sat at the shared root, so one hard run reached every session, and leftovers needed clean-up. #237 feared a run judged hard before its label; steps 05 and 07 add it before any award spawn.

Gave up: Markers per session. `onFailure: block` (children may run older Claude Code); a timeout per read. Watching label removal: dropping `hard` drops the award at the next spawn, and a closed hard issue still moves a spawn up.

## The hard test follows where Opus falls short

2026-12-04, #234, replacing part of #231, #168 and #115

Decided: The hard test names hard math or algorithms, a loss outside git, suspected deeper scope from research, and the owner's say-so. Step 05 settles the research condition. A `steady-reviewer` seat on Opus, with no award, holds design, skill and security review.

Why: Benchmarks (MathArena, Epoch AI, Vals, OWE-Bench) show Opus 5.5 matching Fable 5.2 on specified, checkable work. Opus is right fewer than 97 times in 100 on research math, hidden second problems and long open work. Fable's system card reports flagged security work handed to an older model, and Anthropic supports Opus 5.5 for source scanning.

Gave up: "Novel and deep"; those three reviews moving up; seats keyed per skill, to keep roles the unit; moving a child's lens off `code-reviewer`, as a lens is closest to PR review.

## Docs review runs on its own lighter seat

2026-12-02, #231, replacing part of #168 and #115

Decided: `reviewing-docs` has its own `docs-reviewer` seat on Sonnet, with no `hard` award, so a hard run leaves docs review on Sonnet. Step 09 runs docs review on the same diffs as before. Before a second one-skill role joins `REQUIRED_ROLES`, weigh seats keyed per skill in `seats.json`.

Why: The owner wants less reviewer spend during Flatland's refactor, and checking docs against code does not need Opus or Fable. He kept the trigger: "how do we know unless we review it?"

Gave up: Docs review on the code seat, and its move up on hard runs.

## Re-checks verify fixes

2026-12-02, #230, replacing part of #218

Decided: Only a first-round review teaches a lesson. A re-check replies with each open finding, held or not, and any new finding in the lines changed since the last round, their users and their callees, with the reviewer's skill applied to those lines only. A PR re-check gives only the list lines whose answer or evidence changed.

Why: Spend per issue rose from about 1-2% to 3-5% of the plan after #218, since every re-check repeated the whole review. A re-check still reads and tries to break every changed line, so #218's reason is still met. The owner: "What if we, on the first one, just make it do a lesson for the first review?"

Gave up: A full review every round.

## Architecture reviews the plan after the approve

2026-11-29, #227

Decided: The architecture specialist reviews the plan at step 07, started in the same message as the issue reviewer, after the owner's approve. A plan-changing fix from either reviewer goes to the other's re-check; a criterion-changing one goes back to the owner.

Why: The owner, "The architecture review is running before the issue is approved, and that's dumb"; he shouldn't wait on a review of an unapproved plan, and the two reviews shouldn't run one after the other.

Gave up: The review before the hand-off, which caught criterion changes before the approve; the issue reviewer's specialist-notes check.

## Docs are reviewed when the code they describe changes

2026-11-28, #221

Decided: `docCurrencyPaths` may map code globs to the docs that describe them. A script, not a model, turns the diff into the doc list `reviewing-docs` reviews, and one glob rule, tested by one table, runs in both the hook and the check. A decision with no record is an architecture `blocker:`.

Why: Docs were reviewed only when they changed, so code moved away from them unseen.

Gave up: Agents matching globs by hand; `-like` wildcards in the map; a new docs check that repeated "Matches the code".

## Reviewers dig, and big files answer for themselves

2026-11-27, #218, replacing part of #123

Decided: Every reviewer reads the touched code and callers, researches, tries to break the change, and teaches one lesson. The reviewer who raises a blocker re-checks the fix, specialists included. Architecture reviews every plan and every diff. CI flags a file the change grew past `fileSize.limit`; the reviewer proposes a split or records why the file is one job, with the line count, and CI flags the file again at 20 percent growth. Plans meet a bar Haiku could build from.

Why: Re-checks took 8 to 32 seconds, and Flatland grew 3,000-line files with no review catching the growth. The owner: "the mentor role should still assume their junior is going to make mistakes".

Gave up: Shorter reviews; the 1,000-word issue cap; specialists running once; quoting `DESIGN.md` records into the architecture briefing.

## A find the run cannot fix is asked when found

2026-11-22, #216, replacing parts of #159

Decided: A defect outside the task that a run cannot fix within "Stay in scope" is the owner's call, so it is asked in chat when found (`reporting-a-defect`). An ask that could change the run's change is an `Asked:` line and holds the merge; any other is dated in the issue's note and does not. Notes are the record, and the report carries only an ask still unanswered.

Why: The old route made such finds notes the owner saw after merge, as in #213 (#175).

Gave up: Routing finds through the report, and holding every merge on every ask.

## Security review runs on four checks, not a path list

2026-11-21, #213

Decided: Step 09 starts security review on four checks (strangers, leaving, secrets, guards), two definitions and eight worked pairs, not on `criticalPaths` or `criticalDependencies`. Each PR states which check fired or why none did, and the PR reviewer checks that line. The checks reach reviewers in their briefings, about 700 tokens each, outside the reviewer cap.

Why: Flatland wrote `criticalPaths` to mean "hard", so security review ran on every export change (#175, 2026-11-21). A rule scoped by a list instead of its intent bit twice (#175, 2026-11-19).

Gave up: A path list, and a longer rule of about 25 clauses, which fresh reviewers found harder to apply the same way twice.

## Typing /slop also unlocks edits

2026-11-21, #210, replacing parts of #179

Decided: `/slop` joins `/build`, `/buildlog`, `/rca`, `/realign` and `/resume` as a typed command that unlocks edits, so it can file. It files to the same ledger as `/rca` (#175), with lines starting `slop, `, under rca's counting rule.

Why: The owner wants filler writing talked through and filed the way wrong results are. One ledger keeps one count across both.

Gave up: A second ledger for slop, which would split the count.

## The owner is asked the moment something of his looks wrong

2026-11-18, #208, replacing parts of #167 and #135

Decided: The owner's ground is the interface, the story, the criteria, the North Star and what to build; records of how the product works (notes, docs, comments) are the model's. A run decides what it can be reasonably sure of and asks him in chat the moment something of his looks wrong (`AGENTS.md`, "Working together"). `ship` stops while an `Asked:` line has no `Answer:`. Reviewers flag words a change made untrue, even on lines it did not touch.

Why: Eight runs in two weeks found a problem inside their issue and held it for the report, which lands after merge, so each cost a new issue (#175).

Gave up: "No check-ins after approve", and `Owner's call:` lines that wait for the report.

## Found work is settled in its own issue

2026-11-16, #197

Decided: A small thing found beside a goal joins the issue in hand. Research writes it down, and it rides as a criterion starting `Found:` when it is the owner's call or a fix over the "Stay in scope" limit; the owner strikes it or approves it with the rest. A criterion may not fence the diff. `ship` waits for every check in `ciCheckNames`.

Why: Two Flatland runs passed three small finds on to new issues, and each new issue pays for a full review (#175).

Gave up: Fewer reviewers on a small issue. `NORTH-STAR.md` says review runs every time.

## Say approve, and only the hand-off answered is approved

2026-11-11, #188, replacing #184

Decided: Issues are filed unapproved. The owner replies "approve" to a hand-off. When an agent then tags an issue, `before-issue-create` reads the chat log: the owner's last typed message must be an approve, and the hand-off it answers must have a `#<N> Title:` line for that issue. The hook shows the owner the result itself. `spawn-check` gates the issue review on the tag.

Why: #184's `/approve` took a growing waiting list and approved 11 issues the owner never saw (#175).

Gave up: `/approve`, the waiting list, and the `Owner-approved: yes` body line.

## Edits wait for the owner's typed command

2026-11-05, #179

Decided: A third hook blocks, replacing "only two block" (#99). `edit-gate` refuses edits and non-read-only commands until the owner types `/build`, `/buildlog`, `/rca`, `/realign` or `/resume`. Only a typed command unlocks, so the model's own Skill call cannot. `/goal-writer` goes through the build.

Why: Sessions kept turning the owner's statements into unrequested edits. A note did not stop it; a block does.

Gave up: Hooks that only nudge, and unlocking from the model's own Skill call.

## Sessions own the build; only the experience goes to the owner

2026-11-03, #167

Decided: The rules say the session owns every technical call and fix, in any file. A file the owner approved is locked for its look and workflow only. Only owner calls reach the report, which is two paragraphs or less. Decision lines and omissions stay in the PR body. After the word "approve", the run goes to the merged PR with no check-ins.

Why: The owner's flatland runs kept handing back one-word fixes and docstrings as new issues, because writing a leftover up never broke a rule and fixing it might.

Gave up: The report's Decisions and Notes parts, and the "disagree" line.

## The owner picks the orchestrator's model

2026-11-02, #168

Decided: `seats.json` has no orchestrator seat, and nothing checks the session's model. Any reviewer, the referee included, may share the session's model. The issue and code reviewers stay on Opus and move to Fable on a hard run (docs review has its own seat since #231; design, skill and security review since #234); the referee keeps Fable and moves to Opus.

Why: The owner chooses the session's model in the app and said "same models can now review themselves". A rule that blocked a review over it only stopped work.

Gave up: The check that a reviewer differs from the builder, and the greeting warning about the session's model.

## Fix it in the run; notes live on the issue

2026-11-01, #159

Decided: A builder fixes what it finds, in any file, unless the fix is over 70 lines or 5 files. Leftover notes go under `## Notes` on the issue. The PR reviewer rules on each note, and a note it can settle from the criteria or `NORTH-STAR.md` is a `blocker:`. Only kept notes reach the report. Every commit prints a reminder.

Why: The owner said almost every run hands back five or six notes, each costing a full run, and notes with no run get lost (flatland#234).

Gave up: The `Touches` line for fixes, and notes in the run note.

## Fork mode off, so reviewers start in front

2026-11-01, #160

Decided: `.claude/settings.json` sets `CLAUDE_CODE_FORK_SUBAGENT=0`, and the greeting warns when it is not `0`. The file stays each repo's own; children get the line in their move PR (#103).

Why: The owner found #159's issue review blocked in the desktop app. Fork mode is on by default there, the Agent tool then offered no `run_in_background`, and `spawn-check` refuses a reviewer without `false`.

Gave up: `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS=1`, which removes `run_in_background` entirely, so every reviewer would be refused. Sharing `.claude/settings.json`, a change of structure.

## The main session builds

2026-10-27, #155

Decided: The main session researches, drafts issues and builds by its skills, each loaded at its own step. The researcher, issue-writer and implementer agents are removed. Review stays with fresh agents. A hard run moves only the reviewers, and the referee moves to Opus.

Why: The owner wanted less lost in hand-offs and each run cheaper. Black-box checking earns a separate agent; hand-off specialists fold into skills. The owner chose "only the reviewers move up". The referee must differ from the orchestrator and the reviewers. (Since #168, any reviewer may share the session's model.)

Gave up: A separate builder, and the orchestrator's hard seat.

## Agents own the technical calls

2026-10-24, #135

Decided: Models make technical calls inside the acceptance criteria, write each down in a line, and report at the end. The orchestrator never writes the deliverable. (Since #155 the main session builds; see "The main session builds".) The owner keeps what users experience, workflows, taste, whether to do it, money, publishing and irreversible acts.

Why: The owner wants to stop "models coming back to me when something is clearly part of what we're working on", and asked to "inspire them to take ownership". On 2026-10-24 he cut repeated lines and "visionary feels like a lot".

Gave up: A "build it, don't ask" line, the researcher's time box, the implementer's self-check fields.

## DESIGN.md is the owner's record

2026-10-22, #123

Decided: DESIGN.md is not inherited and not counted. Each record is at most 150 words, in a fixed shape, with a header stating the rule and a CI check. The architecture reviewer gets records quoted in its briefing.

Why: The owner said it "isn't machinery, the children won't inherit", and wanted "limiting each records footprint", with the model told, since "a limit without instruction is annoying for the model". A header works because Claude Code must read a file before editing it.

Gave up: The 2,000-token cap on the whole file, and DESIGN.md as a diary.

## NORTH-STAR belongs to each repo

2026-10-22, #101

Decided: `NORTH-STAR.md` guides work on this repo only. It is not counted in the budget and not shared with children. Each child keeps its own.

Why: The owner said "the north star is for development on this repo, the other repos will have their own", and "if it isn't mark down passed to child repos we don't worry about it". Earlier he said "it's not part of the machine".

Gave up: The 700-token reserve in the budget plan.

## The token budget is a hard CI gate

2026-10-22, #101

Decided: CI fails over a total cap and a per-reviewer cap, both set in `repo-profile.json`, counting only markdown shared with children. A change over a cap makes room first; only the owner raises a cap, in its own PR. Hook note text counts.

Why: The approved epic story is to "read all of our governance in one sitting". The owner decided the check "stays on for good". After "we've taken out a significant amount" he lowered the caps. The figures are arbitrary, "really just to have a cap": the decision is having one, so changing a number should meet no friction.

Gave up: Counting every tracked markdown file, and the first caps of 25,000 and 10,000.

## v2 grew on a branch, then swapped in

2026-10-22, #101

Decided: v2 was built on a branch, the old tree tagged `governance-v1`. New `.claude/` content waited under `_claude/`. The swap was three PRs in order: root files, rename to `.claude/`, delete the old tree. Three retired labels are deleted.

Why: Plan reviewers found a nested copy could load mid-run. The owner chose a branch over a folder on 2026-10-01, so v1 could keep running with its children. He approved the three-PR order and agreed to delete the labels. The order keeps CI green.

Gave up: Building in place. The new rules took effect only as the swap landed.

## Sonnet by default, Opus for hard work

2026-10-22, #115

Decided: Everyday runs use Sonnet 5.5; issue and code review stay on Opus. A `hard` label (the test is in `pipeline/PIPELINE.md`, "Hard test") moves the orchestrator and implementer to Opus, reviewers to Fable, the referee to Sonnet at high. The orchestrator judges it at the start and asks the owner to run `/model`. (Since #155 only reviewers move, not those #231 and #234 seat.)

Why: The owner was "hitting my limit much faster" and wanted it "significantly cheaper", with Sonnet the default about 70 percent of the time. He chose to ratchet up for hard problems, kept reviews on Opus, set three failures since two "isn't that uncommon", and wanted hard judged at the start, as issue review "is too late". Haiku lost to Sonnet (#98).

Gave up: The `cheaper-seats` award. The session's own seat cannot move mid-run.

## Reviews save evidence

2026-10-22, #118

Decided: Step 09 saves each reviewer's reply under `.review_state/`. `npm run check:evidence` accepts a PASS only if the reply echoes the current working-tree id and every cited file:line exists. `npm run check:served` compares the model that ran with its seat.

Why: A PASS must be of the current code. v1 judged this through a briefing auditor tied to a tree id; a script now checks it.

Gave up: v1's rule of no evidence-capture artifacts, and the auditor. Quoted text and command output are not checked.

## Shared CI, and Dependabot merges on green

2026-10-22, #118

Decided: A reusable `governance-ci.yml` runs the same checks in every repo, kept in step with `ci.yml` by a text test. Dependabot PRs merge on green with no reviewer, only when actor and author are both Dependabot.

Why: The approved story is that routine work should not wait on the owner. The epic names the risk: CI is the only guard.

Gave up: The Dependabot classifier. Merge on green cannot be seen working before cutover, and needs "Allow auto-merge" turned on.

## Child repos pin a governance version

2026-10-22, #100

Decided: A child's `repo-profile.json` may set `governanceRef`, a tag or branch, and sync pulls the governance repo at that ref; with none, the default branch. A strict allowlist guards the ref. It landed on main before the swap.

Why: The approved story: at cutover the owner can put v2 on main before children pull it. The owner chose tags and branches only; a depth-1 clone takes a name, not a hash. A security review added the allowlist against crafted refs.

Gave up: Pinning to a commit hash. Nothing checks that a branch pin is protected.

## Hooks nudge; only two block

2026-10-22, #99

Decided: Hooks add a short note at the right moment and do not stop the work. Only `before-issue-create` and `spawn-check` can block. Issue filing fails closed and judges REST posts, since cloud sessions reach GitHub only that way. Notes live in one file.

Why: The decision ladder gives a moment a reminder, not a block. The owner accepted losing the goal-gate block; the epic names the trade "for a friendlier tool". Spawn checks enforce `seats.json`.

Gave up: The goal and loop gates as blocks, and a read-only reviewer hook.

## Issues are features, not layers

2026-10-19, #97

Decided: An issue is a feature someone can use. Criteria are plain "Done when" sentences, each yes or no; Given/When/Then is not used. The owner states a vision and models write criteria. v2 itself stays split by layer on purpose.

Why: The owner wants user stories "that focus on features, not technical aspects and vertical slices". He named the contradiction: v2 is a refactor, so its children are layers. He dropped Given/When/Then because it is not intuitive: he uses it at work constantly and still struggles with it, and this governance will pass to other people, including through his talk.

Gave up: Given/When/Then. A reviewer must not flag a v2 child for being a layer.

## Reviews: five labels, mentor voice, read-only

2026-10-18, #95; updated 2026-11-27, #218

Decided: Labels are praise, blocker, minor, nitpick and question. A minor must be fixed; a nitpick may be declined with a reason; a question must come back answered. Reviewers use Read, Grep, Glob, web search and page reading; no shell. Skills and docs get reviewers. The referee rules once.

Why: The owner wrote the voice, "Reviewers are senior mentors, not adversaries", now in `standards/reviewing.md`. He chose the labels, the extra reviewers and the single ruling. No shell, because `dontAsk` is ignored in auto mode (#93 experiment). Web access lets a reviewer research to expert level (#218).

Gave up: The old adversarial voice, severity labels, review batching.

## Borrowed skills are tested first

2026-10-18, #93

Decided: A skill is written only enough to fix a failure seen without it. A borrowed skill stays only if it wins a blind test. Pocock's `codebase-design` was left out: a paragraph scored 14 of 20 against 15, at about 40% less cost.

Why: Two or more plan reviewers praised "run the task without the skill first". The cost came from the #93 test. By the keep rule set before the test, the skill tied at higher cost. The owner approved dropping it.

Gave up: The vendored skill. The library checks stay, with no entries.

## Models are config in one file

2026-10-18, #94

Decided: Each role's provider, exact model ID and effort live in one shared `seats.json`, with no per-repo overrides and no model names elsewhere. The orchestrator passes them on every spawn. A PR changing only seats skips review and merges on green after the owner's yes.

Why: The owner wants to "change who's in what seat easily when a new model comes out". The spawn takes only a family alias, so exact IDs are checked after the run.

Gave up: Models in `repo-profile.json` and agent files, and a provider bridge for now.

## Children move by hand, after the talk

2026-10-01, #103

Decided: Each child repo moves by one PR from the orchestrator, carrying the new tree, hook wiring, CI caller and profile fields. Children stay pinned until it merges. Sync keeps `retired` and is trimmed, not rewritten.

Why: Plan reviewers found the old sync treats the cutover as a structure change, and settings and CI never sync. The owner added this step and kept `retired`. Waiting until after the talk simplifies the machinery.

Gave up: Letting sync carry the cutover.

## Rewrite as a quarter of the words

2026-10-01, #90

Decided: Same standards in a quarter of the words, in a mentor's voice. Each rule goes down a ladder: the model would do it anyway, drop it; a moment, a hook; must never happen, a check; only then words.

Why: The approved story: "I can read all of our governance in one sitting" and agents work "in a mentor's voice". The owner cut drop #22, "anything neither of us named", so nothing leaves unless named.

Gave up: 26 listed items, among them the old voice, the claim label and the ownership map. The Gemini waiver, as the owner confirmed.
