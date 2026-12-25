# ship: step 11 of a build in one command (pipeline/steps/11-ship.md). Run it from the run's
# worktree once the change is committed (step 10).
#
#   ship.ps1 -Issue 194 -Title "Start and ship a run with one command each" -Entry "<buildlog detail>"
#   ship.ps1 -Lane -Body "<check:seats output>" [-Issue 111]    # configuration lane: stops at green
#   ship.ps1 -Lane -Merge                                         # after the owner's yes in chat
#   ship.ps1 -Issue 194 -Merge                                    # a build with calls, after his merge
#
# A build: stops while the run note's "## Decisions" holds an "- Asked:" line with no "Answer:",
# then copies that section into the PR body, pushes, opens the PR (or reuses the open one and
# refreshes its body), writes and checks buildlog/<N>-<PR>.md, and waits for every required check
# (ciCheckNames in repo-profile.json) on the head commit to finish green. With no "- Call:" line it
# then squash-merges and closes the issue. With one it stops there, exit 0, on an "owner:" line: the
# owner reads the calls first (#251). The -Merge run merges only when every Call line carries
# "Owner: merge <sha>" naming the PR's head commit, so a send-back that moves the branch needs a
# fresh merge. Red stops it and names the check; run it again after the fix and it picks up where
# it stopped.
#
# The lane: no decision lines, no buildlog fragment, never closes an issue (the standing #111 stays
# open), and merges only on the separate -Lane -Merge run. -Issue there only adds an "Issue: #N"
# line to the PR body. Every merge passes the head commit it waited on, so nothing pushed after the
# green check can be merged.
#
# GitHub calls go through REST (`gh api`) only, as .claude/skills/github-write/SKILL.md says. The run
# note is read from .run_state/ at the project root, where tools/start-run.ps1 writes it.
# Exit 0: done, or green and waiting for the owner (the lane, or a build with calls). Exit 1: stopped; the output says why.
# Windows PowerShell 5.1-compatible.
param(
  [int]$Issue = 0,
  [string]$Title,
  [string]$Entry,
  [switch]$Lane,
  [switch]$Merge,
  [string]$Body,
  [int]$TimeoutMinutes = 30
)

function Stop-Ship([string]$Message) {
  [Console]::Error.WriteLine("ship: $Message")
  exit 1
}

. (Join-Path $PSScriptRoot 'repo-profile-core.ps1')
. (Join-Path $PSScriptRoot 'governance-sync-core.ps1')

if ((Get-RepoProfileValue -Field 'shipMode' -Default 'pr') -eq 'direct') {
  Stop-Ship 'shipMode is direct, so there is no PR to ship. Follow the direct-mode paragraph in pipeline/steps/11-ship.md.'
}
if ($Merge -and -not $Lane -and $Issue -le 0) { Stop-Ship '-Merge needs -Lane, or -Issue <N> for a build whose calls the owner said merge to.' }

try {
  $gh = Resolve-GhPath -ProfileGhPath (Get-RepoProfileValue -Field 'ghPath')
} catch {
  Stop-Ship $_.Exception.Message
}

$defaultBranch = Get-RepoProfileValue -Field 'defaultBranch'
# The checks a merge waits for. GitHub refuses a merge while a required one is still running.
# The job that runs the tests must be listed, and must never skip on a build's pull request: a skip
# counts as green, and no earlier step runs the full set. GitHub also skips a job when one it needs
# fails, so a tests job with needs: lists that other job too.
$requiredChecks = @(Get-RepoProfileValue -Field 'ciCheckNames' -Default @('build'))
$branch = "$(& git rev-parse --abbrev-ref HEAD 2>$null)".Trim()
if (-not $branch -or $branch -eq 'HEAD') { Stop-Ship 'not on a branch.' }
if ($branch -eq $defaultBranch) { Stop-Ship "on $defaultBranch. Ship from the run's own branch." }
# Work from the repo root, so the buildlog fragment lands in root buildlog/ wherever ship was run from.
Set-Location -LiteralPath "$(& git rev-parse --show-toplevel)".Trim()

$pollSeconds = 20
$pinSeconds = 3
if ($env:SHIP_POLL_SECONDS) { $pollSeconds = [int]$env:SHIP_POLL_SECONDS; $pinSeconds = $pollSeconds }

