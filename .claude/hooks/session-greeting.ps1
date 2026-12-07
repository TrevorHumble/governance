# session-greeting: a SessionStart hook. It adds a greeting the model reads before the first prompt,
# plus warnings when something would override the seats in seats.json or keep reviewers from starting:
#   - CLAUDE_CODE_EFFORT_LEVEL is set, or CLAUDE_CODE_SUBAGENT_MODEL_FORCE is 1;
#   - CLAUDE_CODE_FORK_SUBAGENT is not 0 (fork mode is on by default, and while it is on the Agent
#     tool may offer no run_in_background, so spawn-check refuses every reviewer);
#   - a maxEffortLevel in settings is below a seat's effort;
#   - a .run_state/hard-<N> at the project root whose state could not be read (unknown), or whose
#     issue is closed but whose file would not go (stuck).
# It also:
#   - clears each .run_state/hard-<N> whose issue is closed, and the old shared .run_state/hard,
#     which nothing reads now, and names what it cleared. No agent deletes there. A marker is the
#     run's issue in the origin repo, which is where start-run files it;
#   - turns the git hooks on (core.hooksPath, through tools/setup-hooks.ps1, since a fresh
#     clone does not carry it) and adds a line saying whether commit-msg and pre-commit are armed;
#     with no tools/setup-hooks.ps1 it skips that line.
# The project root is CLAUDE_PROJECT_DIR, else the input's cwd. It never blocks. Unreadable input
# prints nothing; a seats.json that is missing or odd drops only the checks that need it, and the
# hello line always prints.
$ErrorActionPreference = 'Stop'

$EFFORTS = @('low', 'medium', 'high', 'xhigh', 'max')

# The lowest maxEffortLevel any settings file sets, as an index into $EFFORTS, or -1 for none.
function Get-LowestCap([string]$root) {
  $configDir = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME '.claude' }
  $files = @((Join-Path $root '.claude/settings.json'), (Join-Path $root '.claude/settings.local.json'),
    (Join-Path $configDir 'settings.json'))
  $lowest = -1
  foreach ($f in $files) {
    try {
      $cap = (Get-Content -LiteralPath $f -Raw | ConvertFrom-Json).maxEffortLevel
      $i = if ($cap -is [string]) { $EFFORTS.IndexOf($cap.ToLowerInvariant()) } else { -1 }
      if ($i -ge 0 -and ($lowest -lt 0 -or $i -lt $lowest)) { $lowest = $i }
    } catch { }
  }
  return $lowest
}

# git's output, trimmed. Windows PowerShell 5.1 turns a native command's stderr into a terminating
# error under 'Stop', even with 2>$null, so the preference is relaxed inside this function only.
function Get-Git([string[]]$GitArgs) {
  $ErrorActionPreference = 'Continue'
  return "$(& git @GitArgs 2>$null)".Trim()
}

