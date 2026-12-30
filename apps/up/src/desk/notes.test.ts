import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Deed } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Conversations } from '../storage/conversations';
import { ONE, PERSON, TWO, wholeDesk } from '../testing/whole-desk';

const [A, B, C] = ['01a2c1a8-8e88-7ac0-9c3d-96cd844e0e18', '01a2c1a9-1111-7ac0-9c3d-96cd844e0e18', '01a2c1aa-2222-7ac0-9c3d-96cd844e0e18'];
const LONGER_THAN_IT_LEAVES_MS = 11_000;
let folder = '';
let world: Awaited<ReturnType<typeof wholeDesk>>;

const does = async (deed: Deed): Promise<void> => { await world.keeper.command(PERSON, deed); await vi.advanceTimersByTimeAsync(1); };
const writes = async (terminal: typeof ONE, note: string): Promise<void> => { await does({ kind: 'note', terminal, note }); };
const closes = async (terminal: typeof ONE): Promise<void> => { await does({ kind: 'let-go', terminal }); await vi.advanceTimersByTimeAsync(LONGER_THAN_IT_LEAVES_MS); };
/** Says something there, so that it is no empty one any more. */
const works = ({ number }: typeof ONE): void => { world.agent(number).is('idle', 'working', 'idle'); };
const resumes = ({ number }: typeof ONE, id: string): void => { world.agent(number).news({ kind: 'conversation', id, isOld: true, byThePerson: true }); };
const clears = ({ number }: typeof ONE, id: string): void => { world.agent(number).news({ kind: 'conversation', id, continues: true, byThePerson: true }); };
const opens = async (id: string | null): Promise<void> => { await does({ kind: 'open', name: '', agent: 'first', folder: '/', ...(id === null ? {} : { conversation: { id, called: 'shop' } }) }); };
const noteAt = ({ number }: typeof ONE): string | null => world.keeper.desk.terminals.find(({ address }) => address.number === number)?.note ?? null;
/** What lies on the disk, by the conversation. */
function kept(): Readonly<Record<string, string>> {
  const place = path.join(folder, 'conversations/first');
  return Object.fromEntries(readdirSync(place).map((name) => { const { conversation, note } = JSON.parse(readFileSync(path.join(place, name), 'utf8')) as { readonly conversation: string; readonly note: string }; return [conversation, note]; }));
}

beforeEach(async () => {
  vi.useFakeTimers({ now: 1_000_000 });
  folder = mkdtempSync(path.join(tmpdir(), 'gripterm-notes-'));
  world = await wholeDesk(new Conversations(folder, () => undefined));
  // The first terminal is in this one, and has said something there.
  world.agent(1).news({ kind: 'conversation', id: A });
  works(ONE);
});
afterEach(() => {
  world.keeper.close();
  vi.useRealTimers();
  rmSync(folder, { recursive: true, force: true });
});

it('a note lies on the disk as soon as it is written, and is gone from there as soon as it is taken away', async () => {
  await writes(ONE, 'waits for Ben');
  const written = kept();
  await writes(ONE, '');
  expect([written, kept()]).toStrictEqual([{ [A]: 'waits for Ben' }, {}]);
});

describe('two terminals in one conversation have one note', () => {
  it.each<[string, string, Readonly<Record<string, string>>]>([['the last word', 'merge it', { [A]: 'merge it' }], ['none, when the person has taken it away', '', {}]])('and that is %s, whichever of them is closed last', async (_what, words, disk) => {
    await writes(ONE, 'waits for Ben');
    await opens(C);
    works(TWO);
    resumes(TWO, A);
    const before = noteAt(TWO);
    await writes(TWO, words);
    const at = [noteAt(ONE), noteAt(TWO)];
    await closes(TWO);
    await closes(ONE);
    expect([before, at, kept()]).toStrictEqual(['waits for Ben', [words || null, words || null], disk]);
  });
});

it('going to another conversation and back leaves each of them the note it had, and none where there was none. After /clear and "Start over" the note goes along', async () => {
  await writes(ONE, 'waits for Ben');
  const seen = [];
  for (const id of [B, A, B]) { resumes(ONE, id); seen.push(noteAt(ONE)); }
  expect([seen, kept()]).toStrictEqual([[null, 'waits for Ben', null], { [A]: 'waits for Ben' }]);
  await writes(ONE, 'reviewed by Ann');
  clears(ONE, C);
  const later = [noteAt(ONE)];
  resumes(ONE, A);
  later.push(noteAt(ONE));
  resumes(ONE, B);
  world.agent(1).news({ kind: 'ended', code: 0, why: null });
  await does({ kind: 'restart', terminal: ONE, fresh: true });
  later.push(noteAt(ONE));
  world.agent(1).is('idle');
  world.agent(1).news({ kind: 'conversation', id: '01a2c1ab-3333-7ac0-9c3d-96cd844e0e18' });
  resumes(ONE, A);
  expect([...later, noteAt(ONE)]).toStrictEqual(['reviewed by Ann', 'waits for Ben', 'reviewed by Ann', 'waits for Ben']);
  expect(kept()).toMatchObject({ [A]: 'waits for Ben', [B]: 'reviewed by Ann' });
});

it('what is written at a new terminal goes along to the older conversation the person chooses there, also when its program was started again meanwhile. Nothing that was noted there is lost', async () => {
  await writes(ONE, 'waits for Ben');
  await closes(ONE);
  await opens(null);
  await writes(TWO, 'look first');
  world.agent(2).is('idle');
  world.agent(2).news({ kind: 'conversation', id: C });
  world.agent(2).news({ kind: 'ended', code: 0, why: null });
  await does({ kind: 'restart', terminal: TWO, fresh: false });
  world.agent(2).is('idle');
  resumes(TWO, A);
  expect([noteAt(TWO), kept()[A]]).toStrictEqual(['look first \u00B7 waits for Ben', 'waits for Ben']);
  await closes(TWO);
  expect(kept()[A]).toBe('look first \u00B7 waits for Ben');
});
