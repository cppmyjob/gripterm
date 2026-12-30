import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Left } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Conversations } from './conversations';

const WHOLE = '01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18';
const LEFT: Left = { agent: 'first', conversation: WHOLE, name: 'SHOP-101 delivery', folder: 'C:\\shop', note: 'waits for Ben' };

let folder = '';
let complaints: string[] = [];
beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), 'gripterm-conversations-')); complaints = []; });
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });
const open = (): Conversations => new Conversations(folder, (words) => { complaints.push(words); });
const names = (): readonly string[] => readdirSync(path.join(folder, 'conversations', 'first'));
const file = (name = `${WHOLE}.json`): string => path.join(folder, 'conversations', 'first', name);
const kept = (): Record<string, unknown> => JSON.parse(readFileSync(file(), 'utf8')) as Record<string, unknown>;
const noteOf = (conversation = WHOLE, agent = 'first'): string | null => open().notesOf(agent)(conversation);

describe('what is remembered of a conversation', () => {
  it('lies in a file of its own, with all that somebody needs to know it again in years', () => {
    const before = Date.now();
    open().keep(LEFT);
    const { at, ...rest } = kept();
    expect(rest).toStrictEqual(LEFT);
    expect(at).toBeGreaterThanOrEqual(before);
    expect([noteOf(), noteOf('01a2c1a9-1111-7ac0-9c3d-96cd844e0e18'), noteOf(WHOLE, 'second')]).toStrictEqual(['waits for Ben', null, null]);
  });

  it('is the last word of the person. When nothing is left to remember there is no file', () => {
    open().keep(LEFT);
    open().keep({ ...LEFT, name: 'SHOP-101', note: 'done' });
    expect([noteOf(), kept().name]).toStrictEqual(['done', 'SHOP-101']);
    open().keep({ ...LEFT, note: null });
    expect([noteOf(), names()]).toStrictEqual([null, []]);
    // Nobody has noted anything there, so nothing is written.
    open().keep({ ...LEFT, conversation: 'c2', note: null });
    expect(names()).toStrictEqual([]);
  });

  it('may be more than this program knows, and that outlives it, also when the note goes', () => {
    open().keep(LEFT);
    writeFileSync(file(), JSON.stringify({ ...kept(), phase: { is: 'review', round: 2 } }));
    open().keep({ ...LEFT, note: 'done' });
    expect(kept()).toMatchObject({ note: 'done', phase: { is: 'review', round: 2 } });
    open().keep({ ...LEFT, note: null });
    expect([kept().phase, 'note' in kept()]).toStrictEqual([{ is: 'review', round: 2 }, false]);
  });

  it('is found by the beginning of its number too, and goes on in the same file', () => {
    open().keep({ ...LEFT, conversation: WHOLE.slice(0, 29) });
    expect(noteOf()).toBe('waits for Ben');
    open().keep({ ...LEFT, note: 'done' });
    expect([names(), noteOf(), noteOf(WHOLE.slice(0, 29))]).toStrictEqual([[`${WHOLE.slice(0, 29)}.json`], 'done', 'done']);
  });

  it('has a name that Windows takes, whatever an agent calls its conversations, and stays in its folder', () => {
    const strange = '..\\..\\a:b/c.d';
    open().keep({ ...LEFT, conversation: strange });
    expect([noteOf(strange), names()]).toStrictEqual(['waits for Ben', ['%2E%2E%5C%2E%2E%5Ca%3Ab%2Fc%2Ed.json']]);
  });

  it('one that cannot be read is put aside and told, and costs no other one', () => {
    open().keep(LEFT);
    open().keep({ ...LEFT, conversation: 'c2', note: 'other' });
    writeFileSync(file(), 'broken {');
    expect([noteOf(), noteOf(), noteOf('c2')]).toStrictEqual([null, null, 'other']);
    expect([complaints.length, complaints[0]]).toStrictEqual([1, expect.stringMatching(/could not be read.*\.unreadable-\d+\.json$/u)]);
    expect(names()).toContainEqual(expect.stringMatching(/\.unreadable-\d+\.json$/u));
    open().keep(LEFT);
    expect(noteOf()).toBe('waits for Ben');
  });

  it('that the disk has refused is told, and nobody has to go without the terminal for it', () => {
    mkdirSync(path.join(folder, 'conversations'));
    writeFileSync(path.join(folder, 'conversations', 'first'), 'not a folder');
    open().keep(LEFT);
    expect(noteOf()).toBeNull();
    expect(complaints).toStrictEqual(['written', 'read'].map((how) => expect.stringContaining(`What was noted about a conversation could not be ${how}: `) as string));
  });
});
