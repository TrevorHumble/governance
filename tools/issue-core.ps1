# issue-core.ps1: issue-number-keyed helpers for the commit-msg gate.
# Dot-source this file; do not run it directly.
# Windows PowerShell 5.1-compatible: no ternary, no ??, no &&, no ||.
# Reads git through Get-GitPathList, from tools/governance-sync-core.ps1.

. (Join-Path $PSScriptRoot 'governance-sync-core.ps1')

# Resolve-IssueNumber: deterministic, two-source resolution. Returns an int > 0,
# or 0 if unresolvable.
#   1. Message first: (#\d+), or any of GitHub's 9 auto-close keywords
#      (close/closes/closed, fix/fixes/fixed, resolve/resolves/resolved)
#      followed by #\d+ (case-insensitive) -- the GitHub auto-close carrier.
#   2. Branch fallback: only an anchored mandatory-prefix token
#      (?:^|[-/])issue[-/](\d+)(?:$|[-/]), so 'enforce/v4-s1-audit-core' does NOT
#      resolve (no issue[-/] prefix) but 'feat/issue-46' resolves to 46; bare
#      numerals in version strings are never captured.
function Resolve-IssueNumber {
  param(
    [string]$Message,
    [string]$Branch
  )

  # --- message-first ---
  if ($Message) {
    if ($Message -match '(?i)(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+#(\d+)') {
      return [int]$Matches[1]
    }
    if ($Message -match '\(#(\d+)\)') {
      return [int]$Matches[1]
    }
  }

  # --- branch fallback ---
  if ($Branch) {
    if ($Branch -match '(?i)(?:^|[-/])issue[-/](\d+)(?:$|[-/])') {
      return [int]$Matches[1]
    }
  }

  return 0
}

# Test-StagedHasCode: $true if any staged path is CODE (anything not ending in
# .md/.markdown, case-insensitive; folder location such as docs/ does NOT
# exempt a path). Deletions are INCLUDED (no --diff-filter), so a commit that
# only deletes code files still counts as CODE. Throws when git cannot be read,
# since an empty answer would read as "no code staged".
function Test-StagedHasCode {
  $ErrorActionPreference = 'Stop'
  $paths = Get-GitPathList -ArgumentList @('-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z')
  foreach ($p in $paths) {
    if ($p -notmatch '(?i)\.(md|markdown)$') { return $true }
  }
  return $false
}
