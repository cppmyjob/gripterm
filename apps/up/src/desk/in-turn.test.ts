import type { Deed } from '@gripterm/core';
import { expect, it } from 'vitest';
import { InTurn } from './in-turn';

const AT = { machine: 'home', number: 1 };

it('what the person says to an agent that asks to go on is a step too, and so is to have a card back that its agent has moved', async () => {
  const did: string[] = [];
  const inTurn = new InTurn();
  const bin = Promise.withResolvers<string>();
  const first = inTurn.after({ kind: 'take-workflow-off', workflow: 'shop' }, async () => await bin.promise);
  const all = [inTurn.after({ kind: 'let-on', terminal: AT, stage: 'pr', allowed: true }, async () => { did.push('let on'); await Promise.resolve(); }), inTurn.after({ kind: 'put-back', terminal: AT }, async () => { did.push('put back'); await Promise.resolve(); })];
  await Promise.resolve();
  expect(did).toStrictEqual([]);
  bin.resolve('gone');
  await Promise.all([first, ...all]);
  expect(did).toStrictEqual(['let on', 'put back']);
});

it.each<Deed>([{ kind: 'put-down', name: 'x', agent: 'first', folder: '/' }, { kind: 'by-command', terminal: AT, command: '/plan', isFirst: false }])('nothing that makes a step comes between another one and the bin: $kind', async (deed) => {
  const did: string[] = [];
  const inTurn = new InTurn();
  const bin = Promise.withResolvers<string>();
  const first = inTurn.after({ kind: 'undo' }, async () => await bin.promise);
  const next = inTurn.after(deed, async () => { did.push(deed.kind); await Promise.resolve(); });
  await new Promise((resolve) => { setTimeout(resolve, 0); });
  expect(did).toStrictEqual([]);
  bin.resolve('gone');
  await Promise.all([first, next]);
  expect(did).toStrictEqual([deed.kind]);
});

it('a step waits until the one before it is done, whatever comes of that. What is no step waits for nobody', async () => {
  const did: string[] = [];
  const inTurn = new InTurn();
  const bin = Promise.withResolvers<string>();
  const first = inTurn.after({ kind: 'undo' }, async () => { did.push('undo'); return await bin.promise; });
  const second = inTurn.after({ kind: 'place', terminal: AT, at: null }, async () => { did.push('place'); return await Promise.resolve('placed'); });
  const typed = inTurn.after({ kind: 'type', terminal: AT, text: 'x' }, async () => { did.push('type'); return await Promise.resolve('typed'); });
  expect([await typed, did]).toStrictEqual(['typed', ['type', 'undo']]);
  bin.reject(new Error('The bin is full.'));
  await expect(first).rejects.toThrow('The bin is full.');
  expect([await second, did]).toStrictEqual(['placed', ['type', 'undo', 'place']]);
});
