// scripts/check-design-records-core.js
// Pure rules for the design-record check: the header a design file opens with, and the shape and
// length of each record under it. No process or filesystem access here.
'use strict';

const MAX_WORDS = 150;
const NOTE_WORDS = 100;

// The folder of one-record files beside the design file. Two builds that each add a record then
// touch different files, so neither has to catch up with the other before it merges.
const FOLDER = 'design';

// The shape every record keeps, wherever it is written.
const SHAPE =
  'Each record is a `## ` title, then a line with the date and issue (`2026-10-22, #100`), then `Decided:`, `Why:` and `Gave up:` lines. ' +
  `At most ${MAX_WORDS} words per record; aim for under ${NOTE_WORDS}. CI checks this: \`npm run check:design\`.`;

// Everything before the first `## ` line must equal this, after the line endings, trailing
// spaces, and outer blank lines are normalized. The header and every failure line carry the rule,
// so it is in view before any record is written and whenever one fails.
const HEADER = [
  '# DESIGN',
  '',
  `Design records for this repo. A new record is its own file, \`${FOLDER}/<issue>-<slug>.md\`. Older ones are in \`DESIGN.md\`, newest first. ${SHAPE}`,
].join('\n');

// The header before records moved to their own files. A repo that has not updated its design
// file yet still passes, so the change reaches every repo without breaking one. It can go once
// every repo carries the new header.
const OLD_HEADER = ['# DESIGN', '', `Design records for this repo, newest first. ${SHAPE}`].join(
  '\n'
);

// The header's paragraph after the title: repeated in every failure message.
const RULE = HEADER.split('\n\n')[1];

// A record file's name: the issue number the record's date line gives, a dash, then the slug.
const RECORD_NAME = /^(\d+)-[^/\\]+\.md$/;

const DATE_LINE = /^\d{4}-\d{2}-\d{2}, #(\d+)/;
const LABELS = ['Decided:', 'Why:', 'Gave up:'];

const PREFIX = 'check-design-records: FAIL, ';
const failLine = (text) => `${PREFIX}${text} Rule: ${RULE}`;
const noteLine = (text) => `check-design-records: note, ${text}`;

/**
 * The header text in its compared form: `\n` line endings, no trailing whitespace on a line, no
 * blank lines at either end.
 * @param {string[]} lines the lines before the first record
 * @returns {string}
 */
function normalizedHeader(lines) {
  return lines
    .map((l) => l.replace(/\s+$/, ''))
    .join('\n')
    .replace(/^\n+|\n+$/g, '');
}

/**
 * Splits a design file into its header and its records. A record runs from its `## ` line to the
 * line before the next `## ` line, or the end.
 * @param {string} text the file's text
 * @returns {{header: string, records: {title: string, line: number, lines: string[]}[]}}
 *   `line` is the 1-based line number of the record's `## ` line
 */
function parse(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const starts = [];
  lines.forEach((l, i) => {
    if (l.startsWith('## ')) starts.push(i);
  });
  const headerEnd = starts.length > 0 ? starts[0] : lines.length;
  const records = starts.map((start, n) => {
    const end = n + 1 < starts.length ? starts[n + 1] : lines.length;
    return {
      title: lines[start].slice(3).trim(),
      line: start + 1,
      lines: lines.slice(start, end),
    };
  });
  return { header: normalizedHeader(lines.slice(0, headerEnd)), records };
}

/** Every whitespace-separated token of a record, the `##` and the labels included. */
const wordCount = (record) => record.lines.join('\n').split(/\s+/).filter(Boolean).length;

/**
 * The shape problems of one record, wherever it sits: its length, its date and issue line, and its
 * three labels.
 * @param {{lines: string[]}} r the record
 * @returns {{problems: string[], dateLine: string|undefined, issue: string|null, words: number}}
 */
