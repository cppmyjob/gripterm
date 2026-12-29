import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Story, readStory } from './story';

const ID = '0c5f2b1e-6d8a-4a57-9b0b-3f4a5d6e7f80';
const FOLDER = 'C:\\work\\shop-web';
const AT = '2026-12-29T18:21:12.038Z';
/** Longer than what is read of a file at one end. */
const LONG = 'x'.repeat(70_000);

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-story-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

const file = (): string => path.join(home, `${ID}.jsonl`);
const line = (type: string, over: object): string => JSON.stringify({ type, sessionId: ID, ...over });
const said = (content: unknown, over: object = {}): string => line('user', { parentUuid: null, isSidechain: false, message: { role: 'user', content }, cwd: FOLDER, origin: { kind: 'human' }, ...over });
const named = (customTitle: string): string => line('custom-title', { customTitle });
const titled = (aiTitle: string): string => line('ai-title', { aiTitle });
const answer = (text: string): string => line('assistant', { message: { role: 'assistant', content: [{ type: 'text', text }] }, cwd: FOLDER });
/** Who has given the name and when, as the program writes it beside the conversation. */
function record(customTitle: string, over: object = {}): void {
  mkdirSync(path.join(home, ID), { recursive: true });
  writeFileSync(path.join(home, ID, 'custom-title.json'), JSON.stringify({ customTitle, ...over }));
}
function story(...lines: readonly string[]): Story {
  writeFileSync(file(), `${lines.join('\n')}\n`);
  const read = readStory(file(), []);
  if (read === null) throw new Error('nothing was read');
  return read;
}

describe('the first words of the person', () => {
  const words = (...lines: readonly string[]): string | null => story(...lines).words;

  it.each<[string, readonly string[], string | null]>([
    ['as they were written, in one line', [said('look at\n  the prices')], 'look at the prices'],
    ['in pieces', [said([{ type: 'text', text: 'look at' }, { type: 'image' }])], 'look at'],
    ['with a command of the project, and what was written behind it', [said('<command-message>look</command-message>\n<command-name>/look</command-name>\n<command-args>the prices  in the cart</command-args>')], '/look the prices in the cart'],
    ['a line for the shell', [said('<bash-input> echo hi</bash-input>', { origin: undefined, rowSource: 'local' })], '! echo hi'],
    ['something that was pasted', [said('see <pasted_content id="1">two\nlines</pasted_content> here')], 'see two lines here'],
  ])('are there: %s', (_what, lines, wanted) => {
    expect(words(...lines)).toBe(wanted);
  });

  it('come after everything the program has written there by itself', () => {
    const local = { origin: undefined, rowSource: 'local' };
    expect(words(
      line('mode', { mode: 'normal' }), said('<local-command-caveat>The command below</local-command-caveat>', { isMeta: true }),
      said('<command-name>/clear</command-name>\n  <command-message>clear</command-message>\n  <command-args></command-args>', local), said('<local-command-stdout>done</local-command-stdout>', local),
      said('<bash-stdout>hi</bash-stdout>', local), said('[Request interrupted by user]'), said([{ type: 'tool_result', content: 'x' }]), said('A summary of all', { isCompactSummary: true }),
      said('asked by a helper', { isSidechain: true }), said('a task has ended', { origin: { kind: 'task-notification' } }), said('   '), 'no line at all {', answer('Hello.'), said('fix the cart'), said('and the mails'),
    )).toBe('fix the cart');
    expect(words(said('<command-name>/clear</command-name>', local))).toBeNull();
  });
});

