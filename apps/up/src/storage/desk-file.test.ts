import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Desk, Terminal, TerminalState } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeskFile } from './desk-file';

let folder = '';
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-desk-')); });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const NOW = 5000;
const STOPPED: TerminalState = { kind: 'stopped', code: null, why: null };
const file = (): string => path.join(folder, 'desk.json');
const open = (): DeskFile => new DeskFile(folder, 'My computer');

function deskOf(machine: string, ...states: readonly TerminalState[]): Desk {
  return {
    machine: { id: machine, name: 'My computer' }, nextNumber: 9,
    terminals: states.map((state, index) => ({ address: { machine, number: index + 1 }, name: `task ${index + 1}`, agent: 'first-agent', folder: '/work', state, since: 1, conversation: index === 0 ? { id: 'c1' } : null })),
  };
}

describe('the first time', () => {
  it('there is an empty desk, and the machine gets a number of its own that stays', () => {
    const { desk, running } = open().read(NOW);
    expect(desk).toMatchObject({ machine: { name: 'My computer' }, nextNumber: 1, terminals: [] });
    expect(desk.machine.id).toMatch(/^[\da-f-]{36}$/u);
    expect(running).toStrictEqual([]);
    expect(open().read(NOW).desk.machine.id).toBe(desk.machine.id);
  });
});

