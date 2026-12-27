import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, remember } from '../memory.ts';
import { MOST_WORKAROUNDS } from '../map.ts';
import { type Change, git, newLines, stagedChange } from './change.ts';
import { deadCode, lint, tests, timed, types } from '../tools.ts';
import { redProof } from './red-proof.ts';
import { aboutFiles, aboutMessage } from './words.ts';

interface Coverage { readonly statementMap: Readonly<Record<string, { readonly start: { readonly line: number } }>>; readonly s: Readonly<Record<string, number>> }

/** Each runner writes a report of its own. */
function coverageReports(): Readonly<Record<string, Coverage>> {
  const reports = ['.harness/coverage', '.harness/coverage-page'].map((folder) => path.join(ROOT, folder, 'coverage-final.json')).filter((report) => existsSync(report));
  return Object.assign({}, ...reports.map((report) => JSON.parse(readFileSync(report, 'utf8')) as Record<string, Coverage>)) as Record<string, Coverage>;
}

/** The tests are green, and every line this commit adds is run by one of them. */
async function covered(change: Change): Promise<readonly string[]> {
  const red = await tests();
  if (red.length > 0) return red;
  const report = coverageReports();
  return change.product.filter((file) => file.endsWith('.ts') && existsSync(path.join(ROOT, file))).flatMap((file) => {
    const seen = Object.entries(report).find(([name]) => path.relative(ROOT, name).split(path.sep).join('/') === file)?.[1];
    if (seen === undefined) return [];
    const mine = newLines(file);
    const missed = Object.entries(seen.statementMap).filter(([id, at]) => seen.s[id] === 0 && mine.has(at.start.line)).map(([, at]) => at.start.line);
    return missed.length === 0 ? [] : [`${file}: no test runs line ${[...new Set(missed)].join(', ')}`];
  });
}

function workarounds(): readonly string[] {
  const found = git('ls-files', '-z', '--', 'apps', 'packages', 'agents').split('\0').filter((name) => name.endsWith('.ts') && existsSync(path.join(ROOT, name)))
    .flatMap((name) => [...readFileSync(path.join(ROOT, name), 'utf8').matchAll(/WORKAROUND\(until/gu)].map(() => name));
  return found.length > MOST_WORKAROUNDS ? [`${found.length} workarounds, and at most ${MOST_WORKAROUNDS} may live at once: ${found.join(', ')}`] : [];
}

const file = process.argv[2];
if (file === undefined) throw new Error('git passes the file with the message');
const message = readFileSync(file, 'utf8').split('\n').filter((line) => !line.startsWith('#')).join('\n');
const change = stagedChange();
const complaints = [...aboutFiles(change), ...aboutMessage(message, change), ...workarounds()];
if (complaints.length === 0) {
  const all = await Promise.all([
    timed('types', types),
    timed('lint', lint),
    timed('nothing unused', deadCode),
    timed('tests, and every new line is run by one', async () => await covered(change)),
    timed('new tests fail on the old code', async () => await redProof(change)),
  ]);
  complaints.push(...all.flat());
}
if (complaints.length > 0) {
  process.stderr.write(`\nThe commit is refused:\n${complaints.map((line) => `- ${line}`).join('\n')}\n`);
  process.exit(1);
}
remember({ refactoring: null });
