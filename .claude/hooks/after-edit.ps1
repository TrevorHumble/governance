# after-edit: a PostToolUse hook on Edit and Write. When the edited file matches repo-profile.json's
# docCurrencyPaths, it adds a note the model reads next to the result. It never blocks.
# A list (an exact path, a folder, or a -like pattern with *) gives a note naming the path. A map, glob
# to docs, gives a note naming the docs of every glob the path matches, by the glob rule in
# scripts/check-doc-map-core.js; a hit mapped only to [] gives none. An empty list or map means no note.
# The profile is read from the project root (CLAUDE_PROJECT_DIR, else the input's cwd). The edited
# path is made relative to the longest of the project root and the input's cwd that contains it, so a
# worktree under the root (cwd) matches the same entries as the root does.
# Not covered: an edit made by Bash or another process, which fires no Edit or Write hook.
# Any problem, including a map of the wrong shape, prints nothing.
$ErrorActionPreference = 'Stop'

function Get-Relative([string]$file, [string]$root) {
  if (-not $root) { return $null }
  $r = ($root -replace '\\', '/').TrimEnd('/') + '/'
  if ($file.StartsWith($r, [System.StringComparison]::OrdinalIgnoreCase)) {
    return @{ Rel = $file.Substring($r.Length); Length = $r.Length }
  }
  return $null
}

# An entry as compared: forward slashes, no leading ./, no trailing /.
function Get-Entry([string]$entry) {
  return (($entry -replace '\\', '/') -replace '^\./', '').TrimEnd('/')
}

# The map's glob rule, as in scripts/check-doc-map-core.js: **/ is zero or more folders, * any
# characters including /, the rest literal; an entry with no * matches that path or anything under it.
function Test-MapEntry([string]$entry, [string]$rel) {
  $e = Get-Entry $entry
  if ($e -eq '') { return $false }
  if (-not $e.Contains('*')) {
    return ($rel -ieq $e -or $rel.StartsWith("$e/", [System.StringComparison]::OrdinalIgnoreCase))
  }
  $re = ''
  $i = 0
  while ($i -lt $e.Length) {
    if ($e.Substring($i).StartsWith('**/')) { $re += '(?:.*/)?'; $i += 3 }
    elseif ($e[$i] -eq '*') { $re += '.*'; $i += 1 }
    else { $re += [regex]::Escape([string]$e[$i]); $i += 1 }
  }
  # CultureInvariant, so the case rule is the same as JS's i flag in every locale.
  $opts = [System.Text.RegularExpressions.RegexOptions]'IgnoreCase, CultureInvariant'
  return [regex]::IsMatch($rel, "^$re$", $opts)
}

# A doc path as check-doc-map-core.js allows it: a non-empty string inside the repo (not absolute,
# no .. segment) that stays plain text in the note (no backtick or line break).
function Test-DocPath($doc) {
  if ($doc -isnot [string] -or $doc -eq '') { return $false }
  $n = Get-Entry $doc
  if ($n -match '^([a-zA-Z]:)?/' -or ($n -split '/') -contains '..') { return $false }
  return -not ($n -match '[`\r\n]')
}

try {
  . (Join-Path $PSScriptRoot 'hook-core.ps1')
  $payload = (Read-Stdin) | ConvertFrom-Json
  if ($null -eq $payload) { exit 0 }
  $file = $payload.tool_input.file_path
  if ($file -isnot [string] -or $file -eq '') { exit 0 }
  $file = $file -replace '\\', '/'

  $root = Get-ProjectRoot $payload
  if (-not $root) { exit 0 }
  $profile = Get-Content -LiteralPath (Join-Path $root 'repo-profile.json') -Raw | ConvertFrom-Json
  $map = $profile.docCurrencyPaths
  $isMap = $map -is [System.Management.Automation.PSCustomObject]
  $paths = @(if (-not $isMap) { $map | Where-Object { $_ -is [string] -and $_ -ne '' } })
  if (-not $isMap -and $paths.Count -eq 0) { exit 0 }

  $found = $null
  foreach ($candidate in @($root, $payload.cwd)) {
    if ($candidate -isnot [string]) { continue }
    $hit = Get-Relative $file $candidate
    if ($hit -and (-not $found -or $hit.Length -gt $found.Length)) { $found = $hit }
  }
  if (-not $found) { exit 0 }
  $rel = $found.Rel

  if ($isMap) {
    $docs = [System.Collections.Generic.List[string]]::new()
    foreach ($prop in $map.PSObject.Properties) {
      $list = $prop.Value
      if ((Get-Entry $prop.Name) -eq '' -or $prop.Name.IndexOfAny([char[]]'?[') -ge 0) { exit 0 }
      if ($list -isnot [array]) { exit 0 }
      foreach ($d in $list) { if (-not (Test-DocPath $d)) { exit 0 } }
      if (Test-MapEntry $prop.Name $rel) {
        foreach ($d in $list) { if (-not $docs.Contains($d)) { $docs.Add($d) } }
      }
    }
    if ($docs.Count -eq 0) { exit 0 }
    $named = ($docs | ForEach-Object { "``$_``" }) -join ', '
  } else {
    $matched = $false
    foreach ($p in $paths) {
      $entry = Get-Entry $p
      if ($entry -eq '') { continue }
      if ($entry.Contains('*')) { if ($rel -like $entry) { $matched = $true } }
      elseif (Test-MapEntry $entry $rel) { $matched = $true }
    }
    if (-not $matched) { exit 0 }
    $named = 'the docs that describe it'
  }

  $note = Get-Note 'after-edit'
  if (-not $note) { exit 0 }
  $out = [ordered]@{ hookSpecificOutput = [ordered]@{
      hookEventName = 'PostToolUse'; additionalContext = (Fill $note @{ path = $rel; docs = $named }) } }
  Write-Output ($out | ConvertTo-Json -Compress -Depth 4)
  exit 0
} catch {
  exit 0
}
