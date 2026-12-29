import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Desk, TerminalState } from '@gripterm/core';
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
    expect(desk).toStrictEqual({ ...saved, terminals: saved.terminals.map((terminal) => ({ ...terminal, state: STOPPED, since: NOW })) });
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

  it('a change that is nothing to remember is not written', () => {
    const keeper = open();
    const machine = keeper.read(NOW).desk.machine.id;
    keeper.write(deskOf(machine, { kind: 'working' }));
    writeFileSync(file(), 'touched');
    keeper.write(deskOf(machine, { kind: 'idle' }));
    expect(readFileSync(file(), 'utf8')).toBe('touched');
    keeper.write(deskOf(machine, STOPPED));
    expect(readFileSync(file(), 'utf8')).not.toBe('touched');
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
