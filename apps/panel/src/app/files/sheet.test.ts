import type { TextFile } from '@gripterm/protocol';
import { describe, expect, it } from 'vitest';
import { textFile } from '../testing/files';
import { type Sheet, comparedWith, firstOf, insisted, lost, met, modesOf, newSheet, saved, textOf, undone, written } from './sheet';

const FILE = 'C:\\a.ts';
const [ONE, TWO] = [textFile(FILE, 'one'), textFile(FILE, 'two')];
const sheet = (over: Partial<Sheet> = {}): Sheet => ({ ...newSheet(FILE), file: ONE, before: 'one', ...over });
const mine = (text: string, stamp: string | null = ONE.stamp): Sheet['draft'] => ({ text, stamp, letters: ONE.letters });

describe('what the person writes', () => {
  it('is a draft of the text they have seen, and none when it is that text again', () => {
    const draft = written(sheet({ note: 'Saved.' }), 'mine');
    expect([draft.draft, draft.note, textOf(draft)]).toStrictEqual([mine('mine'), null, 'mine']);
    expect(written(draft, 'one').draft).toBeNull();
    expect(written(newSheet(FILE), 'mine').draft).toStrictEqual({ text: 'mine', stamp: null, letters: { name: 'utf-8', marked: false } });
  });

  it('taken back, the text on the disk is there', () => {
    expect(undone(sheet({ draft: mine('mine') }))).toMatchObject({ file: ONE, draft: null });
  });

  it('saved, it is the text on the disk, and what was written meanwhile is a draft of that', () => {
    const draft = mine('mine');
    const [done, more] = [saved(sheet({ draft }), { text: 'mine', letters: ONE.letters }, 'new'), saved(sheet({ draft: mine('mine and more') }), { text: 'mine', letters: ONE.letters }, 'new')];
    expect([done.file?.text, done.file?.stamp, done.draft, done.note]).toStrictEqual(['mine', 'new', null, 'Saved.']);
    expect(more.draft).toStrictEqual(mine('mine and more', 'new'));
    // One that was not there is there now, and nobody had to guess its letters.
    expect(saved({ ...newSheet(FILE), draft: mine('mine', null) }, { text: 'mine', letters: ONE.letters }, 'new').file).toStrictEqual({ ...ONE, text: 'mine', stamp: 'new' });
  });
});

describe('somebody else writes into the file', () => {
  it('without a draft that is simply the text now', () => {
    expect(met(sheet({ trouble: 'It was away.' }), TWO)).toMatchObject({ file: TWO, theirs: null, trouble: null });
  });

  it('with one both are there until the person has chosen, and theirs is what the text is compared with', () => {
    const both = met(sheet({ draft: mine('mine') }), TWO);
    expect([both.file, both.theirs, textOf(both), comparedWith(both), modesOf(both)]).toStrictEqual([ONE, { file: TWO }, 'mine', 'two', ['changes']]);
    expect(undone(both)).toMatchObject({ file: TWO, draft: null, theirs: null });
    expect(insisted(both)).toMatchObject({ file: TWO, draft: mine('mine', TWO.stamp), theirs: null });
    expect(written(both, 'mine too')).toMatchObject({ draft: mine('mine too'), theirs: { file: TWO } });
    // The person has put back every place in which they differ.
    expect(written(both, 'two')).toMatchObject({ file: TWO, draft: null, theirs: null });
  });

  it('the same as the person, or back what the person began with: then there is nothing to choose', () => {
    expect(met(sheet({ draft: mine('two') }), TWO)).toMatchObject({ file: TWO, draft: null, theirs: null });
    expect(met(sheet({ draft: mine('mine'), theirs: { file: TWO } }), ONE)).toMatchObject({ file: ONE, draft: mine('mine'), theirs: null });
  });
});

describe('the file is gone', () => {
  it('what the person was reading stays in sight', () => {
    expect(lost(sheet())).toMatchObject({ file: ONE, trouble: 'This file is not there any more.' });
  });

  it('what they have written waits for them, and can be put there again', () => {
    const both = lost(sheet({ draft: mine('mine') }));
    expect([both.theirs, textOf(both), comparedWith(both)]).toStrictEqual([{ file: null }, 'mine', null]);
    expect(insisted(both)).toMatchObject({ file: null, draft: mine('mine', null), theirs: null });
    expect(undone(both)).toMatchObject({ file: null, draft: null, trouble: 'This file is not there any more.' });
    // A new one that is not on the disk yet is not lost.
    expect(lost(sheet({ file: null, draft: mine('mine', null) })).theirs).toBeNull();
  });

  it('what they insist on is written in the letters of the file as it is now, unless those cannot be read', () => {
    const letters = { name: 'utf-16le', marked: true } as const;
    const after = (over: Partial<TextFile>): Sheet => insisted(met(sheet({ draft: mine('mine') }), { ...TWO, letters, ...over }));
    expect([after({}).draft, after({ locked: 'Some of it is lost.' }).draft?.letters.name]).toStrictEqual([{ text: 'mine', stamp: TWO.stamp, letters, insists: true }, 'utf-8']);
  });

  it('whoever has nothing to insist on changes nothing', () => {
    const quiet = sheet();
    expect(insisted(quiet)).toBe(quiet);
  });
});

describe('how it is shown', () => {
  const [code, plan] = [sheet({ before: 'zero' }), sheet({ path: 'C:\\plan.MD', before: 'zero' })];
  const clash = met({ ...plan, draft: mine('mine') }, TWO);

  it('the ways stand in one order, whichever of them it begins with, and only Markdown can be read. When two have written into it both have to be seen', () => {
    expect([code, sheet(), sheet({ before: null }), plan, sheet({ path: 'C:\\plan.md' }), clash].map(modesOf)).toStrictEqual([['changes', 'edit'], ['edit'], ['edit'], ['read', 'changes', 'edit'], ['read', 'edit'], ['changes']]);
  });

  it('with its changes at first, unless there are none or somebody has named a line. Markdown does so too', () => {
    const first = (one: Sheet, line: number | null): string => firstOf(modesOf(one), line);
    expect([code, sheet(), plan, clash].map((one) => [first(one, null), first(one, 7)])).toStrictEqual([['changes', 'edit'], ['edit', 'edit'], ['changes', 'edit'], ['changes', 'changes']]);
  });
});