# Calls gh, returns trimmed stdout with its lines kept apart, stops the ship on a non-zero exit.
# Refuses an argument holding a double quote: Windows PowerShell 5.1 splits one when it calls a
# native program, so gh would get extra arguments there while the same call passes under pwsh.
function Invoke-Gh {
  param([string]$What, [string[]]$GhArgs)
  $quoted = @($GhArgs | Where-Object { "$_".Contains('"') })
  if ($quoted.Count -gt 0) { Stop-Ship "$What needs a gh argument holding a double quote, which Windows PowerShell 5.1 would split: $($quoted[0])" }
  $out = & $gh @GhArgs 2>&1
  if ($LASTEXITCODE -ne 0) { Stop-Ship "$What failed: $("$out".Trim())" }
  return (@($out | ForEach-Object { "$_" }) -join "`n").Trim()
}

function Get-OpenPr {
  $n = Invoke-Gh 'finding the open PR' @('api', "repos/{owner}/{repo}/pulls?head={owner}:$branch&state=open", '--jq', '.[0].number // empty')
  if ($n -match '^\d+$') { return [int]$n }
  return 0
}

# Waits for every required check on the commit. Returns only when each has a run and all its runs
# finished with a conclusion branch protection accepts. A check with no run yet is still waiting.
# A required check can be a check run or a commit status, so both are read. Neither --jq filter
# holds a double quote, which Invoke-Gh refuses (see there); @tsv writes a null as an empty field.
function Wait-Green([string]$Sha) {
  $deadline = (Get-Date).AddMinutes($TimeoutMinutes)
  while ($true) {
    $out = Invoke-Gh 'reading checks' @('api', "repos/{owner}/{repo}/commits/$Sha/check-runs?per_page=100", '--jq', '.check_runs[]|[.name,.status,.conclusion,.html_url]|@tsv')
    $runs = @("$out" -split "`r?`n" | Where-Object { $_.Trim() } | ForEach-Object {
        $f = $_ -split "`t"
        if ($requiredChecks -contains $f[0]) { [PSCustomObject]@{ Name = $f[0]; Status = $f[1]; Conclusion = $f[2]; Url = $f[3] } }
      })
    # A commit status's state is success, pending, failure or error. Pending is still running.
    $out = Invoke-Gh 'reading statuses' @('api', "repos/{owner}/{repo}/commits/$Sha/status?per_page=100", '--jq', '.statuses[]|[.context,.state,.target_url]|@tsv')
    $runs += @("$out" -split "`r?`n" | Where-Object { $_.Trim() } | ForEach-Object {
        $f = $_ -split "`t"
        if ($requiredChecks -contains $f[0]) {
          $status = 'completed'
          if ($f[1] -eq 'pending') { $status = 'pending' }
          [PSCustomObject]@{ Name = $f[0]; Status = $status; Conclusion = $f[1]; Url = $f[2] }
        }
      })
    $red = @($runs | Where-Object { $_.Status -eq 'completed' -and @('success', 'skipped', 'neutral') -notcontains $_.Conclusion })
    if ($red.Count -gt 0) {
      Stop-Ship "the $($red[0].Name) check finished $($red[0].Conclusion) on $($Sha.Substring(0, 7)): $($red[0].Url). Nothing was merged. Fix the cause as pipeline/steps/11-ship.md says, commit, and run ship again."
    }
    $running = @($runs | Where-Object { $_.Status -ne 'completed' } | ForEach-Object { $_.Name })
    $seen = @($runs | ForEach-Object { $_.Name })
    $waiting = @($requiredChecks | Where-Object { $running -contains $_ -or $seen -notcontains $_ })
    if ($waiting.Count -eq 0) { return }
    if ((Get-Date) -gt $deadline) { Stop-Ship "not green after $TimeoutMinutes minutes: $($waiting -join ', '). Nothing was merged. Run ship again to keep waiting." }
    Start-Sleep -Seconds $pollSeconds
  }
}

# The PR's head commit, which must be the local HEAD. The wait and the merge both use it, and the
# merge passes it as `sha`, so GitHub refuses the merge if anything was pushed after the check.
# GitHub can take a few seconds to move a PR's head after a push, so it asks up to five times.
function Get-PinnedHead([int]$Pr) {
  $local = "$(& git rev-parse HEAD)".Trim()
  for ($try = 1; $try -le 5; $try++) {
    $remote = Invoke-Gh "reading PR #$Pr" @('api', "repos/{owner}/{repo}/pulls/$Pr", '--jq', '.head.sha')
    if ($remote -eq $local) { break }
    if ($try -lt 5) { Start-Sleep -Seconds $pinSeconds }
  }
  if ($remote -ne $local) {
    Stop-Ship "PR #$Pr's head is $remote but this worktree is at $local. Nothing was merged. Pull or push so they match, then run ship again."
  }
  return $local
}

