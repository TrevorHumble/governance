# tools/repo-profile-core.ps1: single-homed repo-profile.json reader. Dot-source
# this file; do not run it directly (mirrors the -core.ps1 convention of
# tools/issue-core.ps1).
#
# Why this file exists instead of four private copies: DESIGN.md at the governance-v1 tag.
#
# Windows PowerShell 5.1-compatible: no ternary, no ??, no &&, no ||.

# FieldDefaults -- per-field fallback values a caller needs no -Default
# argument for; Get-RepoProfileValue supplies one automatically when the
# field is listed here. A field not listed here still requires -Default from
# the caller (or falls back to $null with none).
$FieldDefaults = @{
  defaultBranch = 'main'
  # The labels that mark an issue as a stranger's text (AGENTS.md, "Rules"). The issue guard sets
  # this one on any issue opened outside the pipeline. Read it through Get-OutsideLabels, which
  # always counts it.
  outsideLabels = @('unverified-issue')
}

# Get-RepoProfileValue -- reads one field out of repo-profile.json, resolved
# by default at <this file's own directory>\..\repo-profile.json (the repo
# root), so every caller gets the same answer regardless of its own location
# under tools/. Pass -ProfilePath to read a different profile file instead
# (the governance-sync tool's own use: reading a child repo's profile rather
# than this repo's own). Returns $Default (or, if the caller omitted
# -Default, this file's own $FieldDefaults entry for $Field, if any) when the
# profile file does not exist, the field is absent, or the field's value is
# falsy (empty string, empty array, $null): a caller never has to separately
# null-check before using the result.
function Get-RepoProfileValue {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Field,
    $Default = $null,
    [string]$ProfilePath
  )
  if (-not $PSBoundParameters.ContainsKey('Default') -and $FieldDefaults.ContainsKey($Field)) {
    $Default = $FieldDefaults[$Field]
  }
  $profilePath = $ProfilePath
  if (-not $profilePath) {
    $profilePath = Join-Path $PSScriptRoot '..\repo-profile.json'
  }
  if (-not (Test-Path $profilePath)) {
    return $Default
  }
  try {
    $repoProfile = Get-Content $profilePath -Raw | ConvertFrom-Json
  } catch {
    return $Default
  }
  $value = $repoProfile.$Field
  if ($null -eq $value) {
    return $Default
  }
  if ($value -is [string] -and $value -eq '') {
    return $Default
  }
  if (($value -is [array] -or $value -is [System.Collections.ICollection]) -and $value.Count -eq 0) {
    return $Default
  }
  return $value
}

# Get-OutsideLabels -- the labels that mark a stranger's issue: the default above, plus any a child's
# repo-profile.json lists in outsideLabels. A child's list adds and never drops the default, so one
# missed label opens nothing. Every reader of the field goes through here, so none gets the plain
# Get-RepoProfileValue answer, where a child's list would replace the default.
function Get-OutsideLabels {
  $labels = @($FieldDefaults['outsideLabels']) + @(Get-RepoProfileValue -Field 'outsideLabels')
  return @($labels | Select-Object -Unique)
}
