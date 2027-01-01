import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Lane, laneOf } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
/** The names of the stages, or why nobody can read them, by the workflow. */
const said = (lanes: readonly Lane[]): readonly unknown[] => lanes.map(({ id, workflow, wrong }) => [id, workflow?.stages.map(({ name }) => name).join(' ') ?? null, wrong === null ? null : `${wrong.line}: ${wrong.why}`]);

describe('the files of the workflows', () => {
  it('there are none before somebody has written one, and then each is a workflow', async () => {
    const files = new WorkflowFiles(data);
    expect(await files.look()).toStrictEqual([]);
    write('shop.json', '{"stages":["Plan","Code"]}');
    write('Blog post.json', '\uFEFF{"stages":["Draft"]}');
    write('notes.txt', 'x');
    write('.hidden.json', '{"stages":["x"]}');
    write('shop.json.12.new', '{"stages":["x"]}');
    mkdirSync(place('folder.json'));
    expect(said(await files.look())).toStrictEqual([['Blog post', 'Draft', null], ['shop', 'Plan Code', null]]);
  });

  it('what is changed by hand is seen, and as long as nothing is the very same list comes back', async () => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{"stages":["Plan"]}');
    const before = await files.look();
    expect(await files.look()).toBe(before);
    write('shop.json', '{"stages":["Think"]}');
    expect(said(await files.look())).toStrictEqual([['shop', 'Think', null]]);
    rmSync(place('shop.json'));
    expect(await files.look()).toStrictEqual([]);
  });

  it('one that nobody can read stands as it was before and says why, until it is mended', async () => {
    const files = new WorkflowFiles(data);
    write('new.json', '{');
    write('shop.json', '{"stages":["Plan"]}');
    await files.look();
    write('shop.json', '{\n"stages":["Plan",]\n}');
    expect(said(await files.look())).toStrictEqual([['new', null, '1: It breaks off here: a bracket is still open.'], ['shop', 'Plan', '2: There is a comma too many before the bracket.']]);
    write('shop.json', '{"stages":["Plan","PR"]}');
    expect(said(await files.look())[1]).toStrictEqual(['shop', 'Plan PR', null]);
  });

  it.each<[string, Buffer | string, string]>([
    ['is written in another way, as the console of Windows does it', Buffer.from('\uFEFF{"stages":["Code"]}', 'utf16le'), 'This file is not written in UTF-8. Save it so.'],
    ['is far too large', `{"stages":["Code"]}${' '.repeat(300_000)}`, 'This file is too large for a workflow.'],
  ])('one that %s says so', async (_what, text, why) => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{"stages":["Plan"]}');
    await files.look();
    write('shop.json', text);
    const now = await files.look();
    expect(said(now)).toStrictEqual([['shop', 'Plan', `null: ${why}`]]);
    // It is said once, and not read again and again.
    expect(await files.look()).toBe(now);
  });

  it('a file that gets large letters in its name is called so, and one whose folder nobody can look into is still there', async () => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{"stages":["Plan"]}');
    await files.look();
    renameSync(place('shop.json'), place('Shop.json'));
    const now = await files.look();
    expect(said(now)).toStrictEqual([['Shop', 'Plan', null]]);
    rmSync(path.join(data, 'workflows'), { recursive: true });
    writeFileSync(path.join(data, 'workflows'), 'in the way');
    expect(await files.look()).toBe(now);
  });
});

describe('what the person changes on the board', () => {
  /** The same lanes with another stage in the first of them. */
  const changed = ([lane, ...others]: readonly Lane[], stage: string): readonly Lane[] => [laneOf(lane?.id ?? '', JSON.stringify({ name: 'Shop', stages: [stage] }), lane), ...others];

  it('is written into the file whole, and the next look finds nothing new there', async () => {
    const files = new WorkflowFiles(data);
    write('blog.json', '{"stages":["Draft"]}');
    write('shop.json', '{"stages":["Plan"]}');
    const before = await files.look();
    const after = changed(before, 'Think');
    expect([files.keep(before, before), files.keep(before, after), await files.look()]).toStrictEqual([null, null, after]);
    expect(await files.look()).toBe(after);
    expect([JSON.parse(readFileSync(place('blog.json'), 'utf8')), readFileSync(place('shop.json'), 'utf8'), readdirSync(path.join(data, 'workflows'))]).toStrictEqual([{ version: 1, name: 'Shop', agentsMove: true, stages: [{ id: 'think', name: 'Think' }] }, '{"stages":["Plan"]}', ['blog.json', 'shop.json']]);
  });

  it('is not written over what somebody else has written there meanwhile, whether that was seen already or not', async () => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{"stages":["Plan"]}');
    const before = await files.look();
    write('shop.json', '{"stages":["By hand"]}');
    const why = 'This file was changed meanwhile. The board shows it now: do it once more.';
    expect(files.keep(before, changed(before, 'Think'))).toBe(why);
    // It was read a moment ago, and the board has not heard of that yet.
    const now = await files.look();
    expect([files.keep(before, changed(before, 'Think')), readFileSync(place('shop.json'), 'utf8')]).toStrictEqual([why, '{"stages":["By hand"]}']);
    expect(files.keep(now, changed(now, 'Think'))).toBeNull();
    // Once it is gone nothing is written over: it comes back.
    rmSync(place('shop.json'));
    expect(files.keep(await files.look(), changed(now, 'Once more'))).toBeNull();
  });

  it('counts more than what a look has found that began before', async () => {
    const files = new WorkflowFiles(data);
    write('shop.json', '{"stages":["Plan"]}');
    const before = await files.look();
    const looks = files.look();
    const after = changed(before, 'Think');
    expect(files.keep(before, after)).toBeNull();
    expect(await looks).toBe(after);
  });
});
