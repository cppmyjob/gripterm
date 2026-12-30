import type { Agent } from '@gripterm/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { call, wayIn } from '../testing/at-the-door';
import { STAND_IN, begin, finish, home, start, withOneTerminal } from '../testing/started';

const SOON = { timeout: 40_000 };
beforeEach(begin);
afterEach(finish);

/** It says by its title whether it is free, shows what is typed behind a sign, and works for a moment at whatever it is sent. It knows no words at its start and nothing of a door. */
const SCRIPT = `let line = ''; const say = (state) => process.stdout.write('\\x1b]0;' + state + '\\x07'); const show = () => process.stdout.write('\\r\\x1b[2K> ' + line);
process.stdin.setRawMode(true); say('idle'); show();
process.stdin.on('data', (keys) => { for (const key of String(keys)) { if (key !== '\\r') { line += key; continue; } say('working'); process.stdout.write('\\r\\x1b[2Kheard ' + line + '\\r\\n'); line = ''; setTimeout(() => { process.stdout.write('\\r\\x1b[2Kdone\\r\\n'); say('idle'); show(); }, 500); } show(); });`;
const lineIn = (rows: readonly string[]): string | null => rows.findLast((row) => row.startsWith('>'))?.slice(1).trim() ?? null;
const INVENTED: Agent = {
  kind: 'invented', title: 'Invented', command: 'node', sends: ['\r'],
  launch: async () => await Promise.resolve({
    args: ['-e', SCRIPT], env: {}, conversation: null,
    follow: ({ onTitle }, tell) => { onTitle((title) => { if (title === 'idle' || title === 'working') tell({ kind: 'state', state: { kind: title } }); }); return () => undefined; },
  }),
  line: ({ rows }) => lineIn(rows),
  said: ({ rows }) => (rows.some((row) => row.startsWith('done')) ? { kind: 'answer', paragraphs: ['done'], isWhole: true } : null),
};

it('an agent that can say no more than what it does is opened by another one, gets its first words, and its end is told', async () => {
  void start({ agents: [{ ...STAND_IN, said: () => ({ kind: 'nothing' }) }, INVENTED] });
  const { page, terminal } = await withOneTerminal();
  const first = await wayIn(page);
  expect(await call(first, 'open_terminal', { agent: 'invented', folder: home, name: 'the test', first_words: 'look at the plan', wait_for: ['passed'] })).toMatch(/^Terminal t2, "the test", is open and working\./u);
  page.write({ kind: 'watch', terminal: { ...terminal, number: 2 } });
  await expect.poll(() => page.screen(), SOON).toContain('heard look at the plan');
  // It has done its work and cannot answer, so that is what the first one has to hear.
  await expect.poll(() => page.desk()?.terminals[0]?.owed, SOON).toStrictEqual([{ from: 2, answer: null }]);
  const refused = await call(first, 'open_terminal', { agent: 'invented', folder: home, name: 'x', first_words: 'one\ntwo' });
  expect(refused).toBe('Invented takes one line of at most 500 signs to begin with. Write the task into a file and name that file here.');
  expect(await call(first, 'open_terminal', { agent: 'invented', folder: home, name: 'x', first_words: '/look' })).toBe('For this agent the first words have to begin with a letter or a digit.');
});
