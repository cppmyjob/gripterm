import { TestBed } from '@angular/core/testing';
import type { Draft } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, folder, textFile } from '../testing/files';
import { SAME, beginSheets, desk, endSheets, isFile, look, opened, program, settled, sheets, wasBefore } from '../testing/sheets';

const PLAN = at('plan.md');
const NOTES = at('notes.md');
const CODE = at('src/a.ts');
const UTF_8 = { name: 'utf-8', marked: false } as const;
const kept = (): Draft | null | undefined => program.questions('draft').at(-1)?.draft;

beforeEach(() => { vi.useFakeTimers(); beginSheets(); });
afterEach(() => { endSheets(); vi.useRealTimers(); });

describe('a file that is opened', () => {
  it('belongs to the terminal in front, and is there again when the person comes back to it', async () => {
    await opened(PLAN, '# Plan\n');
    desk.chooseAt(1);
    expect(sheets.front()).toBeNull();
    await opened(CODE, 'a\n');
    desk.chooseAt(0);
    expect([sheets.front()?.path, sheets.sheet()?.file?.text, sheets.mode()]).toStrictEqual([PLAN, '# Plan\n', 'edit']);
  });

  it('opens the panel when that is closed, and git looks at its project at once', async () => {
    look(false);
    sheets.open(PLAN);
    expect(program.sent).toContainEqual({ kind: 'arrange', files: { open: true, width: 620 } });
    look(true);
    await settled();
    program.tell('work', { folders: [], recent: [], again: null });
    await settled();
    expect(program.questions('work').some(({ touched }) => touched === PLAN)).toBe(true);
  });

  it('shows first what a person wants of it: its changes, or the line somebody has named', async () => {
    await opened(CODE, 'new\n', 'old\n');
    expect([sheets.modes(), sheets.mode()]).toStrictEqual([['changes', 'edit'], 'changes']);
    sheets.open(CODE, 7);
    expect([sheets.mode(), sheets.goal()?.line]).toStrictEqual(['edit', 7]);
    // The same line is another wish, and nothing else is.
    const before = sheets.goal();
    sheets.widen(true);
    expect(sheets.goal()).toBe(before);
    sheets.open(CODE, 7);
    expect(sheets.goal()).not.toBe(before);
    // Once there, the person is where they wanted to be. It is shown as before, and nobody is taken there again.
    sheets.arrive();
    expect([sheets.mode(), sheets.goal()]).toStrictEqual(['edit', null]);
    sheets.show('changes');
    expect([sheets.mode(), sheets.goal()]).toStrictEqual(['changes', null]);
    sheets.stay(CODE, 40);
    expect([sheets.topOf(CODE), sheets.topOf(PLAN)]).toStrictEqual([40, 1]);
  });

  it('is shown as it is meant to be read when the person has wanted that of the last Markdown file, and as its text again after the next press', async () => {
    const wishes = (): unknown => program.sent.filter(({ kind }) => kind === 'markdown').map((letter) => (letter as { readonly opens: string }).opens);
    await opened(PLAN, 'new\n', 'old\n');
    expect([sheets.modes(), sheets.mode()]).toStrictEqual([['read', 'changes', 'edit'], 'changes']);
    desk.chooseAt(1);
    await opened(PLAN, 'new\n', 'old\n');
    sheets.show('read');
    look(true, 'read');
    // It is about the next one. What stands beside another terminal stays as the person has left it.
    desk.chooseAt(0);
    expect([sheets.mode(), wishes()]).toStrictEqual(['changes', ['read']]);
    await opened(NOTES, 'new\n', 'old\n');
    expect(sheets.mode()).toBe('read');
    sheets.open(NOTES, 7);
    expect([sheets.mode(), sheets.goal()?.line]).toStrictEqual(['read', 7]);
    await opened(CODE, 'new\n', 'old\n');
    expect(sheets.mode()).toBe('changes');
    // Of code nobody can say how it is to be read.
    sheets.show('edit');
    expect(wishes()).toStrictEqual(['read']);
    for (const mode of ['changes', 'edit'] as const) {
      await opened(PLAN, 'new\n', 'old\n');
      sheets.show(mode);
    }
    expect([wishes(), sheets.mode()]).toStrictEqual([['read', 'text', 'text'], 'edit']);
    look(true);
    // It is so already, and nothing has to be written down.
    sheets.show('edit');
    sheets.open(NOTES);
    expect([wishes(), sheets.mode()]).toStrictEqual([['read', 'text', 'text'], 'changes']);
  });

  it('is the same one however its name is written', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'mine\n');
    sheets.open(CODE.toUpperCase());
    expect([sheets.sheet()?.draft?.text, sheets.unsaved()]).toStrictEqual(['mine\n', [CODE]]);
  });

  it('is looked at again and again while somebody sees it, and only then', async () => {
    await opened(PLAN, 'one\n');
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file').at(-1)).toStrictEqual({ kind: 'file', path: PLAN, known: 'stamp of one\n', letters: null });
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file')).toHaveLength(2);
    await isFile(textFile(PLAN, 'two\n'));
    expect(sheets.sheet()?.file?.text).toBe('two\n');
    sheets.shut();
    await vi.advanceTimersByTimeAsync(10_000);
    expect([program.questions('file').length, sheets.sheet()]).toStrictEqual([2, null]);
  });

  it('stays while another terminal has it in front, and nobody hears what comes when it is gone', async () => {
    await opened(PLAN, 'one\n');
    desk.chooseAt(1);
    sheets.open(PLAN);
    sheets.shut();
    desk.chooseAt(0);
    expect(sheets.sheet()?.file?.text).toBe('one\n');
    await vi.advanceTimersByTimeAsync(2000);
    sheets.shut();
    await isFile(textFile(PLAN, 'two\n'));
    expect(sheets.sheet()).toBeNull();
  });

  it('that cannot be seen says why, until it can be', async () => {
    await opened(PLAN, 'one\n');
    for (const [answer, trouble] of [['Another program holds this file.', 'Another program holds this file.'], [SAME, null], [{ ...SAME, isThere: false }, 'This file is not there any more.']] as const) {
      await vi.advanceTimersByTimeAsync(2000);
      program.tell('file', answer);
      await settled();
      expect([sheets.sheet()?.trouble, sheets.sheet()?.file?.text]).toStrictEqual([trouble, 'one\n']);
    }
  });

  it('may be a picture', async () => {
    sheets.open(at('logo.png'));
    program.tell('file', { ...SAME, picture: { type: 'image/png', data: 'AAAA', stamp: '7' } });
    await settled();
    expect(sheets.sheet()).toMatchObject({ file: null, picture: { type: 'image/png' } });
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file').at(-1)?.known).toBe('7');
  });

  it('is compared anew after another commit, and not each time git was asked', async () => {
    program.tell('work', { folders: [folder()], recent: [], again: null });
    await settled();
    await opened(CODE, 'new\n', 'old\n');
    const heard = async (head: string): Promise<number> => {
      program.tell('work', { folders: [folder({ head })], recent: [], again: null });
      await settled();
      return program.questions('before').length;
    };
    expect(await heard('1a2b')).toBe(1);
    globalThis.dispatchEvent(new Event('focus'));
    expect(await heard('3c4d')).toBe(2);
    await wasBefore('new\n');
    expect(sheets.modes()).toStrictEqual(['edit']);
  });

  it('is read in other letters when the person says so, also while the first question is on its way', async () => {
    sheets.open(CODE);
    TestBed.tick();
    sheets.readIn(CODE, 'koi8-r');
    await isFile(textFile(CODE, 'wrong'));
    expect(sheets.sheet()?.file).toBeNull();
    expect(program.questions('file').at(-1)).toStrictEqual({ kind: 'file', path: CODE, known: null, letters: 'koi8-r' });
    await isFile(textFile(CODE, 'right'));
    await wasBefore('right');
    expect([program.questions('before').at(-1)?.letters, sheets.sheet()?.file?.text, sheets.sheet()?.before]).toStrictEqual(['koi8-r', 'right', 'right']);
  });
});

