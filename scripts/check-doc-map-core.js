// scripts/check-doc-map-core.js
// Pure rules for the doc map, `docCurrencyPaths` in repo-profile.json: its shape, that each doc it
// names exists, and, with `docMapComplete`, that every tracked file the repo owns maps to a glob. Also which docs
// a set of changed files maps to. No process or filesystem access here.
//
// The glob rule, matched by .claude/hooks/after-edit.ps1 too (tests/doc-map-glob-cases.js runs the
// same cases against both): `**/` matches zero or more folders, `*` any run of characters including
// `/`, every other character is literal. An entry with no `*` matches that path or anything under
// it. `?` and `[` are refused, so no other wildcard can mean one thing here and another there.
// Paths are repo-relative with forward slashes, compared case-insensitively.
'use strict';

const RULE =
  '`docCurrencyPaths` is a list of paths, or a map of glob to a list of doc paths (`[]` when no doc describes those files); `docMapComplete: true` needs a map.';
const PREFIX = 'check-doc-map: FAIL, ';
const failLine = (text) => `${PREFIX}${text} Rule: ${RULE}`;
const MAX_NAMED = 20;

/** An entry as compared: forward slashes, no leading `./`, no trailing `/`. */
function normalize(entry) {
  return entry.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
}

/** The anchored, case-insensitive regex for a glob that holds `*`. */
function globToRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length;) {
    if (glob.startsWith('**/', i)) {
      re += '(?:.*/)?';
      i += 3;
    } else if (glob[i] === '*') {
      re += '.*';
      i += 1;
    } else {
      re += glob[i].replace(/[.+?^${}()|[\]\\]/g, '\\$&');
      i += 1;
    }
  }
  return new RegExp(`^${re}$`, 'i');
}

/** Whether a map entry matches a repo-relative file. */
function matches(entry, file) {
  const e = normalize(entry);
  if (e === '') return false;
  if (e.includes('*')) return globToRegex(e).test(file);
  const f = file.toLowerCase();
  const l = e.toLowerCase();
  return f === l || f.startsWith(`${l}/`);
}

// A doc path stays inside the repo and is plain text in the hook's note: no absolute path, no `..`
// segment, no backtick or line break.
const isDocPath = (d) => {
  const n = normalize(d);
  return !/^([a-z]:)?\//i.test(n) && !n.split('/').includes('..') && !/[`\r\n]/.test(n);
};

const isMap = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The problems with a map's shape, each naming its key; empty when the shape is good. */
function mapProblems(map) {
  const problems = [];
  const seen = new Set();
  for (const [glob, docs] of Object.entries(map)) {
    // Globs compare case-insensitively, and PowerShell refuses keys that differ only in case.
    const key = normalize(glob).toLowerCase();
    if (key !== '' && seen.has(key)) problems.push(`glob "${glob}" repeats another glob`);
    seen.add(key);
    if (normalize(glob) === '') problems.push('an empty glob');
    else if (/[?[]/.test(glob)) problems.push(`glob "${glob}" uses ? or [`);
    if (!Array.isArray(docs) || docs.some((d) => typeof d !== 'string' || d === '')) {
      problems.push(`glob "${glob}" is not a list of doc paths`);
    } else {
      const bad = docs.find((d) => !isDocPath(d));
      if (bad) problems.push(`glob "${glob}" names "${bad}", which is not a path inside the repo`);
    }
  }
  return problems;
}

/**
 * The docs the map names for any of the files, each once, in map order. A list form names none.
 * @param {unknown} map docCurrencyPaths
 * @param {string[]} files repo-relative paths
 */
function docsFor(map, files) {
  if (!isMap(map)) return [];
  const docs = [];
  for (const [glob, list] of Object.entries(map)) {
    if (!Array.isArray(list) || !files.some((f) => matches(glob, f))) continue;
    for (const d of list) if (!docs.includes(d)) docs.push(d);
  }
  return docs;
}

/**
 * @param {{profile: object, exists: (doc: string) => boolean, trackedFiles: string[],
 *   isShared?: (file: string) => boolean}} input isShared drops files a child does not own
 * @returns {{lines: string[], exitCode: number}}
 */
function run({ profile, exists, trackedFiles, isShared = () => false }) {
  const map = profile.docCurrencyPaths;
  const complete = profile.docMapComplete;
  const fail = (text) => ({ lines: [failLine(text)], exitCode: 1 });

  if (complete !== undefined && typeof complete !== 'boolean') {
    return fail('`docMapComplete` is not true or false.');
  }
  if (map === undefined || map === null || Array.isArray(map)) {
    if (Array.isArray(map) && map.some((p) => typeof p !== 'string')) {
      return fail('`docCurrencyPaths` is a list with an entry that is not a path.');
    }
    if (complete) return fail('`docMapComplete` is true but `docCurrencyPaths` is not a map.');
    return { lines: ['check-doc-map: ok, no map to check.'], exitCode: 0 };
  }
  if (!isMap(map)) return fail('`docCurrencyPaths` is neither a list nor a map.');

  const lines = mapProblems(map).map((p) => failLine(`\`docCurrencyPaths\` has ${p}.`));
  for (const [glob, docs] of Object.entries(map)) {
    if (!Array.isArray(docs)) continue;
    for (const doc of docs) {
      if (typeof doc === 'string' && isDocPath(doc) && !exists(normalize(doc))) {
        lines.push(failLine(`glob "${glob}" names ${doc}, which does not exist.`));
      }
    }
  }
  if (complete && lines.length === 0) {
    const globs = Object.keys(map);
    const unmapped = trackedFiles.filter((f) => !isShared(f) && !globs.some((g) => matches(g, f)));
    if (unmapped.length > 0) {
      const named = unmapped.slice(0, MAX_NAMED).join(', ');
      const more = unmapped.length > MAX_NAMED ? `, and ${unmapped.length - MAX_NAMED} more` : '';
      lines.push(failLine(`these tracked files map to no glob: ${named}${more}.`));
    }
  }
  if (lines.length > 0) return { lines, exitCode: 1 };
  return {
    lines: [
      `check-doc-map: ok, ${Object.keys(map).length} glob(s)${complete ? ', complete' : ''}.`,
    ],
    exitCode: 0,
  };
}

module.exports = { RULE, normalize, globToRegex, matches, isDocPath, docsFor, run, failLine };
