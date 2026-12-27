import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { PretendConnection, deskWith, terminal } from '../testing/pretend-connection';
import { Desk } from './desk';

let program = new PretendConnection();
let desk: Desk;
beforeEach(() => {
  vi.useFakeTimers();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, { provide: CONNECTION, useValue: program }] });
  desk = TestBed.inject(Desk);
});
afterEach(() => { vi.useRealTimers(); });

const chosen = (): number | undefined => desk.chosen()?.address.number;
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });

describe('the terminal in front', () => {
  it('is nobody until the program has said a word, and then the first one', () => {
    expect([desk.letter(), desk.chosen(), desk.terminals()]).toStrictEqual([null, null, []]);
    program.say(deskWith([terminal(3), terminal(4)]));
    expect(chosen()).toBe(3);
  });

  it('stays when the list changes around it', () => {
    program.say(deskWith([terminal(1), terminal(2)]));
    desk.choose(at(2));
    program.say(deskWith([terminal(2, { kind: 'working' }), terminal(5)]));
    expect(desk.chosen()?.state.kind).toBe('working');
  });

  it('gives its place to its neighbour when it is closed', () => {
    program.say(deskWith([terminal(1), terminal(2), terminal(3)]));
    desk.choose(at(2));
    program.say(deskWith([terminal(1), terminal(3)]));
    expect(chosen()).toBe(3);
    program.say(deskWith([terminal(1)]));
    expect(chosen()).toBe(1);
    program.say(deskWith([]));
    expect(desk.chosen()).toBeNull();
  });

  it('can be named by its place, and a place without a terminal changes nothing', () => {
    program.say(deskWith([terminal(1), terminal(2)]));
    desk.chooseAt(1);
    desk.chooseAt(8);
    expect(chosen()).toBe(2);
  });

  it('is the next one who waits, round the end of the list', () => {
    program.say(deskWith([terminal(1, { kind: 'waiting', about: null }), terminal(2), terminal(3, { kind: 'waiting', about: null })]));
    desk.chooseAt(1);
    desk.chooseNextWaiting();
    const first = chosen();
    desk.chooseNextWaiting();
    expect([first, chosen(), desk.waiting()]).toStrictEqual([3, 1, 2]);
  });

  it('stays when nobody waits', () => {
    program.say(deskWith([terminal(1), terminal(2)]));
    desk.chooseAt(1);
    desk.chooseNextWaiting();
    expect([chosen(), desk.waiting()]).toStrictEqual([2, 0]);
  });
});

describe('commands', () => {
  it('each hears its own answer', async () => {
    const first = desk.ask({ kind: 'close', terminal: at(1) });
    const second = desk.ask({ kind: 'close', terminal: at(2) });
    program.answer('no');
    program.say({ kind: 'answer', id: program.sent[0]?.kind === 'command' ? program.sent[0].id : '', refused: null, opened: null });
    expect([(await first).refused, (await second).refused]).toStrictEqual([null, 'no']);
  });

  it('whoever opened a terminal hears which one it is', async () => {
    program.say(deskWith([terminal(1)]));
    const asked = desk.ask({ kind: 'open', name: 'new', agent: 'first', folder: 'C:\\' });
    program.say(deskWith([terminal(1), terminal(2, { kind: 'starting' })]));
    program.answer(null, 2);
    expect([(await asked).opened, chosen()]).toStrictEqual([at(2), 1]);
  });

  it('nobody waits for ever for a program that is gone', async () => {
    const asked = desk.ask({ kind: 'close', terminal: at(1) });
    program.open.set(false);
    TestBed.tick();
    expect((await asked).refused).toBe('Gripterm does not answer.');
    expect((await desk.ask({ kind: 'close', terminal: at(1) })).refused).toBe('Gripterm does not answer.');
  });
});

describe('time', () => {
  it('goes on between two letters, by the clock of this page', () => {
    program.say(deskWith([terminal(1, { kind: 'working' }, { forMs: 61_000 })]));
    expect(desk.lasted(terminal(1, { kind: 'working' }, { forMs: 61_000 }))).toBe(61_000);
    vi.advanceTimersByTime(4000);
    expect(desk.lasted(terminal(1, { kind: 'working' }, { forMs: 61_000 }))).toBe(65_000);
    program.say(deskWith([]));
    expect(desk.lasted(terminal(1))).toBe(0);
  });
});
