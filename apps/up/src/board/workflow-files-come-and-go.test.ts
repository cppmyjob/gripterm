import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Lane, type NotNow, laneOf } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkflowFiles } from './workflow-files';

let data = '';
beforeEach(() => { data = mkdtempSync(path.join(tmpdir(), 'gripterm-workflows-')); });
afterEach(() => { rmSync(data, { recursive: true, force: true }); });

const place = (name: string): string => path.join(data, 'workflows', name);
let written = 0;
/** No two of them are written in the same moment, as with a person. */
function write(name: string, text: Buffer | string): void {
  mkdirSync(path.join(data, 'workflows'), { recursive: true });
  writeFileSync(place(name), text);
  written += 1;
  utimesSync(place(name), written, written);
}
const ids = (lanes: readonly Lane[]): readonly string[] => lanes.map(({ id }) => id);
const laneCalled = (id: string, stage = 'Plan'): Lane => laneOf(id, JSON.stringify({ stages: [stage] }), undefined);
const binned: string[] = [];
beforeEach(() => { binned.length = 0; });
/** Puts it aside, as the bin of the system does. */
const toTheBin = async (file: string): Promise<NotNow | null> => { renameSync(file, path.join(data, `binned-${binned.length}`)); binned.push(path.basename(file)); return await Promise.resolve(null); };
const aMoment = async (): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, 5); }); };

describe('one more workflow', () => {
  it('gets a file of its own, also when there was none before, and the next look finds nothing new there', async () => {
    const files = new WorkflowFiles(data);
    const before = await files.look();
    const after = [laneCalled('shop')];
    expect(files.keep(before, after)).toBeNull();
    expect([await files.look(), readdirSync(path.join(data, 'workflows')), JSON.parse(readFileSync(place('shop.json'), 'utf8'))]).toStrictEqual([after, ['shop.json'], { version: 1, name: 'shop', agentsMove: true, stages: [{ id: 'plan', name: 'Plan' }] }]);
    expect(await files.look()).toBe(after);
  });

  it('is not written over a file that somebody has put there a moment ago', async () => {
    const files = new WorkflowFiles(data);
    const before = await files.look();
    write('shop.json', '{"stages":["By hand"]}');
    expect([files.keep(before, [laneCalled('shop')]), readFileSync(place('shop.json'), 'utf8')]).toStrictEqual(['There is a file with this name already. The board shows it now: do it once more.', '{"stages":["By hand"]}']);
    expect(ids(await files.look())).toStrictEqual(['shop']);
  });
});

describe('a workflow that goes from the board', () => {
  const WRITTEN = '\uFEFF{ "stages": [ "Plan" ] ,\r\n"team":7}';
  async function withTwo(text = WRITTEN): Promise<{ readonly files: WorkflowFiles; readonly before: readonly Lane[]; readonly after: readonly Lane[] }> {
    const files = new WorkflowFiles(data);
    write('blog.json', '{"stages":["Draft"]}');
    write('shop.json', text);
    const before = await files.look();
    return { files, before, after: before.filter(({ id }) => id !== 'shop') };
  }

  it('goes when its file is in the bin of the system, and until the board has heard of it the lane stands as it was', async () => {
    const { files, before, after } = await withTwo();
    const { promise, resolve } = Promise.withResolvers<null>();
    const goes = files.takeAway(before, after, async (file) => { await toTheBin(file); return await promise; });
    await aMoment();
    expect([existsSync(place('shop.json')), await files.look()]).toStrictEqual([false, before]);
    resolve(null);
    expect([await goes, files.keep(before, after), await files.look(), binned]).toStrictEqual([null, null, after, ['shop.json']]);
    await aMoment();
    expect(await files.look()).toBe(after);
  });

  it('is gone as soon as the board has heard of it, and not only a moment later', async () => {
    const { files, before, after } = await withTwo();
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    await files.takeAway(before, after, toTheBin);
    files.keep(before, after);
    const now = await files.look();
    vi.useRealTimers();
    expect(now).toBe(after);
  });

  it.each<[string, string]>([['as somebody has written it', WRITTEN], ['also when nobody could read it', '{ "stages": [']])('comes back letter by letter: %s', async (_what, text) => {
    const { files, before, after } = await withTwo(text);
    await files.takeAway(before, after, toTheBin);
    expect([files.keep(before, after), files.keep(after, before), readFileSync(place('shop.json'), 'utf8')]).toStrictEqual([null, null, text]);
    expect(await files.look()).toStrictEqual(before);
  });

  it('stays when the bin does not take its file, and that is said', async () => {
    const { files, before, after } = await withTwo();
    expect(await files.takeAway(before, after, async () => await Promise.resolve({ refused: 'It is too large.' }))).toBe('It is too large.');
    await aMoment();
    expect([await files.look(), existsSync(place('shop.json'))]).toStrictEqual([before, true]);
  });

  it('stays when somebody has written into its file meanwhile, and is gone when they have thrown that away', async () => {
    const { files, before, after } = await withTwo();
    write('shop.json', '{"stages":["By hand"]}');
    expect([await files.takeAway(before, after, toTheBin), binned]).toStrictEqual(['This file was changed meanwhile. The board shows it now: do it once more.', []]);
    rmSync(place('shop.json'));
    expect([await files.takeAway(before, after, toTheBin), files.keep(before, after), binned]).toStrictEqual([null, null, []]);
    // It can be had back all the same: what stood in it is known.
    expect([files.keep(after, before), JSON.parse(readFileSync(place('shop.json'), 'utf8'))]).toMatchObject([null, { stages: [{ name: 'Plan' }], team: 7 }]);
  });

  it('one that is not taken off after all is gone all the same when its file is', async () => {
    const { files, before, after } = await withTwo();
    await files.takeAway(before, after, toTheBin);
    await aMoment();
    expect(ids(await files.look())).toStrictEqual(['blog']);
  });

  it('nobody touches a file when no workflow goes, and one whose file is gone since the last look is not changed', async () => {
    const { files, before } = await withTwo();
    expect([await files.takeAway(before, [...before, laneCalled('new')], toTheBin), await files.takeAway([...before, laneCalled('new')], before, toTheBin), binned]).toStrictEqual([null, null, []]);
    rmSync(place('shop.json'));
    expect([files.keep(before, before.map((lane) => (lane.id === 'shop' ? laneCalled('shop', 'Code') : lane))), readdirSync(path.join(data, 'workflows'))]).toStrictEqual(['This file is not there any more.', ['blog.json']]);
  });
});

describe('the text of a file', () => {
  it('is what stands there now, with the place where it lies, also when that is no workflow', async () => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{ "stages": [');
    await files.look();
    expect(await files.textOf('shop')).toStrictEqual({ path: place('shop.json'), text: '{ "stages": [' });
    write('shop.json', Buffer.from('\uFEFF{"stages":["Code"]}', 'utf16le'));
    expect(await files.textOf('shop')).toStrictEqual({ refused: 'This file is not written in UTF-8. Save it so.' });
    rmSync(place('shop.json'));
    expect([await files.textOf('shop'), await files.textOf('../desk')]).toStrictEqual([{ refused: 'This file is not there any more.' }, { refused: 'This workflow is not here any more.' }]);
  });
});
