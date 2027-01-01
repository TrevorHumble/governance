# spawn-check: a PreToolUse hook on Agent. It denies a spawn whose model, effort or agent type differs
# from its seat in seats.json. The seat comes from a role tag that starts the spawn's description: [<role>],
# or [<role> hard] for the hard award. It denies a missing or unknown tag rather than guess.
# For a role with a hard award, it denies a spawn that names no issue (one with no issue of its
# own names #0, which is never read), and an untagged spawn naming an issue that carries the hard
# label or whose labels cannot be read.
# It denies a reviewer role (agent "reviewer" in seats.json) unless run_in_background is exactly
# false, so reviewer-done can fire when the reviewer returns. A reviewer may share the session's
# model.
# It is also the approval gate: where .claude/settings.json wires before-issue-create.ps1, an issue-reviewer
# spawn must name its issue as #<N>, and is denied unless that issue carries owner-approved. A repo
# without that wiring is not gated.
# Labels are read with gh api, each issue in its own repo (owner/name#N, else the origin remote),
# only when a check needs them, once per spawn, all reads within one 5-second deadline; a failed or
# slow read denies. A hard run therefore moves up only spawns naming its own issue.
# The project root (seats.json) is CLAUDE_PROJECT_DIR, else the input's cwd.
# The reason text lives in notes.md; if that file cannot be read, one generic line still denies.
# It fails closed on a spawn it can judge, as before-issue-create does: input that is not empty but
# cannot be parsed is denied, and so is any call when hook-core.ps1 cannot be loaded. It allows,
# silently, on empty input, on input with no tool_input, when seats.json cannot be read, and on
# any other exception.
# An untagged spawn of the built-in web-fetch helper (subagent_type exactly web-fetch) passes, so a
# chat can read a page, unless a file in .claude/agents takes that name. It trusts the name: a
# user-level, managed or --agents agent called web-fetch passes too. Plugin agents are namespaced.
# Not covered: only the Agent tool is seen. A model started another way (claude -p through Bash, a
# remote session, a connector) is never checked, and the role tag and the #N are the agent's own
# word. A hard label left on a closed issue still moves up a spawn naming it, and removing the
# label drops the award at the next spawn; no hook watches the label.
$ErrorActionPreference = 'Stop'

$FALLBACK = 'denied; see .claude/hooks/notes.md.'

function Write-Deny([string[]]$keys, [hashtable]$values = @{}) {
  $parts = @($keys | ForEach-Object { Get-Note 'spawn-check' $_ })
  $text = if ($parts.Count -ne $keys.Count -or $parts -contains $null) { $FALLBACK } else { Fill ($parts -join ' ') $values }
  $out = [ordered]@{ hookSpecificOutput = [ordered]@{
      hookEventName = 'PreToolUse'; permissionDecision = 'deny'; permissionDecisionReason = "spawn-check: $text" } }
  Write-Output ($out | ConvertTo-Json -Compress -Depth 4)
}