function Merge-Pr([int]$Pr, [string]$Sha) {
  $null = Invoke-Gh "merging PR #$Pr" @('api', '-X', 'PUT', "repos/{owner}/{repo}/pulls/$Pr/merge", '-f', 'merge_method=squash', '-f', "sha=$Sha")
  Write-Output "merged: PR #$Pr at $($Sha.Substring(0, 7))"
}

# A Call line, loosely: the word, whatever marks or numbers stand before it, then a colon. So a bold
# label, another bullet or a date after the word still holds the merge, and a slip fails closed.
$callLine = '^[\W\d_]*Call(?![^\W_])[^:]*:'

# The PR body as the run note's Decisions section says it now, with the issue line. Sent from a
# file: decision lines often hold a double quote, which Invoke-Gh refuses in an argument.
function Get-BuildBody {
  $commonDir = "$(& git rev-parse --path-format=absolute --git-common-dir 2>$null)".Trim()
  $note = Join-Path (Join-Path (Split-Path $commonDir -Parent) '.run_state') "$Issue.md"
  if (-not (Test-Path -LiteralPath $note)) { Stop-Ship "no run note at $note." }
  $inDecisions = $false
  $lines = @()
  foreach ($line in @(Get-Content -LiteralPath $note -Encoding utf8)) {
    if ($line -match '^##\s') { $inDecisions = ($line -match '^##\s+Decisions\s*$'); continue }
    if ($inDecisions) { $lines += $line }
  }
  $text = ($lines -join "`n").Trim()
  if (-not $text) { Stop-Ship "the Decisions section of $note is empty. Write the decision lines there first (the implementing skill)." }
  # An Asked: line holds the merge until his answer is on it (the implementing skill). Read as loosely
  # as $callLine.
  $open = @($lines | Where-Object { $_ -match '^[\W\d_]*Asked(?![^\W_])[^:]*:' -and $_ -cnotmatch 'Answer[\W_]*:[\W_]*[^\W_]' })
  if ($open.Count -gt 0) {
    Stop-Ship "the run note has a question to the owner with no answer: $($open[0].Trim()) Ask the owner and add his answer, then run ship again. Nothing was merged."
  }
  return [PSCustomObject]@{ Text = "$text`n`nIssue: #$Issue"; Calls = @($lines | Where-Object { $_ -match $callLine }) }
}

function Set-PrBody([int]$Pr, [string]$Text) {
  $file = [System.IO.Path]::GetTempFileName()
  [System.IO.File]::WriteAllText($file, $Text)
  $null = Invoke-Gh "updating PR #$Pr's body" @('api', '-X', 'PATCH', "repos/{owner}/{repo}/pulls/$Pr", '-F', "body=@$file")
  Remove-Item -LiteralPath $file -ErrorAction SilentlyContinue
}

function Close-Issue {
  $null = Invoke-Gh "closing #$Issue" @('api', '-X', 'PATCH', "repos/{owner}/{repo}/issues/$Issue", '-f', 'state=closed', '-f', 'state_reason=completed')
  Write-Output "closed: #$Issue"
}

# A re-run after the merge only closes the issue. Checked before freshness and the push: once
# merged, main holds this branch's files, so freshness would report an overlap, and the branch may
# already be deleted on GitHub.
function Exit-IfShipped {
  $merged = Invoke-Gh 'looking for a merged PR' @('api', "repos/{owner}/{repo}/pulls?head={owner}:$branch&state=closed", '--jq', '[.[] | select(.merged_at != null)][0].number // empty')
  if ($merged -match '^\d+$') {
    Write-Output "already shipped: PR #$merged merged."
    Close-Issue
    exit 0
  }
}

# Only a file both sides changed stops the ship. The PR's checks run on GitHub's merge with the
# default branch at push time, and a later change to a file this branch never touched does not
# run them again (owner, governance #243). A build with calls can wait hours for the owner, so its
# -Merge run asks again.
function Assert-NoOverlap([string]$Route = 'Catch up, commit, and run ship again.') {
  $fresh = @(& (Join-Path $PSScriptRoot 'check-freshness.ps1') -OverlapOnly)
  if ($LASTEXITCODE -ne 0) { Stop-Ship "$($fresh -join ' ') Nothing was pushed or merged. $Route" }
}