describe('what the person has written', () => {
  it('stays when the file is closed or another terminal comes to the front, and is counted', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'b\n');
    expect(sheets.unsaved()).toStrictEqual([CODE]);
    sheets.shut();
    desk.chooseAt(1);
    sheets.open(CODE);
    expect(sheets.sheet()?.draft?.text).toBe('b\n');
    sheets.write(CODE, 'a\n');
    expect(sheets.unsaved()).toStrictEqual([]);
  });

  it('is kept by the program: a moment later, at once when the page goes, and not any more when it is taken back', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'b\n');
    await vi.advanceTimersByTimeAsync(400);
    sheets.write(CODE, 'bc\n');
    await vi.advanceTimersByTimeAsync(499);
    expect(program.questions('draft')).toStrictEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(kept()).toStrictEqual({ path: CODE, text: 'bc\n', stamp: 'stamp of a\n', letters: UTF_8 });
    sheets.write(CODE, 'bcd\n');
    globalThis.dispatchEvent(new Event('pagehide'));
    expect(kept()?.text).toBe('bcd\n');
    sheets.undo(CODE);
    expect([kept(), sheets.sheet()?.draft]).toStrictEqual([null, null]);
  });

  it('is found again by a page that was loaded anew, and compared with what is on the disk now', async () => {
    program.tell('drafts', { drafts: [{ path: CODE, text: 'mine\n', stamp: 'stamp of a\n', letters: UTF_8 }, { path: PLAN, text: 'mine\n', stamp: 'stamp of old\n', letters: UTF_8 }] });
    await settled();
    expect(sheets.unsaved()).toStrictEqual([CODE, PLAN]);
    await opened(CODE, 'a\n');
    expect(sheets.sheet()).toMatchObject({ draft: { text: 'mine\n' }, theirs: null });
    await opened(PLAN, 'new\n');
    expect([sheets.sheet()?.theirs?.file?.text, sheets.modes()]).toStrictEqual(['new\n', ['changes']]);
  });

  it('is found again in the letters it was written in, and the file is read in them too, unless it says others itself: the page would only guess', async () => {
    program.tell('drafts', { drafts: [{ path: CODE, text: 'mine\n', stamp: 'stamp of a\n', letters: { name: 'windows-1251', marked: false } }] });
    await settled();
    sheets.open(CODE);
    await settled();
    expect([program.questions('file').at(-1), program.questions('before').at(-1)?.letters]).toMatchObject([{ letters: 'windows-1251', ofEarlier: true }, 'windows-1251']);
  });

  it('what the person says of the letters holds for the text they see. Another one that is there later may say it itself', async () => {
    await opened(CODE, 'a\n');
    program.forget();
    sheets.readIn(CODE, 'windows-1251');
    await isFile(textFile(CODE, 'b\n', { letters: { name: 'windows-1251', marked: false } }));
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file').map(({ letters, ofEarlier = false }) => [letters, ofEarlier])).toStrictEqual([['windows-1251', false], ['windows-1251', true]]);
  });

  it('is saved over the text it was made from, and what was written meanwhile is not lost', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'b\n');
    void sheets.save(CODE);
    void sheets.save(CODE);
    await settled();
    expect(program.questions('save')).toStrictEqual([{ kind: 'save', path: CODE, text: 'b\n', stamp: 'stamp of a\n', letters: UTF_8 }]);
    sheets.write(CODE, 'bc\n');
    program.tell('save', { stamp: 'after b', now: null });
    await settled();
    expect(sheets.sheet()).toMatchObject({ file: { text: 'b\n', stamp: 'after b' }, draft: { text: 'bc\n', stamp: 'after b' } });
    program.tell('save', { stamp: 'after bc', now: null });
    await settled();
    expect([program.questions('save').at(-1)?.stamp, sheets.unsaved(), sheets.sheet()?.note, kept()]).toStrictEqual(['after b', [], 'Saved.', null]);
  });

  it('when it cannot be saved it is still there, and why', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'b\n');
    void sheets.save(CODE);
    await settled();
    program.tell('save', 'Another program holds this file.');
    await settled();
    expect(sheets.sheet()).toMatchObject({ draft: { text: 'b\n' }, note: 'Another program holds this file.' });
  });

  it('what nobody has changed is not saved', async () => {
    await opened(CODE, 'a\n');
    await sheets.save(CODE);
    expect(program.questions('save')).toStrictEqual([]);
  });
});