function recordProblems(r) {
  const body = r.lines.slice(1);
  const problems = [];
  const words = wordCount(r);
  if (words > MAX_WORDS) problems.push(`has ${words} words, over the ${MAX_WORDS} limit`);
  const dateLine = body.find((l) => DATE_LINE.test(l));
  if (dateLine === undefined) {
    problems.push('has no date and issue line (`2026-10-22, #100`)');
  }
  for (const label of LABELS) {
    if (!body.some((l) => l.startsWith(label))) problems.push(`has no \`${label}\` line`);
  }
  return {
    problems,
    dateLine,
    issue: dateLine === undefined ? null : DATE_LINE.exec(dateLine)[1],
    words,
  };
}

/**
 * The verdict on one design file.
 * @param {object} args
 * @param {string} args.text the file's text
 * @param {string} args.path the path to name in messages
 * @returns {{lines: string[], exitCode: number}}
 */
function run({ text, path }) {
  const { header, records } = parse(text);
  const out = [];
  let failed = false;
  let before; // the nearest earlier record that has a date: {name, date}
  if (header !== HEADER && header !== OLD_HEADER) {
    failed = true;
    // The expected header holds the rule, so it is not repeated after it.
    out.push(
      `${PREFIX}${path} must open with this header, and it is missing or changed:\n\n${HEADER}\n`
    );
  }
  for (const r of records) {
    const name = `${path}:${r.line} (${r.title})`;
    const { problems, dateLine, words } = recordProblems(r);
    if (dateLine !== undefined) {
      const date = dateLine.slice(0, 10);
      // ISO dates compare as text. Equal dates keep either order.
      if (before !== undefined && date > before.date) {
        problems.push(
          `is dated ${date}, later than ${before.name} (${before.date}); records go newest first`
        );
      }
      before = { name, date };
    }
    if (problems.length > 0) {
      failed = true;
      out.push(failLine(`${name} ${problems.join('; ')}.`));
    } else if (words > NOTE_WORDS) {
      out.push(noteLine(`${name} has ${words} words; aim for under ${NOTE_WORDS}.`));
    }
  }
  if (!failed) {
    out.push(`check-design-records: ok, ${records.length} record(s) in ${path}`);
  }
  return { lines: out, exitCode: failed ? 1 : 0 };
}

/**
 * The verdict on one record file in the design folder: no header, exactly one record of the same
 * shape, and a name that starts with the issue number on the record's date line.
 * @param {object} args
 * @param {string} args.text the file's text
 * @param {string} args.path the path to name in messages
 * @param {string} args.name the file's own name, such as `243-records-are-files.md`
 * @returns {{lines: string[], exitCode: number}}
 */
function runRecord({ text, path, name }) {
  const { header, records } = parse(text);
  const problems = [];
  if (header !== '')
    problems.push('has text before its `## ` title, and a record file holds no header');
  if (records.length !== 1) {
    problems.push(`holds ${records.length} records, and a record file holds exactly one`);
  }
  const named = RECORD_NAME.exec(name);
  if (!named) problems.push(`is not named \`<issue>-<slug>.md\``);
  if (records.length > 0) {
    const r = records[0];
    const shape = recordProblems(r);
    problems.push(...shape.problems);
    if (named && shape.issue !== null && named[1] !== shape.issue) {
      problems.push(`is named for #${named[1]}, but its date line gives #${shape.issue}`);
    }
    if (problems.length === 0) {
      const out = [`check-design-records: ok, ${path}`];
      if (shape.words > NOTE_WORDS) {
        out.push(noteLine(`${path} has ${shape.words} words; aim for under ${NOTE_WORDS}.`));
      }
      return { lines: out, exitCode: 0 };
    }
  }
  return { lines: [failLine(`${path} ${problems.join('; ')}.`)], exitCode: 1 };
}

module.exports = {
  HEADER,
  OLD_HEADER,
  FOLDER,
  RULE,
  MAX_WORDS,
  NOTE_WORDS,
  parse,
  wordCount,
  run,
  runRecord,
  failLine,
};