# The PR reviewer checks the owner's list (the Asked and Call lines) against the whole record and
# ends each reply with "Owner list: checked" (#254, reviewing-prs). Only this issue's newest PR review counts:
# .review_state/<Issue>-pr-<round>.md, rounds compared as numbers, any other name ignored, so a
# re-check that dropped the line, or another issue's reply, never passes. Each "missing:" line it
# names must have become a Call, or been asked and then re-checked as listed, or the thing would
# reach the owner after the merge. The first line follows echoedTree in
# scripts/check-review-evidence-core.js. The saved reply is the agent's copy, as for check:evidence.
function Assert-OwnerListChecked([int]$Calls) {
  $dir = Join-Path (Get-Location) '.review_state'
  $pattern = "^$Issue-pr-(\d+)\.md$"
  $newest = @(Get-ChildItem -LiteralPath $dir -File -ErrorAction SilentlyContinue |
      Where-Object { $_.Name -match $pattern } |
      Sort-Object { [int]([regex]::Match($_.Name, $pattern).Groups[1].Value) } |
      Select-Object -Last 1)
  if ($newest.Count -eq 0) {
    Stop-Ship "no saved PR review at .review_state/$Issue-pr-<round>.md, so nobody checked the owner's list. Run the PR reviewer (pipeline/steps/09-pr-review.md) and save its reply there. Nothing was merged."
  }
  $lines = @(Get-Content -LiteralPath $newest[0].FullName -Encoding utf8)
  $first = @($lines | Where-Object { "$_".Trim() } | Select-Object -First 1)
  $name = $newest[0].Name
  if ($first.Count -eq 0 -or $first[0] -notmatch 'Reviewed tree:[ \t]*[0-9a-fA-F]{40}([0-9a-fA-F]{24})?\b') {
    Stop-Ship "$name, the newest PR review, does not start with 'Reviewed tree: <id>' (step 09, Review evidence). Nothing was merged."
  }
  if (-not @($lines | Where-Object { $_ -match '^Owner list: checked\s*$' })) {
    Stop-Ship "$name, the newest PR review, has no 'Owner list: checked' line. Have the PR reviewer check the owner's list (pipeline/steps/09-pr-review.md). Nothing was merged."
  }
  $missing = @($lines | Where-Object { $_ -match '^[\W\d_]*missing[\W_]*:' -and $_ -notmatch '(?i)missing[\W_]*:[\W_]*none[\W_]*$' }).Count
  if ($missing -gt $Calls) {
    Stop-Ship "$name lists $missing missing item(s) for the owner, but the run note has $Calls Call line(s). Ask him about each, log it as the implementing skill says, and have the reviewer re-check its list (pipeline/steps/09-pr-review.md). Nothing was merged."
  }
}

# The end of every build merge, once the pinned head is green: merge, close.
function Complete-BuildMerge([int]$Pr, [string]$Sha) {
  Merge-Pr $Pr $Sha
  Close-Issue
  exit 0
}

# ---- A build with calls, second run: merge after the owner's merge ----------
if ($Merge -and -not $Lane) {
  $build = Get-BuildBody
  if ($build.Calls.Count -eq 0) { Stop-Ship 'the run note has no Call line, so there is nothing for -Merge to wait on. Run ship without -Merge.' }
  $pr = Get-OpenPr
  if ($pr -eq 0) { Exit-IfShipped; Stop-Ship "no open PR for $branch." }
  $sha = Get-PinnedHead $pr
  $short = $sha.Substring(0, 7)
  # Any "Owner: merge <sha>" on the line may name the head; an older one stays harmless.
  $unsaid = @($build.Calls | Where-Object {
      $line = $_
      -not @([regex]::Matches($line, '(?i)Owner:\s*merge\s+([0-9a-f]{7,40})\b') | Where-Object { $sha.StartsWith($_.Groups[1].Value.ToLower()) })
    })
  if ($unsaid.Count -gt 0) {
    Stop-Ship "this call has no merge from the owner for $($short): $($unsaid[0].Trim()) Show him the calls (pipeline/steps/11-ship.md); after his merge in chat, add 'Owner: merge $short' to each Call line and run again. Nothing was merged."
  }
  Assert-OwnerListChecked $build.Calls.Count
  Assert-NoOverlap 'Catch up, commit, run ship without -Merge, and show the owner the calls again: his merge named the old head.'
  Set-PrBody $pr $build.Text
  Wait-Green $sha
  Complete-BuildMerge $pr $sha
}

# ---- The lane, second run: merge after the owner's yes ----------------------
if ($Lane -and $Merge) {
  $pr = Get-OpenPr
  if ($pr -eq 0) { Stop-Ship "no open PR for $branch." }
  $sha = Get-PinnedHead $pr
  Wait-Green $sha
  Merge-Pr $pr $sha
  exit 0
}

