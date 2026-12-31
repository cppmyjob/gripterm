import { tmpdir } from 'node:os';
import type { Agent, Model } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { SILENT } from '../testing/silent';
import { Models } from './models';

const BIG: Model = { id: 'big', full: 'maker-big-5', title: 'Big', efforts: [] };
const NODE = { file: process.execPath, before: ['-e', 'process.stdout.write(process.env.MINE + process.argv.at(-1))'] };

/** An agent whose program prints how it was asked. `says` makes a list of that. */
function around(says: (printed: string | null) => readonly Model[] | null, over: { readonly isThere?: boolean; readonly models?: undefined } = {}): { readonly models: Models; readonly heard: readonly (string | null)[] } {
  const heard: (string | null)[] = [];
  const agent: Agent = {
    kind: 'first', title: 'First', command: 'first', launch: async () => await Promise.resolve({ refused: 'not used here' }), ...SILENT,
    ...('models' in over ? {} : { models: { all: async ({ ask, env }) => { const printed = await ask(['list'], { MINE: `${env.HOME ?? ''} ` }); heard.push(printed); return says(printed); }, start: () => ({ args: [], env: {} }), last: async () => await Promise.resolve({ model: null, effort: null }), caller: async () => await Promise.resolve({ model: null, effort: null }) } }),
  };
  return { heard, models: new Models({ agents: [agent], folder: tmpdir(), around: { env: { HOME: '/me' }, find: async () => await Promise.resolve(over.isThere === false ? null : NODE) } }) };
}

describe('the models of an agent', () => {
  it('are asked of its own program, and are known from then on', async () => {
    const { models, heard } = around(() => [BIG]);
    expect(models.known('first')).toStrictEqual([]);
    expect([await models.ask('first'), models.known('first'), heard]).toStrictEqual([[BIG], [BIG], ['/me list']]);
  });

  it('are asked for once when two want to know them at the same time, and anew the next time', async () => {
    const { models, heard } = around(() => [BIG]);
    await Promise.all([models.ask('first'), models.models({ agent: 'first' })]);
    expect(heard).toHaveLength(1);
    await models.ask('first');
    expect(heard).toHaveLength(2);
  });

  it('stay what they were for the page when it cannot say it any more', async () => {
    let says: readonly Model[] | null = [BIG];
    const { models } = around(() => says);
    await models.ask('first');
    says = null;
    expect([await models.ask('first'), await models.models({ agent: 'first' })]).toStrictEqual([null, { models: [BIG] }]);
  });

  it('are unknown of one that is not here, that nobody knows, that lets nobody choose, or whose answer nobody can read', async () => {
    const strange = around(() => { throw new Error('no list'); });
    expect(await Promise.all([around(() => [BIG], { isThere: false }).models.ask('first'), strange.models.ask('nobody'), around(() => [BIG], { models: undefined }).models.ask('first'), strange.models.ask('first')])).toStrictEqual([null, null, null, null]);
  });
});