try {
  . (Join-Path $PSScriptRoot 'hook-core.ps1')
  $payload = (Read-Stdin) | ConvertFrom-Json
  if ($null -eq $payload) { exit 0 }
  $hello = Get-Note 'session-greeting' 'hello'
  if (-not $hello) { exit 0 }
  $lines = @($hello)
  $root = Get-ProjectRoot $payload

  # Turn the git hooks on, then say which of the two are armed: the path is set and the file is there.
  try {
    $setup = if ($root) { Join-Path $root 'tools/setup-hooks.ps1' } else { $null }
    if ($setup -and (Test-Path -LiteralPath $setup -PathType Leaf)) {
      . $setup
      # Write core.hooksPath only when the project dir is itself the repo root (an enclosing repo's
      # config is never touched), the path is unset or already .githooks (a custom one is kept), and
      # .githooks/commit-msg exists. Otherwise skip and say why.
      $top = Get-Git @('-C', $root, 'rev-parse', '--show-toplevel')
      $prefix = Get-Git @('-C', $root, 'rev-parse', '--show-prefix')
      $path = ''
      $why = ''
      if (-not $top -or $prefix) {
        $why = Get-Note 'session-greeting' 'githooks-elsewhere'
      } else {
        $path = Get-Git @('-C', $top, 'config', '--get', 'core.hooksPath')
        if ($path -and $path -ne '.githooks') {
          $why = Get-Note 'session-greeting' 'githooks-kept'
        } elseif (-not (Test-Path -LiteralPath (Join-Path $top '.githooks/commit-msg') -PathType Leaf)) {
          $why = Get-Note 'session-greeting' 'githooks-missing'
        } elseif ($path -ne '.githooks') {
          $null = Set-HooksPath -RepoRoot $top
          $path = Get-Git @('-C', $top, 'config', '--get', 'core.hooksPath')
        }
      }
      $state = @{}
      foreach ($name in @('commit-msg', 'pre-commit')) {
        $armed = $top -and $path -eq '.githooks' -and (Test-Path -LiteralPath (Join-Path $top ".githooks/$name") -PathType Leaf)
        $state[$name] = if ($armed) { 'armed' } else { 'not armed' }
      }
      $note = Get-Note 'session-greeting' 'githooks'
      if ($note) {
        $text = Fill $note @{ commitMsg = $state['commit-msg']; preCommit = $state['pre-commit'] }
        if ($why) { $text = "$text $why" }
        $lines += $text
      }
    }
  } catch { }
  $seats = Read-Seats $root

  # Each check stands alone: one that throws on an odd seats.json drops only itself.
  if ($env:CLAUDE_CODE_EFFORT_LEVEL) { $lines += Fill (Get-Note 'session-greeting' 'env') @{ name = 'CLAUDE_CODE_EFFORT_LEVEL' } }
  if ($env:CLAUDE_CODE_SUBAGENT_MODEL_FORCE -eq '1') { $lines += Fill (Get-Note 'session-greeting' 'env') @{ name = 'CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1' } }
  if ($env:CLAUDE_CODE_FORK_SUBAGENT -ne '0') { $lines += Get-Note 'session-greeting' 'fork' }

  try {
    if ($seats -and $root) {
      $cap = Get-LowestCap $root
      if ($cap -ge 0) {
        # The first seat, roles then hard awards, whose effort is above the cap.
        $candidates = @($seats.roles.PSObject.Properties | ForEach-Object { @{ label = $_.Name; effort = $_.Value.effort } })
        $hardAwards = Get-HardAwards $seats
        if ($hardAwards) {
          $candidates += @($hardAwards.PSObject.Properties | ForEach-Object { @{ label = "$($_.Name) hard"; effort = $_.Value.effort } })
        }
        $found = $null
        foreach ($c in $candidates) {
          if (-not $found -and $EFFORTS.IndexOf([string]$c.effort) -gt $cap) { $found = $c }
        }
        if ($found) {
          $lines += Fill (Get-Note 'session-greeting' 'cap') @{ cap = $EFFORTS[$cap]; role = $found.label; effort = $found.effort }
        }
      }
    }
  } catch { }

  # Hard markers: each .run_state/hard-<N> whose issue is closed is removed here, by its real file
  # name (hard-05 too), one at a time, so a file that will not go is named stuck and the rest carry
  # on. No -Force: a read-only marker stays. One another session removed first is not stuck. The
  # reads share one 5-second budget; a marker not read in time, or with no origin repo, is named
  # unknown and kept. Every note names the real files.
  try {
    $dir = if ($root) { Join-Path $root '.run_state' } else { $null }
    $cleared = @()
    $unknown = @()
    $stuck = @()
    $old = if ($dir) { Join-Path $dir 'hard' } else { $null }
    if ($old -and (Test-Path -LiteralPath $old -PathType Leaf)) {
      try { Remove-Item -LiteralPath $old -ErrorAction Stop; $lines += Get-Note 'session-greeting' 'marker-old' } catch { if (Test-Path -LiteralPath $old) { $stuck += 'hard' } }
    }
    $files = Get-HardMarkerFiles $root
    if ($files.Count -gt 0) {
      $repo = Get-OriginRepo $root
      $deadline = [DateTime]::UtcNow.AddSeconds(5)
      foreach ($n in @($files.Keys)) {
        $state = $null
        $left = [int]($deadline - [DateTime]::UtcNow).TotalMilliseconds
        if ($repo -and $left -gt 0) { try { $state = Invoke-Gh "api repos/$repo/issues/$n --jq .state" $left } catch { } }
        $word = if ($state) { [string]$state[0] } else { '' }
        if ($word -ceq 'closed') {
          foreach ($f in $files[$n]) {
            try { Remove-Item -LiteralPath $f.FullName -ErrorAction Stop; $cleared += $f.Name } catch { if (Test-Path -LiteralPath $f.FullName) { $stuck += $f.Name } }
          }
        } elseif ($word -cne 'open') { $unknown += @($files[$n] | ForEach-Object { $_.Name }) }
      }
    }
    if ($cleared.Count -gt 0) { $lines += Fill (Get-Note 'session-greeting' 'marker') @{ markers = ($cleared -join ', ') } }
    if ($unknown.Count -gt 0) { $lines += Fill (Get-Note 'session-greeting' 'marker-unknown') @{ markers = ($unknown -join ', ') } }
    if ($stuck.Count -gt 0) { $lines += Fill (Get-Note 'session-greeting' 'marker-stuck') @{ markers = ($stuck -join ', ') } }
  } catch { }

  $out = [ordered]@{ hookSpecificOutput = [ordered]@{
      hookEventName = 'SessionStart'; additionalContext = (@($lines | Where-Object { $_ }) -join ' ') } }
  Write-Output ($out | ConvertTo-Json -Compress -Depth 4)
  exit 0
} catch {
  exit 0
}