describe('the next time', () => {
  it('everything is there, stopped, and it is known who was running', () => {
    const machine = open().read(NOW).desk.machine.id;
    const saved = deskOf(machine, { kind: 'working' }, { kind: 'stopped', code: 1, why: 'x' }, { kind: 'starting' });
    open().write(saved);
    const { desk, running } = open().read(NOW);
    // The first has worked, and nobody has cut it off in the middle of a turn. The second had ended by then.
    expect(desk).toStrictEqual({ ...saved, terminals: saved.terminals.map((terminal, place) => ({ ...terminal, state: STOPPED, since: place === 1 ? 1 : NOW })) });
    expect(running).toStrictEqual([{ machine, number: 1 }, { machine, number: 3 }]);
  });

  it('what the person has called a terminal is there too, and for which conversation. For one nobody has called anything that is written down as well', () => {
    const machine = open().read(NOW).desk.machine.id;
    const [first, second] = deskOf(machine, STOPPED, STOPPED).terminals;
    if (first === undefined || second === undefined) throw new Error('nobody is there');
    const written = { name: 'task', at: 7, conversation: 'c1', isKnown: true };
    open().write({ ...deskOf(machine), terminals: [{ ...first, written }, { ...second, written: null }] });
    expect(open().read(NOW).desk.terminals.map((terminal) => terminal.written)).toStrictEqual([written, undefined]);
    expect(JSON.parse(readFileSync(file(), 'utf8'))).toMatchObject({ terminals: [{ written }, { written: null }] });
  });

  it.each<[string, string, string | null]>([['shop', 'C:\\shop', null], ['shop 3', 'C:\\shop', null], ['main talk', 'C:\\shop', 'main talk'], ['shop 3 tests', 'C:\\shop', 'shop 3 tests']])('in a list of 0.1.3 nobody has said who has given a name. %s of a terminal in %s was written by the person: %s', (name, folder_, written) => {
    const machine = open().read(NOW).desk.machine.id;
    const [first] = deskOf(machine, STOPPED).terminals;
    if (first === undefined) throw new Error('nobody is there');
    open().write({ ...deskOf(machine), terminals: [{ ...first, name, folder: folder_ }] });
    const kept = JSON.parse(readFileSync(file(), 'utf8')) as { readonly terminals: readonly { readonly written?: unknown }[] };
    writeFileSync(file(), JSON.stringify({ ...kept, terminals: kept.terminals.map(({ written: _unknown, ...rest }) => rest) }));
    const [terminal] = open().read(NOW).desk.terminals;
    // Its conversation may be another one than that name was written for, so nobody tells it.
    expect([terminal?.name, terminal?.written]).toStrictEqual([name, written === null ? undefined : { name: written, at: NOW, conversation: null, isKnown: true }]);
  });

  it('where the agents work is there too, and a terminal without that says nothing of it', () => {
    const machine = open().read(NOW).desk.machine.id;
    const [first, second] = deskOf(machine, STOPPED, STOPPED).terminals;
    if (first === undefined || second === undefined) throw new Error('nobody is there');
    const places = { added: ['/api'], found: ['/web'], dropped: ['/old'] };
    open().write({ ...deskOf(machine), terminals: [{ ...first, places }, { ...second, places: { added: [], found: [], dropped: [] } }] });
    expect(open().read(NOW).desk.terminals.map((terminal) => terminal.places)).toStrictEqual([places, undefined]);
    expect(readFileSync(file(), 'utf8').match(/places/gu)).toHaveLength(1);
  });

  it('that a folder has come by itself and nobody has said yet that they know is there too, without the name of the file that has brought it', () => {
    const machine = open().read(NOW).desk.machine.id;
    const [first] = deskOf(machine, STOPPED).terminals;
    if (first === undefined) throw new Error('nobody is there');
    const places = { added: [], found: ['/web', '/api'], dropped: [], unseen: ['/web'] };
    open().write({ ...deskOf(machine), terminals: [{ ...first, places }] });
    expect(open().read(NOW).desk.terminals[0]?.places).toStrictEqual(places);
    // A list of 0.1.3 does not have it, and everything in that one is known. One that has something else there cannot be read.
    const written = (unseen: string): void => { writeFileSync(file(), readFileSync(file(), 'utf8').replace(/,\s*"unseen": \[[^\]]*\]/u, unseen)); };
    written(',"unseen": []');
    expect(open().read(NOW).putAside).toBeNull();
    written('');
    expect(open().read(NOW).desk.terminals[0]?.places).toStrictEqual({ added: [], found: ['/web', '/api'], dropped: [] });
    open().write({ ...deskOf(machine), terminals: [{ ...first, places }] });
    written(',"unseen": 7');
    expect(open().read(NOW).putAside).not.toBeNull();
  });

  it('the folders in which terminals were started are there too, and a list without them says nothing of it', () => {
    const machine = open().read(NOW).desk.machine.id;
    open().write(deskOf(machine));
    expect(open().read(NOW).desk).not.toHaveProperty('visited');
    const visited = [{ folder: '/work', at: 7 }, { folder: '/old', at: null }];
    open().write({ ...deskOf(machine), visited });
    expect(open().read(NOW).desk.visited).toStrictEqual(visited);
  });

  it('a change that is nothing to remember is not written, and that an agent has gone to work is something', () => {
    const keeper = open();
    const machine = keeper.read(NOW).desk.machine.id;
    const begins = (begun: boolean): Desk => { const desk = deskOf(machine, { kind: 'idle' }); return { ...desk, terminals: desk.terminals.map((terminal) => ({ ...terminal, begun })) }; };
    keeper.write(begins(false));
    writeFileSync(file(), 'touched');
    keeper.write(begins(true));
    expect(readFileSync(file(), 'utf8')).toBe('touched');
    keeper.write(deskOf(machine, { kind: 'working' }));
    expect(readFileSync(file(), 'utf8')).not.toBe('touched');
  });
});

