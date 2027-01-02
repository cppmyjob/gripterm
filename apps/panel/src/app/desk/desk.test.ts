import { TestBed } from '@angular/core/testing';
import { type Deed, USUAL_SETTINGS } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { PretendConnection, deskWith, marked, terminal } from '../testing/pretend-connection';
import { Desk } from './desk';
import { Shown } from './shown';
import { Sizes } from '../settings/sizes';

let program = new PretendConnection();
let desk: Desk;
beforeEach(() => {
  vi.useFakeTimers();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, Shown, Sizes, { provide: CONNECTION, useValue: program }] });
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

  it('is the one the person has had in front the last time, unless it is gone. Later that says nothing any more', () => {
    program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, inFront: at(4) } });
    program.say(deskWith([terminal(3), terminal(4)]));
    expect(chosen()).toBe(4);
    program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, inFront: at(3) } });
    expect(chosen()).toBe(4);
    program.say(deskWith([terminal(3)]));
    expect(chosen()).toBe(3);
  });

  it('is the first one when the one of the last time is gone', () => {
    program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, inFront: at(9) } });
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

});

describe('those who call the person', () => {
  it('are counted when they wait or have asked something, and not when they have only ended', () => {
    program.say(deskWith([terminal(1, { kind: 'waiting', about: null }), terminal(2), marked(3, 'asks'), marked(4, 'unseen'), marked(5, 'cut-off'), marked(6, 'asks', { state: { kind: 'working' } })]));
    expect(desk.waiting()).toBe(2);
  });

  it('say it with their own words, which have a letter of their own', () => {
    expect(desk.words().size).toBe(0);
    program.say({ kind: 'words', words: [{ terminal: at(3), words: 'Shall I move it?' }] });
    expect([...desk.words()]).toStrictEqual([['home/3', 'Shall I move it?']]);
    program.say({ kind: 'words', words: [] });
    expect(desk.words().size).toBe(0);
  });

  it('can be told that nobody comes, all but the one whose end nobody has seen', () => {
    const can = (...terminals: Parameters<typeof deskWith>[0]): boolean => { program.say(deskWith(terminals)); return desk.canDismiss(); };
    expect([can(marked(1, 'asks')), can(marked(1, 'cut-off')), can(marked(1, 'command-cut-off'))]).toStrictEqual([true, true, true]);
    expect([can(marked(1, 'unseen')), can(terminal(1)), can(marked(1, 'asks', { state: { kind: 'working' } })), can()]).toStrictEqual([false, false, false, false]);
  });
});

describe('the messages of the person', () => {
  const says = async (deed: Deed, refused: string | null = null): Promise<number> => { const asked = desk.ask(deed); program.answer(refused); await asked; return desk.sent; };
  const enter: Deed = { kind: 'type', terminal: at(1), text: '\r' };

  it('are counted from the moment they have come to the terminal in front', async () => {
    program.say(deskWith([terminal(1), terminal(2)]));
    expect([await says(enter), await says({ ...enter, text: 'x' }), await says({ kind: 'put', terminal: at(1), text: 'Go on', send: true }), await says({ kind: 'put', terminal: at(1), text: 'plan.md', send: false }), await says({ kind: 'send-words-now', terminal: at(1) })]).toStrictEqual([1, 1, 2, 2, 3]);
    desk.choose(at(2));
    expect(desk.sent).toBe(0);
  });

  it('are neither what the program has refused, nor an answer that was only chosen', async () => {
    program.say(deskWith([terminal(1, { kind: 'waiting', about: null })]));
    expect([await says({ kind: 'put', terminal: at(1), text: 'Go on', send: true }, 'no'), await says(enter)]).toStrictEqual([0, 0]);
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
    const begun = Date.now();
    program.say(deskWith([terminal(1)]));
    expect(desk.clock()).toStrictEqual({ now: begun, passed: 0 });
    vi.advanceTimersByTime(4000);
    expect([desk.clock(), desk.began({ forMs: 61_000 })]).toStrictEqual([{ now: begun + 4000, passed: 4000 }, begun - 61_000]);
    program.say(deskWith([]));
    expect(desk.clock()).toStrictEqual({ now: begun + 4000, passed: 0 });
  });
});
