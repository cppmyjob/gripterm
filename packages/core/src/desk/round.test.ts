import { describe, expect, it } from 'vitest';
import type { Reason } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import { type Round, goRound } from './round';

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });
const IDLE: TerminalState = { kind: 'idle' };
const reason = (kind: Reason['kind'], since: number): Reason => ({ kind, since });

type Listed = Parameters<typeof goRound>[0][number];
const free = (number: number): Listed => ({ address: at(number), state: IDLE, reason: null, call: null });
const asks = (number: number, since = 1): Listed => ({ address: at(number), state: IDLE, reason: reason('asks', since), call: String(since) });
const waits = (number: number, since = 1): Listed => ({ address: at(number), state: { kind: 'waiting', about: null }, reason: null, call: String(since) });
const unseen = (number: number, since = 1): Listed => ({ address: at(number), state: IDLE, reason: reason('unseen', since), call: String(since) });

/** Presses the key again and again, as somebody does who stays nowhere. Tells where that leads. */
function presses(count: number, terminals: readonly Listed[], start: { readonly number: number; readonly isUnderFile?: boolean; readonly isInSight?: boolean }): readonly string[] {
  let here = { terminal: at(start.number), isUnderFile: start.isUnderFile ?? false, isInSight: start.isInSight ?? !(start.isUnderFile ?? false) };
  let round: Round | null = null;
  const led: string[] = [];
  for (let press = 0; press < count; press += 1) {
    const step = goRound(terminals, here, round);
    if (step.kind === 'nobody') { led.push(step.asksHere ? 'nobody else' : 'nobody'); round = null; continue; }
    led.push(`${step.to.terminal.number}${step.to.isUnderFile ? ' under its file' : ''}`);
    here = { ...step.to, isInSight: !step.to.isUnderFile };
    ({ round } = step);
  }
  return led;
}

describe('the way round those who call', () => {
  it('leads to everybody who asks, back to where it has begun, to those with a mark, back, and begins anew', () => {
    const list = [asks(1), unseen(2), free(3), waits(4), unseen(5)];
    expect(presses(8, list, { number: 3 })).toStrictEqual(['4', '1', '3', '5', '2', '3', '4', '1']);
  });

  it('begun on the board it ends there, also when that one lies in front below it', () => {
    const board = { terminal: at(2), isUnderFile: false, isInSight: false, isOnBoard: true };
    const first = goRound([asks(1), asks(2)], board, null);
    if (first.kind === 'nobody') throw new Error('nobody asks');
    // The one that lies below the board comes first: nobody sees it there.
    expect(first.to).toStrictEqual({ terminal: at(2), isUnderFile: false });
    const second = goRound([asks(1), asks(2)], { ...first.to, isInSight: true }, first.round);
    if (second.kind === 'nobody') throw new Error('nobody asks');
    const last = goRound([asks(1), asks(2)], { ...second.to, isInSight: true }, second.round);
    expect([second.to, last]).toMatchObject([{ terminal: at(1) }, { to: { terminal: at(2), isUnderFile: false, isOnBoard: true }, round: { last: 'back' } }]);
  });

  it('without anybody who asks it leads to the marks at once, and without a mark straight back', () => {
    expect(presses(3, [unseen(1), free(2)], { number: 2 })).toStrictEqual(['1', '2', '1']);
    expect(presses(3, [asks(1), free(2)], { number: 2 })).toStrictEqual(['1', '2', '1']);
  });

  it('nobody calls', () => {
    expect(presses(2, [free(1), free(2)], { number: 1 })).toStrictEqual(['nobody', 'nobody']);
  });

  it('whoever asks before the eyes of the person is no step, and somebody else has to be there', () => {
    expect(presses(1, [asks(1), free(2)], { number: 1 })).toStrictEqual(['nobody else']);
    expect(presses(2, [asks(1), unseen(2)], { number: 1 })).toStrictEqual(['2', '1']);
    expect(presses(1, [unseen(1), free(2)], { number: 1 })).toStrictEqual(['nobody']);
  });

  it('what lies over the one in front steps aside first when it asks, and a file comes back', () => {
    expect(presses(4, [asks(1), asks(2)], { number: 1, isUnderFile: true })).toStrictEqual(['1', '2', '1 under its file', '1']);
    expect(presses(2, [free(1), waits(2)], { number: 1, isUnderFile: true })).toStrictEqual(['2', '1 under its file']);
  });

  it('a form that lay over it does not come back, so the way ends there', () => {
    expect(presses(2, [asks(1), free(2)], { number: 1, isInSight: false })).toStrictEqual(['1', 'nobody else']);
  });

  it('back is no step for whoever has come back by themselves', () => {
    const round: Round = { from: { terminal: at(2), isUnderFile: false }, met: ['home/1 1'], last: 'asks' };
    expect(goRound([asks(1), free(2)], { terminal: at(2), isUnderFile: false, isInSight: true }, round)).toMatchObject({ kind: 'led', to: { terminal: at(1) } });
  });

  it('nobody is led back to a terminal that is gone', () => {
    const round: Round = { from: { terminal: at(9), isUnderFile: false }, met: ['home/1 1'], last: 'asks' };
    expect(goRound([asks(1), unseen(2)], { terminal: at(1), isUnderFile: false, isInSight: true }, round)).toMatchObject({ kind: 'led', to: { terminal: at(2) } });
  });
});

describe('somebody calls while the person goes round', () => {
  const HERE = { terminal: at(1), isUnderFile: false, isInSight: true };
  const round: Round = { from: { terminal: at(2), isUnderFile: false }, met: ['home/1 1'], last: 'asks' };

  it('they are led there too, also when it is the same one with another question', () => {
    expect(goRound([asks(1), free(2), asks(3)], HERE, round)).toMatchObject({ kind: 'led', to: { terminal: at(3) } });
    expect(goRound([asks(1, 5), free(2)], { ...HERE, terminal: at(2) }, { ...round, last: 'back' })).toMatchObject({ kind: 'led', to: { terminal: at(1) } });
  });

  it('what they have in front of them then is seen', () => {
    const step = goRound([asks(1, 5), free(2)], HERE, round);
    expect(step).toMatchObject({ kind: 'led', to: { terminal: at(2) }, round: { last: 'back' } });
    expect(step.kind === 'led' && step.round.met).toStrictEqual(['home/1 1', 'home/1 5']);
  });
});

it('a round that was begun on the board ends there, also when the terminal below the board has closed meanwhile', () => {
  const board = { terminal: at(3), isUnderFile: false, isInSight: false, isOnBoard: true };
  const first = goRound([free(1), asks(2), free(3)], board, null);
  if (first.kind !== 'led') throw new Error('It leads nowhere.');
  const here = { ...first.to, isInSight: true };
  expect(goRound([free(1), free(2)], here, first.round)).toMatchObject({ kind: 'led', to: { terminal: at(2), isOnBoard: true }, round: { last: 'back' } });
  // Without a board there is nothing left to go back to.
  const plain = goRound([free(1), asks(2), free(3)], { terminal: at(3), isUnderFile: false, isInSight: true }, null);
  expect(plain.kind === 'led' && goRound([free(1), free(2)], here, plain.round).kind).toBe('nobody');
});