describe('the morning after', () => {
  /** How a terminal is there the next time. */
  function morning(over: Partial<Terminal>): Terminal {
    const machine = open().read(NOW).desk.machine.id;
    const [first] = deskOf(machine, STOPPED).terminals;
    if (first === undefined) throw new Error('nobody is there');
    open().write({ ...deskOf(machine), terminals: [{ ...first, ...over }] });
    const [terminal] = open().read(NOW).desk.terminals;
    if (terminal === undefined) throw new Error('nobody is there any more');
    return terminal;
  }
  const [IDLE, WORKS, WAITS] = [{ kind: 'idle' }, { kind: 'working' }, { kind: 'waiting', about: null }] as const;

  it('why the person should come is there with its time, and that it was so before. It stays for the morning after that', () => {
    const reasonIn = (over: Partial<Terminal>): unknown => morning(over).reason;
    expect([reasonIn({ state: IDLE, reason: { kind: 'asks', since: 7 } }), reasonIn({ state: IDLE, reason: { kind: 'unseen', since: 7, isEarlier: true } }), reasonIn({ state: IDLE, reason: null })]).toStrictEqual([{ kind: 'asks', since: 7, isEarlier: true }, { kind: 'unseen', since: 7, isEarlier: true }, undefined]);
    expect([reasonIn({ state: WORKS, since: 8, isInTurn: true }), reasonIn({ state: { kind: 'background' }, since: 8 }), reasonIn({ state: WAITS, since: 8, isInTurn: true }), reasonIn({ state: WAITS, since: 8 })]).toStrictEqual([{ kind: 'cut-off', since: 8, isEarlier: true }, { kind: 'command-cut-off', since: 8, isEarlier: true }, { kind: 'asks', since: 8, isEarlier: true }, undefined]);
    expect(reasonIn({ state: STOPPED, reason: { kind: 'cut-off', since: 7 } })).toStrictEqual({ kind: 'cut-off', since: 7, isEarlier: true });
  });

  it('in which group a terminal stands, how it has come there and that it has done its work is there. Of one that stands alone nothing is written about that', () => {
    const kept = (over: Partial<Terminal>): unknown => { const { group, origin, isDone } = morning(over); return { group, origin, isDone }; };
    const byAgent = { by: 'agent', number: 3, name: 'SHOP-101' } as const;
    expect([kept({ state: IDLE, group: 3, origin: byAgent, isDone: true, wasDone: false }), kept({ state: IDLE, group: 3, origin: { by: 'person' }, isDone: false }), kept({ state: IDLE, isDone: null })]).toStrictEqual([{ group: 3, origin: byAgent, isDone: true }, { group: 3, origin: { by: 'person' }, isDone: undefined }, { group: undefined, origin: undefined, isDone: undefined }]);
    expect(readFileSync(file(), 'utf8')).not.toMatch(/group|origin|done/u);
  });

  it('which answers somebody waits for is there. What was answered and what a terminal was to begin with are not', () => {
    const byAgent = { group: 3, origin: { by: 'agent', number: 3, name: 'SHOP-101' } } as const;
    const waited = (over: Partial<Terminal>): unknown => morning({ ...byAgent, expects: ['passed'], ...over }).saidStop;
    // Who had stopped by then has done so the evening before, and that is no news in the morning.
    expect([waited({ state: WORKS }), waited({ state: IDLE, isDone: true }), waited({ state: STOPPED }), waited({ state: WORKS, saidStop: true })]).toStrictEqual([undefined, true, true, true]);
    // Whoever has asked the person had not.
    expect(waited({ state: IDLE, isDone: true, reason: { kind: 'asks', since: 7 } })).toBeUndefined();
    expect([morning({ state: WORKS, ...byAgent, expects: ['passed', 'failed'] }).expects, morning({ state: WORKS, ...byAgent, expects: null }).expects]).toStrictEqual([['passed', 'failed'], undefined]);
    const { owed, firstWords } = morning({ state: IDLE, owed: [{ from: 9, answer: 'failed' }], firstWords: 'look at the plan' });
    expect([owed, firstWords, /failed|plan/u.test(readFileSync(file(), 'utf8'))]).toStrictEqual([undefined, undefined, false]);
  });

  it('with which words it can answer is there, also when it has done so. What others have written to it is not, nor that it was to close by itself: what is left in the evening is found in the morning', () => {
    const { closes, answers, mail, held } = morning({ state: IDLE, closes: 'answered', answers: ['passed'], expects: null, mail: [{ from: 9, text: 'It is slow' }], held: [{ to: 9, text: 'Try once more', since: 1 }] });
    expect([closes, answers, mail, held, /slow|once more|closes/u.test(readFileSync(file(), 'utf8'))]).toStrictEqual([undefined, ['passed'], undefined, undefined, false]);
    // Whoever has written in the evening is not said to have stopped in the morning.
    expect([morning({ state: IDLE, isDone: true, expects: ['passed'], wrote: 'told' }).saidStop, morning({ state: IDLE }).answers]).toStrictEqual([true, undefined]);
  });

  it('that it has nothing to do any more with the one who has opened it is there', () => {
    expect([morning({ state: IDLE, isApart: true }).isApart, morning({ state: IDLE }).isApart]).toStrictEqual([true, undefined]);
  });

  it('whether the person has taken part in a terminal that an agent has opened is there, and nothing where nobody knows', () => {
    expect([true, false, undefined].map((hadPerson) => morning({ state: IDLE, ...(hadPerson === undefined ? {} : { hadPerson }) }).hadPerson)).toStrictEqual([true, false, undefined]);
  });

  it('the model that was chosen for it is there, with the conversation where the person may have changed it, and nothing where nobody has chosen one', () => {
    const works = { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: null, at: 5 };
    expect([morning({ works }).works, morning({ works: { ...works, model: null, effort: 'high', before: 'c0' } }).works, 'works' in morning({})]).toStrictEqual([works, { model: null, effort: 'high', at: 5, before: 'c0' }, false]);
  });

  it('since when an agent is at rest is known, and since when one has ended', () => {
    const times = (over: Partial<Terminal>): readonly unknown[] => { const { since, restedSince } = morning(over); return [since, restedSince]; };
    expect([times({ state: IDLE, since: 8 }), times({ state: { kind: 'background' }, since: 8 }), times({ state: { kind: 'starting' }, since: 9, restedSince: 8 }), times({ state: WORKS, since: 8 })]).toStrictEqual([[NOW, 8], [NOW, 8], [NOW, 8], [NOW, undefined]]);
    expect(times({ state: { kind: 'stopped', code: 1, why: null }, since: 8 })).toStrictEqual([8, undefined]);
  });

  it('the note of the person is there', () => {
    expect([morning({ note: 'waits for Ben' }).note, morning({ note: null }).note]).toStrictEqual(['waits for Ben', undefined]);
  });

  it('a list of 0.1.4 says nothing of all that, and everything else in it is there', () => {
    const { name, conversation, reason } = morning({ state: IDLE, since: 8, reason: { kind: 'asks', since: 7 } });
    expect(reason?.isEarlier).toBe(true);
    const kept = JSON.parse(readFileSync(file(), 'utf8')) as { readonly terminals: readonly Record<string, unknown>[] };
    writeFileSync(file(), JSON.stringify({ ...kept, terminals: kept.terminals.map(({ since: _since, reason: _reason, ...rest }) => rest) }));
    const { desk, putAside, running } = open().read(NOW);
    expect([putAside, running.length, desk.terminals]).toMatchObject([null, 1, [{ name, conversation, since: NOW }]]);
    expect(Object.keys(desk.terminals[0] ?? {})).not.toEqual(expect.arrayContaining(['reason']));
  });

  it('a reason nobody knows makes a list that cannot be read', () => {
    morning({ state: IDLE, reason: { kind: 'asks', since: 7 } });
    writeFileSync(file(), readFileSync(file(), 'utf8').replace('"asks"', '"sings"'));
    expect(open().read(NOW).putAside).not.toBeNull();
  });
});

