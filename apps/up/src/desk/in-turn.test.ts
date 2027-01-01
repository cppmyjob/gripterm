import { expect, it } from 'vitest';
import { InTurn } from './in-turn';

const AT = { machine: 'home', number: 1 };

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
