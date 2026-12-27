import { describe, expect, it } from 'vitest';
import { type World, publish } from './publish.ts';

const FILE = { name: 'gripterm-0.2.0.tgz', version: '0.2.0', integrity: 'sha512-ours' };
const MINUTE = 60_000;
const with020 = (integrity: string): unknown => ({ versions: { '0.1.0': { dist: { integrity: 'sha512-older' } }, '0.2.0': { dist: { integrity } } } });
const BEFORE = { versions: { '0.1.0': { dist: { integrity: 'sha512-older' } } } };

/** A registry that answers this, one time after the other, and then goes on with the last. */
function npmWith(answers: readonly unknown[], publishing: { readonly ok: boolean; readonly said: string } = { ok: true, said: '+ gripterm@0.2.0' }): { readonly world: World; readonly did: string[]; readonly waited: () => number } {
  const did: string[] = [];
  let waited = 0;
  let asked = 0;
  return {
    did,
    waited: () => waited,
    world: {
      known: async () => {
        asked += 1;
        const answer = asked > answers.length ? answers.at(-1) : answers[asked - 1];
        if (answer instanceof Error) throw answer;
        return await Promise.resolve(answer as Awaited<ReturnType<World['known']>>);
      },
      give: async (file) => { did.push(`publish ${file}`); return await Promise.resolve(publishing); },
      pause: async (ms) => { waited += ms; await Promise.resolve(); },
      say: () => undefined,
    },
  };
}

describe('a version that is given to npm', () => {
  it('is waited for until npm hands out this very file', async () => {
    const { world, did, waited } = npmWith([BEFORE, BEFORE, BEFORE, with020('sha512-ours')]);
    expect(await publish(FILE, world)).toBeNull();
    expect(did).toStrictEqual(['publish gripterm-0.2.0.tgz']);
    expect(waited()).toBe(MINUTE);
  });

  it('is waited for also when npm does not answer for a moment', async () => {
    const { world, waited } = npmWith([BEFORE, new Error('npm answers 503'), with020('sha512-ours')]);
    expect(await publish(FILE, world)).toBeNull();
    expect(waited()).toBe(MINUTE / 2);
  });

  it('is not given when npm does not know the package at all: the first one is given by hand', async () => {
    const { world, did } = npmWith([null]);
    expect(await publish(FILE, world)).toBeNull();
    expect(did).toStrictEqual([]);
  });

  it('is not given again when it is there already: somebody has started this job once more', async () => {
    const { world, did } = npmWith([with020('sha512-ours')]);
    expect(await publish(FILE, world)).toBeNull();
    expect(did).toStrictEqual([]);
  });

  it('is waited for when npm still looks at the one from the time before', async () => {
    const { world, waited } = npmWith([BEFORE, BEFORE, with020('sha512-ours')], { ok: false, said: 'npm error code E409\nnpm error 409 Conflict' });
    expect(await publish(FILE, world)).toBeNull();
    expect(waited()).toBe(MINUTE / 2);
  });
});

describe('it is said what to do', () => {
  it('when the number is taken by another build', async () => {
    const { world, did } = npmWith([with020('sha512-theirs')]);
    expect(await publish(FILE, world)).toMatch(/0\.2\.0 is taken by another build/u);
    expect(did).toStrictEqual([]);
  });

  it('when npm refuses, in its own words', async () => {
    const { world, waited } = npmWith([BEFORE], { ok: false, said: 'npm error code E403 no trust' });
    expect(await publish(FILE, world)).toMatch(/^npm did not take 0\.2\.0\.[\s\S]*npm error code E403 no trust/u);
    expect(waited()).toBe(0);
  });

  it('when an hour is over', async () => {
    const { world, waited } = npmWith([BEFORE]);
    expect(await publish(FILE, world)).toMatch(/Start this job again.*next number/su);
    expect(waited()).toBe(60 * MINUTE);
  });
});