describe('a file nobody can read', () => {
  it.each([
    ['not JSON', '{'],
    ['another version', '{"version":2,"nextNumber":1,"terminals":[]}'],
    ['a field that is wrong', '{"version":1,"nextNumber":"one","terminals":[]}'],
  ])('%s: is put aside and not lost', (_what, text) => {
    const machine = open().read(NOW).desk.machine.id;
    writeFileSync(file(), text);
    const { desk, putAside } = open().read(NOW);
    expect(desk.terminals).toStrictEqual([]);
    expect(desk.machine.id).toBe(machine);
    expect(putAside).not.toBeNull();
    // Terminals of the lost list had numbers, and somebody may still remember them.
    expect(desk.nextNumber).toBeGreaterThan(1);
    expect(readFileSync(putAside ?? '', 'utf8')).toBe(text);
    expect(readdirSync(folder).filter((name) => name === 'desk.json')).toStrictEqual([]);
  });

  it('nothing is put aside when all is well', () => {
    expect(open().read(NOW).putAside).toBeNull();
  });

  it('a list that was taken away does not give old numbers to new terminals either', () => {
    const machine = open().read(NOW).desk.machine.id;
    open().write(deskOf(machine, STOPPED));
    rmSync(file());
    expect(open().read(1_800_000_000_000).desk.nextNumber).toBe(1_800_000_000);
  });
});

it('nobody else on this computer has to read it', () => {
  open().read(NOW);
  expect(statSync(folder).isDirectory()).toBe(true);
});
