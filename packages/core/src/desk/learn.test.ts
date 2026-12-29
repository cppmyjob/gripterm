import { describe, expect, it } from 'vitest';
import type { TerminalState } from '../terminal/state';
import type { Desk } from './desk';
import { type News, learn } from './learn';

const THEN = 100;
const NOW = 5000;
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });

const deskWith = (state: TerminalState): Desk => ({
  machine: { id: 'home', name: 'Home' }, nextNumber: 3,
  terminals: [1, 2].map((number) => ({ address: at(number), name: `task ${number}`, agent: 'first-agent', folder: '/work', state, since: THEN, conversation: { id: 'old' } })),
});
const after = (state: TerminalState, news: News): Desk['terminals'][number] | undefined => learn(deskWith(state), at(1), news, NOW).terminals[0];

describe('news about a terminal', () => {
  it('a new state starts a new clock and touches nobody else', () => {
    const desk = learn(deskWith({ kind: 'idle' }), at(1), { kind: 'state', state: { kind: 'working' } }, NOW);
    expect(desk.terminals.map(({ state, since }) => [state.kind, since])).toStrictEqual([['working', NOW], ['idle', THEN]]);
  });

  it('the same state again leaves the desk as it was', () => {
    const before = deskWith({ kind: 'working' });
    expect(learn(before, at(1), { kind: 'state', state: { kind: 'working' } }, NOW)).toBe(before);
  });

  it('waiting for something else is still the same waiting', () => {
    const terminal = after({ kind: 'waiting', about: 'permission' }, { kind: 'state', state: { kind: 'waiting', about: 'an answer' } });
    expect(terminal).toMatchObject({ state: { kind: 'waiting', about: 'an answer' }, since: THEN });
  });

  it('another conversation is remembered', () => {
    expect(after({ kind: 'idle' }, { kind: 'conversation', id: 'new' })?.conversation).toStrictEqual({ id: 'new' });
  });

  it('folders the agent has named files in are remembered, also when it has ended meanwhile, and forgotten when they are gone', () => {
    const ended = learn(deskWith({ kind: 'stopped', code: 0, why: null }), at(1), { kind: 'works-in', folders: ['/api', '/web'] }, NOW);
    expect(ended.terminals.map(({ places }) => places)).toStrictEqual([{ added: [], found: ['/api', '/web'], dropped: [], unseen: ['/api', '/web'] }, undefined]);
    expect(learn(ended, at(1), { kind: 'works-in', folders: ['/web'] }, NOW)).toBe(ended);
    expect(learn(ended, at(1), { kind: 'folder-gone', folder: '/api' }, NOW).terminals[0]?.places?.found).toStrictEqual(['/web']);
  });

  it('the same conversation leaves the desk as it was', () => {
    const before = deskWith({ kind: 'idle' });
    expect(learn(before, at(1), { kind: 'conversation', id: 'old' }, NOW)).toBe(before);
  });

  it('another folder is remembered: the next start is there', () => {
    expect(after({ kind: 'idle' }, { kind: 'folder', folder: '/other' })?.folder).toBe('/other');
  });

  it('the same folder leaves the desk as it was', () => {
    const before = deskWith({ kind: 'idle' });
    expect(learn(before, at(1), { kind: 'folder', folder: '/work' }, NOW)).toBe(before);
  });

  it('the name the person has given the conversation is that of the terminal, with a number when somebody has it', () => {
    const before = deskWith({ kind: 'working' });
    const named = (name: string): readonly string[] => learn(before, at(1), { kind: 'name', name }, NOW).terminals.map((terminal) => terminal.name);
    expect([named('delivery'), named('Task 2')]).toStrictEqual([['delivery', 'task 2'], ['Task 2 2', 'task 2']]);
    expect(learn(before, at(1), { kind: 'name', name: 'task 1' }, NOW)).toBe(before);
  });

  it('that somebody has begun to write to the agent is known until it is sent, and gone with the program. The same again leaves the desk as it was', () => {
    const line = (desk: Desk, isBegun: boolean): Desk => learn(desk, at(1), { kind: 'line', isBegun }, NOW);
    const [before, begun] = [deskWith({ kind: 'idle' }), line(deskWith({ kind: 'idle' }), true)];
    expect(begun.terminals.map((terminal) => terminal.begun)).toStrictEqual([true, undefined]);
    expect([line(before, false), line(begun, true)]).toStrictEqual([before, begun]);
    expect([line(before, false) === before, line(begun, true) === begun]).toStrictEqual([true, true]);
    expect([line(begun, false), learn(begun, at(1), { kind: 'ended', code: 0, why: null }, NOW)].map(({ terminals: [terminal] }) => terminal?.begun)).toStrictEqual([false, false]);
  });

  it('the end of the program is told with its code', () => {
    expect(after({ kind: 'working' }, { kind: 'ended', code: 1, why: null })).toMatchObject({ state: { kind: 'stopped', code: 1, why: null }, since: NOW, conversation: { id: 'old' } });
  });

  it.each<News>([
    { kind: 'state', state: { kind: 'working' } },
    { kind: 'conversation', id: 'late' },
    { kind: 'ended', code: 5, why: null },
  ])('$kind that comes after the end changes nothing', (news) => {
    const before = deskWith({ kind: 'stopped', code: 0, why: null });
    expect(learn(before, at(1), news, NOW)).toBe(before);
  });

  it('about one that is leaving is there when it comes back', () => {
    const { terminals: [first, second], ...around } = deskWith({ kind: 'working' });
    if (first === undefined || second === undefined) throw new Error('nobody is there');
    const before: Desk = { ...around, terminals: [second], leaving: [{ terminal: first, below: [at(2)], since: THEN }] };
    const later = learn(before, at(1), { kind: 'state', state: { kind: 'idle' } }, NOW);
    expect([later.terminals, later.leaving]).toStrictEqual([[second], [{ terminal: { ...first, state: { kind: 'idle' }, since: NOW }, below: [at(2)], since: THEN }]]);
    expect(learn(later, at(1), { kind: 'state', state: { kind: 'idle' } }, NOW)).toBe(later);
  });

  it('about a terminal that is gone changes nothing', () => {
    const before = deskWith({ kind: 'idle' });
    expect(learn(before, at(9), { kind: 'state', state: { kind: 'working' } }, NOW)).toBe(before);
  });
});
