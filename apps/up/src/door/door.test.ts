import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Address, Desk } from '@gripterm/core';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { LocalLink } from '../link/local-link';
import { call, offered, wayIn } from '../testing/at-the-door';
import { begin, finish, home, start, withOneTerminal } from '../testing/started';
import { Door } from './door';
import { ON_WINDOWS } from '../testing/this-system';

const SOON = { timeout: 40_000 };
const ONE: Address = { machine: 'home', number: 1 };
beforeEach(begin);
afterEach(finish);

/** On another computer. */
const FAR = ON_WINDOWS ? '\\\\far\\share' : '/net/far/share';

it('a program that may not hear of the door gets no key, and the one before it has none any more', async () => {
  const learned: unknown[] = [];
  const desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [{ address: ONE, name: 'one', agent: 'first-agent', folder: '/', state: { kind: 'idle' }, since: 1, conversation: null }] };
  const door = new Door({ keeper: { desk, command: async (_by, deed) => { if (deed.kind === 'open') learned.push(deed.works); return await Promise.resolve({ refused: null, opened: deed.kind === 'open' ? { ...ONE, number: 2 } : null }); }, learn: (terminal, news) => { learned.push([terminal.number, news]); }, isInView: () => false }, withWhat: { find: async () => await Promise.resolve({ model: null, effort: 'low' }) }, url: () => link.agents, version: '1', agents: () => [], looksAt: async () => await Promise.resolve(true), journal: () => undefined });
  const link = new LocalLink({ policy: '', files: new Map() }, 'x', () => undefined, (request, response) => { door.hear(request, response); });
  await link.open();
  const way = door.wayFor(ONE, true) ?? { url: '', key: '' };
  const before = await call(way, 'answer', { word: 'x' });
  // The new one is closed already. Its opener has heard that, and it is not to be told again.
  expect([await call(way, 'open_terminal', { agent: 'a', folder: home, name: 'x' }), learned]).toStrictEqual(['Terminal t2, "x", was closed by the person. Do not open it again. Tell the person.', [{ model: null, effort: 'low' }, [1, { kind: 'heard', from: 2 }]]]);
  expect(await call(way, 'close_terminal', { terminal: 't2' })).toBe('t2 is not there any more.');
  expect([before, door.wayFor(ONE, false), await call(way, 'answer', { word: 'x' })]).toStrictEqual(['Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.', null, '401']);
  await link.close();
});

it('an agent opens a terminal with the key it was started with, and the new one answers it with its own', async () => {
  void start();
  const { page, terminal } = await withOneTerminal();
  const first = await wayIn(page);
  expect(await offered(first)).toMatchObject({ tools: [{ name: 'open_terminal', inputSchema: { properties: { agent: { enum: ['stand-in'] } } } }, { name: 'send_message' }, { name: 'read_messages' }, { name: 'close_terminal' }] });
  expect(await call(first, 'open_terminal', { agent: 'stand-in', folder: home, name: 'the test', wait_for: ['passed'] })).toMatch(/^Terminal t2, "the test", is open and free\. Do not wait for it/u);
  const second: Address = { ...terminal, number: 2 };
  expect(page.desk()?.terminals.map(({ name, openedBy }) => [name, openedBy])).toStrictEqual([['task', null], ['the test', 'task']]);
  page.write({ kind: 'watch', terminal: second });
  await expect.poll(async () => (await wayIn(page)).key, SOON).not.toBe(first.key);
  const own = await wayIn(page);
  expect([await call(first, 'answer', { word: 'passed' }), await call(own, 'answer', { word: 'passed' })]).toStrictEqual(['Nobody waits for an answer of this terminal, or it was given already.', 'Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.']);
  expect(await call(own, 'send_message', { text: 'It is slow' })).toMatch(/^t1 (?:gets|hears) it/u);
  expect(await call(first, 'read_messages', {})).toContain('"text": "It is slow"');
  // Whoever is closed or has ended has no business here any more.
  await page.ask({ kind: 'let-go', terminal: second });
  expect(await call(own, 'answer', { word: 'passed' })).toBe('401');
  await page.ask({ kind: 'bring-back', terminal: second });
  expect(await call(own, 'answer', { word: 'passed' })).toContain('it was given already');
  // It is the person who has brought it back.
  expect(await call(first, 'close_terminal', { terminal: 't2', how: 'now' })).toBe('The person has taken part there. Ask them to close it.');
  expect(await call(first, 'open_terminal', { agent: 'stand-in', folder: home, name: 'the next' })).toMatch(/^Terminal t3, /u);
  expect(await call(first, 'close_terminal', { terminal: 't3' })).toMatch(/^t3 closes by itself when its work is done\. Now /u);
  expect(await call(first, 'close_terminal', { terminal: 't3', how: 'now' })).toMatch(/^t3 is closed\. For ten seconds/u);
  expect(page.desk()?.leaving.map(({ name, by }) => [name, by])).toStrictEqual([['the next', 'task']]);
  await page.ask({ kind: 'type', terminal: second, text: 'q' });
  await expect.poll(async () => await call(own, 'answer', { word: 'passed' }), SOON).toBe('401');
  expect(await call(first, 'open_terminal', { agent: 'stand-in', folder: FAR, name: 'x' })).toContain(`Gripterm opens nothing in "${FAR}"`);
  expect(readFileSync(path.join(home, 'data/log.txt'), 'utf8')).toContain('terminal 1 opened terminal 2\n');
});