# ---- What goes in the PR body -----------------------------------------------
$bodyText = $null
if ($Lane) {
  if (-not "$Body".Trim()) { Stop-Ship '-Lane needs -Body, the npm run check:seats output for the PR body.' }
  $bodyText = $Body.Trim()
  if ($Issue -gt 0) { $bodyText = "$bodyText`n`nIssue: #$Issue" }
} else {
  if ($Issue -le 0) { Stop-Ship '-Issue <N> is required for a build.' }
  if (-not "$Title".Trim()) { Stop-Ship '-Title is required: the PR title.' }
  if (-not "$Entry".Trim()) { Stop-Ship '-Entry is required: the buildlog detail after the summary (buildlog/README.md).' }
  $build = Get-BuildBody
  $bodyText = $build.Text
}

$dirty = "$(& git status --porcelain)".Trim()
if ($dirty) { Stop-Ship 'the worktree has uncommitted changes. Commit them first (step 10).' }

# ---- Already shipped? ---------------------------------------------------------
if (-not $Lane -and (Get-OpenPr) -eq 0) { Exit-IfShipped }

# ---- The owner's list checked, current with the default branch, push, PR ----
if (-not $Lane) { Assert-OwnerListChecked $build.Calls.Count }
Assert-NoOverlap

& git push -u origin $branch 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Ship "git push of $branch failed." }

$pr = Get-OpenPr
if ($pr -eq 0) {
  $bodyFile = [System.IO.Path]::GetTempFileName()
  [System.IO.File]::WriteAllText($bodyFile, $bodyText)
  $prTitle = $Title
  if (-not "$prTitle".Trim()) { $prTitle = "$(& git log -1 --format=%s)".Trim() }
  if ($prTitle.Contains('"')) { Stop-Ship 'the PR title cannot hold a double quote; Windows PowerShell 5.1 would split it into extra gh fields. Pass -Title without one.' }
  $created = Invoke-Gh 'opening the PR' @('api', 'repos/{owner}/{repo}/pulls', '-f', "head=$branch", '-f', "base=$defaultBranch", '-f', "title=$prTitle", '-F', "body=@$bodyFile", '--jq', '.number')
  Remove-Item -LiteralPath $bodyFile -ErrorAction SilentlyContinue
  if ($created -notmatch '^\d+$') { Stop-Ship "opening the PR gave no number: $created" }
  $pr = [int]$created
  Write-Output "PR: #$pr opened"
} else {
  Write-Output "PR: #$pr (already open)"
  if (-not $Lane) { Set-PrBody $pr $bodyText }
}

# ---- The buildlog fragment (builds only) ------------------------------------
if (-not $Lane) {
  $fragment = "buildlog/$Issue-$pr.md"
  if (Test-Path -LiteralPath $fragment) {
    Write-Output "buildlog: $fragment (already there)"
  } else {
    $date = (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd')
    $line = "- $date - #$Issue $($Title.Trim()) (PR #$pr). $($Entry.Trim())"
    New-Item -ItemType Directory -Force -Path 'buildlog' | Out-Null
    [System.IO.File]::WriteAllText((Join-Path (Get-Location) $fragment), "$line`n")
    $check = & node (Join-Path $PSScriptRoot '..\scripts\check-buildlog-entry.js') $fragment 2>&1
    if ($LASTEXITCODE -ne 0) {
      Remove-Item -LiteralPath $fragment
      Stop-Ship "$("$check".Trim()) Fix -Entry and run ship again."
    }
    & git add -- $fragment
    & git commit -q -m "Buildlog fragment for #$Issue" 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Stop-Ship "committing $fragment failed." }
    & git push origin $branch 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { Stop-Ship "git push of the buildlog fragment failed." }
    Write-Output "buildlog: $fragment"
  }
}

# ---- Green, then merge ------------------------------------------------------
$sha = Get-PinnedHead $pr
Write-Output "checks: waiting for $($requiredChecks -join ', ') to go green"
Wait-Green $sha
Write-Output 'checks: green'

if ($Lane) {
  Write-Output "lane: PR #$pr is green. Show the owner the check output; after their yes in chat, run: tools/ship.ps1 -Lane -Merge"
  exit 0
}

# A run with calls waits here for the owner (#251, pipeline/steps/11-ship.md).
if ($build.Calls.Count -gt 0) {
  $short = $sha.Substring(0, 7)
  Write-Output "owner: PR #$pr is green at $short and holds $($build.Calls.Count) call(s). Send the owner the calls (pipeline/steps/11-ship.md); after his merge in chat, add 'Owner: merge $short' to each Call line and run: tools/ship.ps1 -Issue $Issue -Merge"
  exit 0
}

Complete-BuildMerge $pr $sha
