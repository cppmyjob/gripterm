import { TestBed } from '@angular/core/testing';
import { USUAL_SETTINGS } from '@gripterm/core';
import type { Told } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Shown } from '../desk/shown';
import { Sizes } from '../settings/sizes';
import { SHOP, at, folder, recent } from '../testing/files';
import { PretendConnection, deskWith, terminal } from '../testing/pretend-connection';
import { FolderWork } from './work';

let program = new PretendConnection();
let work: FolderWork;
beforeEach(() => {
  vi.useFakeTimers();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, FolderWork, Questions, Shown, Sizes, { provide: CONNECTION, useValue: program }] });
  work = TestBed.inject(FolderWork);
  program.say(deskWith([terminal(1), terminal(2)]));
  TestBed.tick();
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});

const look = (open: boolean): void => { program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, files: { open, width: 620 } } }); TestBed.tick(); };
const settled = async (): Promise<void> => { for (let turn = 0; turn < 20; turn += 1) await Promise.resolve(); TestBed.tick(); };
const asked = (): readonly string[] => program.questions('work').map(({ terminal: { number }, anew, touched }) => `${number}${anew ? ' anew' : ''}${touched === null ? '' : ` ${touched}`}`);
async function answer(over: Partial<Told<'work'>> = {}): Promise<void> {
  program.tell('work', { folders: [folder()], recent: [], again: null, ...over });
  await settled();
}

describe('the program is asked about files', () => {
  it('while somebody looks and not before, and when they look at another terminal', async () => {
    await vi.advanceTimersByTimeAsync(60_000);
    globalThis.dispatchEvent(new Event('focus'));
    program.say({ kind: 'stirred', terminal: { machine: 'home', number: 1 } });
    expect(asked()).toStrictEqual([]);
    look(true);
    await settled();
    expect(asked()).toStrictEqual(['1 anew']);
    await answer();
    TestBed.inject(Desk).chooseAt(1);
    TestBed.tick();
    expect([asked(), work.now()]).toStrictEqual([['1 anew', '2 anew'], null]);
    await answer({ recent: [recent('b.ts')] });
    TestBed.inject(Desk).chooseAt(0);
    TestBed.tick();
    expect(work.now()?.folders).toStrictEqual([folder()]);
  });

  it('and whoever waits to see what came of something hears it from an answer that was asked for after that', async () => {
    look(true);
    await answer();
    const heard: string[] = [];
    void work.see(SHOP).then(() => { heard.push('one'); });
    await settled();
    void work.see(SHOP).then(() => { heard.push('two'); });
    await answer();
    expect([heard, asked()]).toStrictEqual([['one'], ['1 anew', `1 ${SHOP}`, `1 ${SHOP}`]]);
    await answer();
    expect(heard).toStrictEqual(['one', 'two']);
  });

  it('when the agent does something else now, when it has named something, and when the person comes back', async () => {
    look(true);
    await answer();
    program.say(deskWith([terminal(1, { kind: 'working' }), terminal(2)]));
    TestBed.tick();
    await answer();
    for (const number of [1, 2]) program.say({ kind: 'stirred', terminal: { machine: 'home', number } });
    await answer();
    globalThis.dispatchEvent(new Event('focus'));
    await answer();
    expect(asked()).toStrictEqual(['1 anew', '1 anew', '1', '1 anew']);
  });

  it('every half a minute while it works, whatever it names meanwhile', async () => {
    program.say(deskWith([terminal(1, { kind: 'working' })]));
    look(true);
    await answer();
    await vi.advanceTimersByTimeAsync(20_000);
    program.say({ kind: 'stirred', terminal: { machine: 'home', number: 1 } });
    await answer();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(asked()).toStrictEqual(['1 anew', '1', '1 anew']);
    program.say(deskWith([terminal(1)]));
    TestBed.tick();
    await answer();
    await answer();
    const before = asked().length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(asked()).toHaveLength(before);
  });

  it('one question after the other, and everything that is wanted meanwhile goes into the next ones', async () => {
    look(true);
    await settled();
    work.touch(at('a.ts'));
    work.touch('C:\\api\\b.ts');
    globalThis.dispatchEvent(new Event('focus'));
    expect(asked()).toStrictEqual(['1 anew']);
    await answer();
    await answer();
    await answer();
    expect(asked()).toStrictEqual(['1 anew', `1 anew ${at('a.ts')}`, '1 C:\\api\\b.ts']);
  });

  it('again when there may be more a little later, and why there is nothing', async () => {
    look(true);
    await answer({ again: 700 });
    await vi.advanceTimersByTimeAsync(699);
    expect(asked()).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(asked()).toStrictEqual(['1 anew', '1']);
    program.tell('work', 'This terminal is not here any more.');
    await settled();
    expect([work.refused(), work.folders()]).toStrictEqual(['This terminal is not here any more.', [folder()]]);
    await answer();
  });
});

it('how long ago something was goes on with the clock, and a file belongs to the nearest folder', async () => {
  look(true);
  const inner = folder({ path: at('vendor/tool'), why: 'found' });
  await answer({ folders: [folder(), inner] });
  const since = work.since(120_000);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(work.ago(since)).toBe(130_000);
  expect([work.folderOf(at('vendor/tool/a.ts')), work.folderOf(at('a.ts'))?.path, work.folderOf('D:\\a.ts')]).toStrictEqual([inner, SHOP, null]);
});