describe('what it is called', () => {
  it.each<[string, readonly string[], [string, object] | null, Story['name']]>([
    ['nothing', [said('hello')], null, null],
    ['by the person, there or on the phone, and when', [said('hello'), named('my talk')], ['my talk', { by: 'user', at: AT }], { words: 'my talk', saidAt: Date.parse(AT) }],
    ['by a hook of the person', [said('hello'), named('my talk')], ['my talk', { by: 'hook', at: AT }], { words: 'my talk', saidAt: Date.parse(AT) }],
    ['by the program for one that was branched off', [said('hello'), named('hello (Branch)')], ['hello (Branch)', { by: 'auto', at: AT }], { words: 'hello (Branch)', saidAt: null }],
    ['after it was cleared, as before', [named('my talk'), said('hello')], ['my talk', { by: 'carried', at: AT }], { words: 'my talk', saidAt: null }],
    ['by the word it was started with', [named('review'), said('hello')], null, { words: 'review', saidAt: null }],
    ['by the later of two', [named('review'), said('hello'), named('prices')], null, { words: 'prices', saidAt: null }],
    ['what was made up because the name was taken is not a part of it', [said('hello'), named('review-robust-lynx')], ['review-robust-lynx', { by: 'collision', at: AT }], { words: 'review', saidAt: null }],
    ['the name of the folder is none: Gripterm 0.1.3 has called them all so', [named('shop-web'), said('hello'), named('shop-web 2')], null, null],
    ['and it does not hide the one the person has given before that', [said('hello'), named('main talk'), named('shop-web')], ['main talk', { by: 'user', at: AT }], { words: 'main talk', saidAt: Date.parse(AT) }],
    ['unless the person has called it so', [said('hello'), named('shop-web')], ['shop-web', { by: 'user', at: AT }], { words: 'shop-web', saidAt: Date.parse(AT) }],
    ['made up of the name of the folder', [said('hello'), named('shop-web-robust-lynx')], ['shop-web-robust-lynx', { by: 'collision', at: AT }], null],
  ])('%s', (_what, lines, beside, name) => {
    if (beside !== null) record(...beside);
    expect(story(...lines).name).toStrictEqual(name);
  });

  it('an older program has written only the name beside it. That is a word of the person, from when the file was written', () => {
    record('my talk');
    utimesSync(path.join(home, ID, 'custom-title.json'), 1_800_000, 1_800_000);
    expect(story(said('hello'), named('my talk')).name).toStrictEqual({ words: 'my talk', saidAt: 1_800_000_000 });
  });

  it('is looked for at both ends of a long file, and beside it. In the middle nobody looks, the program itself neither', () => {
    expect(story(said('hello'), answer(LONG), named('late')).name?.words).toBe('late');
    expect(story(named('early'), said('hello'), answer(LONG)).name?.words).toBe('early');
    expect(story(said('hello'), answer(LONG), named('lost'), answer(LONG)).name).toBeNull();
    record('kept', { by: 'user', at: AT });
    expect(story(said('hello'), answer(LONG), named('lost'), answer(LONG)).name?.words).toBe('kept');
  });

  it('a title is what the program has made up, the last one, and it is no name', () => {
    expect(story(said('hello'), titled('One'), answer('x'), titled('Two'))).toMatchObject({ name: null, title: 'Two' });
    expect(story(titled('One'), said('hello'), answer(LONG)).title).toBe('One');
    expect(story(said('hello')).title).toBeNull();
  });
});

describe('where it comes from', () => {
  it('the folder it was begun in, or the one it was moved to', () => {
    expect(story(line('mode', {}), said('hello'), said('more', { cwd: 'C:\\elsewhere' })).folder).toBe(FOLDER);
    expect(story(said('hello'), line('relocated', { relocatedCwd: 'C:\\web' }), said('more', { cwd: 'C:\\web\\src' })).folder).toBe('C:\\web');
    // Names of this one are the names of a folder too, wherever it is at home.
    writeFileSync(file(), `${said('hello')}\n${named('shop-api 3')}\n`);
    expect(readStory(file(), ['C:\\work\\shop-api'])?.name).toBeNull();
  });

  it('whether it was branched off another one, and when it began', () => {
    expect([story(said('hello')).isBranch, story(said('hello', { forkedFrom: { sessionId: 'other' } })).isBranch]).toStrictEqual([false, true]);
    expect(Math.abs(story(said('hello')).bornAt - Date.now())).toBeLessThan(60_000);
  });
});

describe('what cannot be read', () => {
  it('is nothing: no file, a folder in its place, a file without a line of the program', () => {
    expect(readStory(path.join(home, 'nowhere.jsonl'), [])).toBeNull();
    mkdirSync(file());
    expect(readStory(file(), [])).toBeNull();
    rmSync(file(), { recursive: true });
    expect(story('[]', 'null', '7', '{"type":"user"}', '{"type":"custom-title","customTitle":7}')).toMatchObject({ name: null, title: null, words: null, folder: null, isBranch: false });
  });

  it('a record that is broken says nothing', () => {
    mkdirSync(path.join(home, ID));
    writeFileSync(path.join(home, ID, 'custom-title.json'), '{');
    expect(story(said('hello'), named('review')).name?.words).toBe('review');
    record('my talk', { by: 'user', at: 'yesterday' });
    expect(story(said('hello')).name?.words).toBe('my talk');
  });
});
