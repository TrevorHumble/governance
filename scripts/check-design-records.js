// scripts/check-design-records.js
// Gate on a design file's shape: the header it opens with, and each record's date and issue line,
// `Decided:`, `Why:` and `Gave up:` lines, and length. The rules live in
// check-design-records-core.js. This file reads the design file, then each `*.md` in the
// `design/` folder beside it, one record per file. A missing folder is not an error, so a repo
// needs no change to its own `check:design` command to start using the folder.
//
//   node scripts/check-design-records.js <design file>
'use strict';

const fs = require('fs');
const path = require('path');
const { FOLDER, run, runRecord, failLine } = require('./check-design-records-core');

/**
 * The verdicts on everything in the folder beside the design file, in name order. The folder holds
 * only records, so any other entry fails rather than going unchecked: a subfolder, a link, or a
 * file not named `<issue>-<slug>.md` in lower case.
 * @param {string} designFile the design file's path as given
 * @returns {{lines: string[], exitCode: number}}
 */
function checkFolder(designFile) {
  const dir = path.join(path.dirname(designFile), FOLDER);
  let names;
  try {
    names = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return { lines: [], exitCode: 0 };
    return { lines: [failLine(`cannot read ${dir} (${err.message}).`)], exitCode: 1 };
  }
  const lines = [];
  let exitCode = 0;
  for (const entry of [...names].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const { name } = entry;
    const file = path.join(dir, name);
    if (!entry.isFile()) {
      lines.push(failLine(`${file} is not a record file, and the folder holds only records.`));
      exitCode = 1;
      continue;
    }
    const r = runRecord({ text: fs.readFileSync(file, 'utf8'), path: file, name });
    lines.push(...r.lines);
    exitCode = Math.max(exitCode, r.exitCode);
  }
  return { lines, exitCode };
}

function main({ argv = process.argv.slice(2) } = {}) {
  const args = argv.filter((a) => a !== '--');
  if (args.length !== 1 || args[0].startsWith('--')) {
    return { lines: [failLine('usage: check-design-records.js <design file>')], exitCode: 1 };
  }
  let text;
  try {
    text = fs.readFileSync(args[0], 'utf8');
  } catch (err) {
    return { lines: [failLine(`cannot read ${args[0]} (${err.message}).`)], exitCode: 1 };
  }
  const file = run({ text, path: args[0] });
  const folder = checkFolder(args[0]);
  return {
    lines: [...file.lines, ...folder.lines],
    exitCode: Math.max(file.exitCode, folder.exitCode),
  };
}

if (require.main === module) {
  const { lines, exitCode } = main();
  for (const line of lines) console.log(line);
  process.exitCode = exitCode;
}

module.exports = { main };
