import type { TextFile } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, textFile } from '../testing/files';
import { beginSheets, endSheets, isFile, opened, program, settled, sheets } from '../testing/sheets';

const PLAN = at('plan.md');
const CODE = at('src/a.ts');

beforeEach(() => { vi.useFakeTimers(); beginSheets(); });
afterEach(() => { endSheets(); vi.useRealTimers(); });

describe('a box that is ticked', () => {
  const LIST = '# Plan\n- [ ] one\n- [ ] two\n';
  const last = (): unknown => { const { text, stamp } = program.questions('save').at(-1) ?? {}; return [text, stamp]; };
  const answered = async (stamp: string | null, now: TextFile | null = null): Promise<void> => { program.tell('save', { stamp, now }); await settled(); };

  it('is saved at once, and one that is none changes nothing', async () => {
    await opened(PLAN, LIST);
    await sheets.tick(PLAN, 0, true);
    expect([program.questions('save'), sheets.sheet()?.note]).toStrictEqual([[], 'This box is not found in the file.']);
    void sheets.tick(PLAN, 1, true);
    await settled();
    expect(last()).toStrictEqual(['# Plan\n- [x] one\n- [ ] two\n', `stamp of ${LIST}`]);
    await answered('new');
    expect(sheets.sheet()).toMatchObject({ file: { text: '# Plan\n- [x] one\n- [ ] two\n', stamp: 'new' }, draft: null, note: 'Saved.' });
  });

  it('in a file that is locked it stays, and the person hears why', async () => {
    sheets.open(PLAN);
    await isFile({ ...textFile(PLAN, LIST), locked: 'It is locked.' });
    await sheets.tick(PLAN, 1, true);
    expect([program.questions('save'), sheets.sheet()?.note]).toStrictEqual([[], 'It is locked.']);
  });

  it('waits with the rest when there is something that is not saved', async () => {
    await opened(PLAN, LIST);
    sheets.write(PLAN, `${LIST}more\n`);
    await sheets.tick(PLAN, 1, true);
    expect([program.questions('save'), sheets.sheet()?.draft?.text]).toStrictEqual([[], '# Plan\n- [x] one\n- [ ] two\nmore\n']);
  });

  it('is ticked in the text the agent has written meanwhile, when its line is still there, also at another place', async () => {
    await opened(PLAN, LIST);
    void sheets.tick(PLAN, 1, true);
    await settled();
    await answered(null, textFile(PLAN, '# Plan\nnew\n- [ ] one\n- [x] two\n'));
    expect(last()).toStrictEqual(['# Plan\nnew\n- [x] one\n- [x] two\n', 'stamp of # Plan\nnew\n- [ ] one\n- [x] two\n']);
    await answered('new');
    expect(sheets.sheet()?.file?.text).toBe('# Plan\nnew\n- [x] one\n- [x] two\n');
  });

  it.each<[string, readonly (TextFile | null)[], string | null]>([
    ['when its line is another one', [textFile(PLAN, '- [ ] something else\n')], 'The file has changed meanwhile. Look at it and tick the box again.'],
    ['when nobody knows which line it is now', [textFile(PLAN, '- [ ] one\n\n\n- [ ] one\n')], 'The file has changed meanwhile. Look at it and tick the box again.'],
    ['when the agent does not stop writing', ['a', 'b', 'c'].map((word) => textFile(PLAN, `${word}\n- [ ] one\n`)), 'The file has changed meanwhile. Look at it and tick the box again.'],
    ['when the file is gone', [null], null],
  ])('is left alone %s', async (_when, versions, note) => {
    await opened(PLAN, LIST);
    void sheets.tick(PLAN, 1, true);
    await settled();
    for (const now of versions) await answered(null, now);
    expect([program.questions('save').length, sheets.sheet()?.note, sheets.sheet()?.draft]).toStrictEqual([versions.length, note, null]);
  });

  it('when the file cannot be written it says why', async () => {
    await opened(PLAN, LIST);
    void sheets.tick(PLAN, 1, true);
    await settled();
    program.tell('save', 'Another program holds this file.');
    await settled();
    expect(sheets.sheet()).toMatchObject({ file: { text: LIST }, note: 'Another program holds this file.' });
  });
});

describe('an agent writes into a file the person writes in', () => {
  async function both(now: TextFile | null): Promise<void> {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'mine\n');
    void sheets.save(CODE);
    await settled();
    program.tell('save', { stamp: null, now });
    await settled();
  }

  it('in the moment of saving: both are there, and nothing is saved until the person has chosen', async () => {
    await both(textFile(CODE, 'theirs\n'));
    expect(sheets.sheet()).toMatchObject({ theirs: { file: { text: 'theirs\n' } }, draft: { text: 'mine\n' } });
    await sheets.save(CODE);
    expect(program.questions('save')).toHaveLength(1);
    void sheets.keepMine(CODE);
    await settled();
    expect(program.questions('save').at(-1)).toMatchObject({ text: 'mine\n', stamp: 'stamp of theirs\n' });
  });

  it('while the person writes, and they take theirs. Then the file is shown as before', async () => {
    await opened(CODE, 'a\n');
    sheets.show('edit');
    sheets.write(CODE, 'mine\n');
    await vi.advanceTimersByTimeAsync(2000);
    await isFile(textFile(CODE, 'theirs\n'));
    // Both are in sight at once, whatever the person has chosen before.
    expect([sheets.sheet()?.theirs?.file?.text, sheets.mode()]).toStrictEqual(['theirs\n', 'changes']);
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file').at(-1)?.known).toBe('stamp of theirs\n');
    sheets.undo(CODE);
    expect([sheets.sheet()?.file?.text, sheets.sheet()?.draft, sheets.mode()]).toStrictEqual(['theirs\n', null, 'edit']);
  });

  it('and it was only away for a moment: then nothing has happened', async () => {
    await opened(CODE, 'a\n');
    sheets.write(CODE, 'mine\n');
    await vi.advanceTimersByTimeAsync(2000);
    program.tell('file', { isThere: false, file: null, picture: null });
    await settled();
    expect(sheets.sheet()?.theirs).toStrictEqual({ file: null });
    await vi.advanceTimersByTimeAsync(2000);
    expect(program.questions('file').at(-1)?.known).toBeNull();
    await isFile(textFile(CODE, 'a\n'));
    expect(sheets.sheet()).toMatchObject({ theirs: null, draft: { text: 'mine\n' } });
  });

  it('and deletes it: what the person has written makes it anew when they want that', async () => {
    await both(null);
    expect(sheets.sheet()).toMatchObject({ theirs: { file: null }, draft: { text: 'mine\n' } });
    void sheets.keepMine(CODE);
    await settled();
    expect(program.questions('save').at(-1)?.stamp).toBeNull();
  });
});
