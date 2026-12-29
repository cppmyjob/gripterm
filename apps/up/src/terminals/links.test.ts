import type { Link } from '@gripterm/protocol';
import { describe, expect, it } from 'vitest';
import { Screen } from './screen';

const ESC = '\u001B';
const begin = (address: string): string => `${ESC}]8;id=7;${address}${ESC}\\`;
const END = `${ESC}]8;;${ESC}\\`;
const link = (words: string, address: string): string => `${begin(address)}${words}${END}`;
const goTo = (row: number, column: number): string => `${ESC}[${row};${column}H`;

/** The links of a screen of twenty signs in a row, after all of that was written. */
async function linksAfter(...pieces: readonly string[]): Promise<readonly string[]> {
  const screen = new Screen({ cols: 20, rows: 4 }, null);
  for (const piece of pieces) screen.feed(piece);
  const links = await new Promise<readonly Link[]>((resolve) => { screen.picture((picture) => { resolve(picture.links); }); });
  return links.map(({ words, address }) => `${words} -> ${address}`);
}

describe('the links of a screen', () => {
  it('are remembered by their words, each once, and the last one is the last', async () => {
    expect(await linksAfter(link('the plan', 'docs/plan.md'), ' and ', link('a;b.ts', 'file:///work/a;b.ts'), '\r\n', link('the plan', 'docs/plan.md'))).toStrictEqual(['a;b.ts -> file:///work/a;b.ts', 'the plan -> docs/plan.md']);
  });

  it('the same words may lead to two places', async () => {
    expect(await linksAfter(link('a.ts', '/one/a.ts'), link('a.ts', '/two/a.ts'))).toStrictEqual(['a.ts -> /one/a.ts', 'a.ts -> /two/a.ts']);
  });

  it('one that goes over the edge is one, one that somebody has broken is several, and one that nobody ends goes to the next', async () => {
    expect(await linksAfter('12345678901234', link('over the edge', 'a'), `\r\n${begin('b')}upper\r\n   lower`, link('next', 'c'))).toStrictEqual(['over the edge -> a', 'upper -> b', 'lower -> b', 'next -> c']);
  });

  it('a row that moves up meanwhile is found again', async () => {
    expect(await linksAfter('\r\n'.repeat(20), `123456789012345${begin('a')}goes on and on and on and on`, END)).toStrictEqual(['goes on and on and on and on -> a']);
  });

  it.each([['above it', goTo(1, 1)], ['below it', goTo(4, 3)]])('nothing else on the screen is one when the console begins it with the cursor still %s, and ends it with the cursor gone', async (_where, before) => {
    const drawn = `${goTo(1, 1)}Wrote ${goTo(3, 1)}------------${goTo(4, 1)}> ${before}`;
    expect(await linksAfter(drawn, `${begin('/work/out.txt')}${goTo(1, 7)}out.txt${goTo(4, 3)}${END}`)).toStrictEqual(['out.txt -> /work/out.txt']);
  });

  it('one that is drawn over the same words leaves out the spaces, and they belong to it', async () => {
    expect(await linksAfter('my long plan\r', begin('/plan.md'), `my${ESC}[Clong${ESC}[1Cplan`, END)).toStrictEqual(['my long plan -> /plan.md']);
  });

  it('other words for the terminal do not end one', async () => {
    expect(await linksAfter(`${begin('/a.ts')}a${ESC}]0;a title${ESC}\\.ts${END}`)).toStrictEqual(['a.ts -> /a.ts']);
  });

  it('its colours are not its words', async () => {
    expect(await linksAfter(`${begin('/a.ts')}${ESC}[4ma${ESC}[1m.ts${ESC}[0m${END}`)).toStrictEqual(['a.ts -> /a.ts']);
  });

  it('in the full screen it is the same', async () => {
    expect(await linksAfter(`${ESC}[?1049h${ESC}[3;5H`, link('a.ts', '/work/a.ts'))).toStrictEqual(['a.ts -> /work/a.ts']);
  });

  it('a piece of one that is too short to mean anything is forgotten, and so is what was long ago', async () => {
    const many = Array.from({ length: 501 }, (_, number) => link(`f${number}.ts`, `/${number}`)).join('\r\n');
    const links = await linksAfter(link('ab', 'x'), many);
    expect([links.length, links[0]]).toStrictEqual([500, 'f1.ts -> /1']);
  });
});