# The labels of the given issues (never #0): a hashtable from each issue's Key to its label lines,
# or $null when any read fails, has no repo, throws (gh or git cannot start), or misses the shared
# 5-second deadline. Saved per list of issues, so the checks that need the same list read it once.
# Both repo sources give only plain owner/name, so nothing else reaches the gh command line.
$script:LabelReads = @{}
function Get-IssueLabels([string]$root, $issues) {
  $list = (@($issues | ForEach-Object { $_.Key }) -join ' ')
  if ($script:LabelReads.ContainsKey($list)) { return $script:LabelReads[$list] }
  $byIssue = $null
  try {
    $byIssue = @{}
    $origin = $null
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    foreach ($i in $issues) {
      $repo = $i.Repo
      if (-not $repo) {
        if ($null -eq $origin) { $origin = [string](Get-OriginRepo $root) }
        $repo = $origin
      }
      $left = [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds
      $lines = if ($repo -and $left -gt 0) { Invoke-Gh "api repos/$repo/issues/$($i.Number) --jq .labels[].name" $left } else { $null }
      if ($null -eq $lines) { $byIssue = $null; break }
      $byIssue[$i.Key] = $lines
    }
  } catch { $byIssue = $null }
  $script:LabelReads[$list] = $byIssue
  return $byIssue
}

# The approval gate: in a repo whose settings wire before-issue-create.ps1 (which guards the
# label), an issue-reviewer spawn names one real issue as #<N> (#0 is none), and that issue carries
# owner-approved. $null passes; otherwise the note key and values to deny with. A missing number,
# a failed or slow read, or any exception here denies.
function Test-ApprovalGate([string]$root, $named, $real) {
  try {
    $settings = Join-Path $root '.claude/settings.json'
    if (-not (Test-Path -LiteralPath $settings -PathType Leaf)) { return $null }
    if ((Get-Content -LiteralPath $settings -Raw) -notmatch 'hooks/before-issue-create\.ps1') { return $null }
    # One issue per review: #N, or owner/name#N for an issue in another repo.
    if ($named.Count -ne 1 -or $real.Count -ne 1) { return @{ Key = 'no-issue'; Values = @{} } }
    $number = $real[0].Number
    $labels = Get-IssueLabels $root $real
    if ($null -eq $labels) { return @{ Key = 'not-approved'; Values = @{ number = $number; why = ' (its labels could not be read)' } } }
    if ($labels[$real[0].Key] -ccontains 'owner-approved') { return $null }
    return @{ Key = 'not-approved'; Values = @{ number = $number; why = '' } }
  } catch {
    return @{ Key = 'not-approved'; Values = @{ number = '?'; why = ' (the check failed)' } }
  }
}

# Whether an agent file under .claude/agents names itself $name in its frontmatter. Claude Code
# knows an agent by its name: line, not its file name; quotes and a trailing comment change nothing. A
# folder or file it cannot read counts as taken, so the spawn needs its tag.
function Test-RepoAgent([string]$root, [string]$name) {
  try {
    $dir = Join-Path $root '.claude/agents'
    if (-not (Test-Path -LiteralPath $dir -PathType Container)) { return $false }
    $pattern = '(?m)^name:\s*([''"]?)' + [regex]::Escape($name) + '\1\s*(#.*)?$'
    foreach ($f in Get-ChildItem -LiteralPath $dir -Filter '*.md' -File -Recurse) {
      if ((Get-Content -LiteralPath $f.FullName -Raw) -cmatch $pattern) { return $true }
    }
    return $false
  } catch { return $true }
}

$coreLoaded = $false
try { . (Join-Path $PSScriptRoot 'hook-core.ps1'); $coreLoaded = $true } catch { }

try {
  if (-not $coreLoaded) {
    # Fail closed like before-issue-create: no core means no seat check, so deny any real call.
    if ([Console]::In.ReadToEnd().Trim() -eq '') { exit 0 }
    $out = [ordered]@{ hookSpecificOutput = [ordered]@{
        hookEventName = 'PreToolUse'; permissionDecision = 'deny'; permissionDecisionReason = "spawn-check: $FALLBACK" } }
    Write-Output ($out | ConvertTo-Json -Compress -Depth 4)
    exit 0
  }
  $raw = Read-Stdin
  if ($raw.Trim() -eq '') { exit 0 }
  try { $payload = $raw | ConvertFrom-Json } catch { Write-Deny @('unreadable'); exit 0 }
  if ($null -eq $payload -or $null -eq $payload.tool_input) { exit 0 }

  $root = Get-ProjectRoot $payload
  $seats = Read-Seats $root
  if ($null -eq $seats) { exit 0 }
  $roles = @($seats.roles.PSObject.Properties.Name)
  $list = $roles -join ', '

  $tag = Get-RoleTag $payload.tool_input.description
  if ($null -eq $tag) {
    # The same name is exempt in check-served-models-core.js checkSpawn; keep the two in step by hand.
    $type = $payload.tool_input.subagent_type
    if ($type -is [string] -and $type -ceq 'web-fetch' -and -not (Test-RepoAgent $root 'web-fetch')) { exit 0 }
    Write-Deny @('no-tag') @{ roles = $list }; exit 0
  }
  $role = $tag.Role
  $hard = $tag.Hard
  if ($roles -cnotcontains $role) { Write-Deny @('unknown', 'no-tag') @{ tag = $role; roles = $list }; exit 0 }

  $award = $null
  $hardAwards = Get-HardAwards $seats
  if ($hardAwards) {
    $p = $hardAwards.PSObject.Properties[$role]
    if ($p) { $award = $p.Value }
  }
  if ($hard -and $null -eq $award) { Write-Deny @('unknown') @{ tag = "$role hard" }; exit 0 }
  # Only the labels of the issues a spawn names move it up, so a hard run elsewhere never does.
  # #0 names no issue and is never read. An award role must name at least one, so a hard run's
  # spawn that forgot its #N is caught.
  $named = Get-NamedIssues $payload.tool_input.description
  $real = @($named | Where-Object { $_.Number -cne '0' })
  if ($null -ne $award) {
    if ($named.Count -eq 0) { Write-Deny @('no-issue-named') @{ role = $role }; exit 0 }
    if (-not $hard -and $real.Count -gt 0) {
      $labels = Get-IssueLabels $root $real
      if ($null -eq $labels) { Write-Deny @('hard-unread') @{ role = $role }; exit 0 }
      foreach ($i in $real) {
        # Any case: a false match only costs a costlier seat.
        if ($labels[$i.Key] -contains 'hard') { Write-Deny @('hard-run') @{ role = $role; issue = $i.Key }; exit 0 }
      }
    }
  }

  $background = $payload.tool_input.run_in_background
  if ((Get-ReviewerRoles $seats) -ccontains $role -and -not ($background -is [bool] -and $background -eq $false)) {
    Write-Deny @('foreground')
    exit 0
  }

  if ($role -ceq 'issue-reviewer') {
    $gate = Test-ApprovalGate $root $named $real
    if ($gate) { Write-Deny @($gate.Key) $gate.Values; exit 0 }
  }

  $seat = if ($hard) { $award } else { $seats.roles.$role }
  $label = if ($hard) { "$role hard" } else { $role }
  $alias = Get-Family $seat.model
  $effort = [string]$seat.effort
  $model = Get-Family $payload.tool_input.model
  $passed = $payload.tool_input.effort
  if ($passed -isnot [string] -and $null -ne $passed -and $passed.PSObject.Properties['level']) { $passed = $passed.level }
  $passed = if ($passed -is [string]) { $passed.ToLowerInvariant() } else { $null }

  if ($model -ne $alias -or $passed -ne $effort.ToLowerInvariant()) {
    Write-Deny @('wrong-seat') @{ tag = $label; alias = $alias; effort = $effort
      model = $(if ($model) { $model } else { 'none' }); passed = $(if ($passed) { $passed } else { 'none' }) }
    exit 0
  }
  # A seat's tools come from its agent file, so another agent type would bring tools it must not have.
  $type = $payload.tool_input.subagent_type
  if ($seats.roles.$role.agent -and ($type -isnot [string] -or $type -cne $seats.roles.$role.agent)) {
    Write-Deny @('wrong-agent') @{ tag = $label; agent = $seats.roles.$role.agent }
  }
  exit 0
} catch {
  exit 0
}
