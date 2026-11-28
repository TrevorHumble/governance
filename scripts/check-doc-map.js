// scripts/check-doc-map.js
// CI gate on the doc map, `docCurrencyPaths` in repo-profile.json. The rules live in
// check-doc-map-core.js; this file reads the profile and asks git for the files.
//
//   node scripts/check-doc-map.js              check the map against the tracked files
//   node scripts/check-doc-map.js --worktree   print only the doc paths the map names for the files
//                                              changed since the base, uncommitted and new files
//                                              too; nothing when there are none
//   node scripts/check-doc-map.js --base <ref> with --worktree, compare with <ref> instead
'use strict';

const fs = require('fs');
const path = require('path');
const { run, docsFor, failLine } = require('./check-doc-map-core');
const { ownedElsewhere } = require('./check-token-budget-core');
const { baseRef, git, untrackedFiles } = require('./check-token-budget');

const REPO_ROOT = path.join(__dirname, '..');

function readJson(root, file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  } catch {
    return {};
  }
}

const zList = (out) => out.split('\0').filter(Boolean);

function main({ root = REPO_ROOT, argv = process.argv.slice(2), env = process.env } = {}) {
  const profile = readJson(root, 'repo-profile.json');
  // A doc is a file: a folder cannot be reviewed as one.
  const exists = (doc) => {
    try {
      return fs.statSync(path.join(root, doc)).isFile();
    } catch {
      return false;
    }
  };

  if (argv.includes('--worktree')) {
    const shape = run({ profile, exists, trackedFiles: [] });
    if (shape.exitCode !== 0) return shape;
    const found = baseRef(argv, env);
    if (found.error) return { lines: [failLine(found.error)], exitCode: 1 };
    const base = found.ref || `origin/${env.GITHUB_BASE_REF || profile.defaultBranch || 'main'}`;
    let changed;
    try {
      const from = git(root, ['merge-base', base, 'HEAD']).trim();
      changed = [
        ...zList(git(root, ['diff', '--name-only', '-z', '--no-renames', from])),
        ...untrackedFiles(root),
      ];
    } catch (err) {
      return {
        lines: [failLine(`cannot ask git what changed since ${base} (${err.message.trim()}).`)],
        exitCode: 1,
      };
    }
    return { lines: docsFor(profile.docCurrencyPaths, changed), exitCode: 0 };
  }

  let trackedFiles;
  try {
    trackedFiles = zList(git(root, ['ls-files', '-z']));
  } catch (err) {
    return { lines: [failLine(`cannot list tracked files (${err.message.trim()}).`)], exitCode: 1 };
  }
  // A child maps only its own files: shared files are the parent's to describe.
  const isShared = ownedElsewhere(profile, readJson(root, 'governance-manifest.json').sharedPaths);
  return run({ profile, exists, trackedFiles, isShared });
}

if (require.main === module) {
  const { lines, exitCode } = main();
  for (const line of lines) console.log(line);
  process.exitCode = exitCode;
}

module.exports = { main };
