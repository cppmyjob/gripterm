import { mkdirSync, mkdtempSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Earlier } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { claudeCode } from './claude-code';

const FOLDER = 'C:\\work\\shop-web';
const MINUTE = 60_000;
const NOW = Date.parse('2026-12-29T18:00:00.000Z');

let home = '';
let born = 0;
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-list-')); born = 0; });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

type Line = Readonly<Record<string, unknown>>;
const said = (content: string, over: object = {}): Line => ({ type: 'user', parentUuid: null, isSidechain: false, userType: 'external', entrypoint: 'cli', message: { role: 'user', content }, cwd: FOLDER, origin: { kind: 'human' }, ...over });
const answered = (over: object = {}): Line => ({ type: 'assistant', parentUuid: 'x', message: { role: 'assistant', content: [{ type: 'text', text: 'Hello.' }], stop_reason: 'end_turn' }, cwd: FOLDER, ...over });
const named = (customTitle: string): Line => ({ type: 'custom-title', customTitle });
const slug = (folder: string): string => folder.replaceAll(/[^a-z\d]/giu, '-');

interface Where { readonly project?: string; readonly agoMs?: number; readonly beside?: Readonly<Record<string, object>> }
/** The program has had this conversation, and the next one was before it. Answers with its number. */
function had(lines: readonly (Line | string)[], { project = FOLDER, agoMs = born * MINUTE, beside = {} }: Where = {}): string {
  born += 1;
  const id = `aaaaaaaa-1111-4111-8111-${String(born).padStart(12, '0')}`;
  const file = path.join(home, 'projects', slug(project), `${id}.jsonl`);
  mkdirSync(path.join(path.dirname(file), id), { recursive: true });
  writeFileSync(file, lines.map((line) => `${typeof line === 'string' ? line : JSON.stringify(line)}\n`).join(''));
  utimesSync(file, new Date(NOW - agoMs), new Date(NOW - agoMs));
  for (const [name, what] of Object.entries(beside)) writeFileSync(path.join(path.dirname(file), id, name), JSON.stringify(what));
  return id;
}
async function list({ folder = FOLDER, most = 200 }: { readonly folder?: string; readonly most?: number } = {}): Promise<readonly Earlier[]> {
  return await claudeCode.earlier?.({ folder, env: { CLAUDE_CONFIG_DIR: home }, ask: async () => await Promise.resolve(null) }, most) ?? [];
}
const called = async (...how: Parameters<typeof list>): Promise<readonly string[]> => (await list(...how)).map((one) => one.called);

describe('the conversations Claude Code has had in a folder', () => {
  it('stand there with the last one first: by a name, by the title it has found, or by the first words', async () => {
    const one = had([said('look at the prices'), named('main talk')]);
    had([said('look at the mails'), { type: 'ai-title', aiTitle: 'Shorten the mails' }]);
    had([said('look at the cart')]);
    expect(await list()).toStrictEqual([
      { id: one, called: 'main talk', isNamed: true, at: NOW },
      { id: expect.any(String) as string, called: 'Shorten the mails', isNamed: true, at: NOW - MINUTE },
      { id: expect.any(String) as string, called: 'look at the cart', isNamed: false, at: NOW - 2 * MINUTE },
    ]);
  });

  it('are those of this folder alone, also when another one has the same name there. Windows does not tell large letters from small ones', async () => {
    had([said('mine')]);
    had([said('of another folder', { cwd: 'C:\\work\\shop\\web' })]);
    had([said('of one inside', { cwd: 'C:\\work\\shop-web\\api' })], { project: 'C:\\work\\shop-web\\api' });
    expect([await called(), await called({ folder: 'c:\\Work\\shop-web' }), await called({ folder: 'C:\\work\\shop\\web' })]).toStrictEqual([['mine'], ['mine'], ['of another folder']]);
  });

  it('a very long path is cut there', async () => {
    const folder = `C:\\work\\${'very-long-name\\'.repeat(16)}end`;
    had([said('deep down', { cwd: folder })], { project: `${slug(folder).slice(0, 200)}-1x2y3z` });
    expect(await called({ folder })).toStrictEqual(['deep down']);
  });

  it('go along with the person: one that was taken to another folder is there, and one that has gone to a copy of the repository stays where it began', async () => {
    had([said('taken away'), { type: 'relocated', relocatedCwd: 'D:\\other' }], { project: 'D:\\other' });
    had([said('in a copy'), { type: 'relocated', relocatedCwd: `${FOLDER}\\.claude\\worktrees\\fix` }], { project: `${FOLDER}\\.claude\\worktrees\\fix` });
    had([said('begun in a copy', { cwd: `${FOLDER}\\.claude\\worktrees\\fix` })], { project: `${FOLDER}\\.claude\\worktrees\\fix` });
    had([said('of a part, in a copy', { cwd: `${FOLDER}\\api` }), { type: 'relocated', relocatedCwd: `${FOLDER}\\.claude\\worktrees\\fix` }], { project: `${FOLDER}\\.claude\\worktrees\\fix` });
    expect([await called(), await called({ folder: 'D:\\other' }), await called({ folder: `${FOLDER}\\api` })]).toStrictEqual([['in a copy'], ['taken away'], ['of a part, in a copy']]);
  });

  it('are no more than somebody wants, and those left out are not counted', async () => {
    for (const words of ['one', 'two', 'three', 'four']) had([said(words, { entrypoint: words === 'two' ? 'sdk-cli' : 'cli' })]);
    expect(await called({ most: 2 })).toStrictEqual(['one', 'three']);
  });

  it('what nobody can read is left out, and nothing is there before the first one', async () => {
    expect(await called()).toStrictEqual([]);
    had(['no line at all', '{"type":']);
    had([]);
    const id = had([said('gone in a moment')]);
    rmSync(path.join(home, 'projects', slug(FOLDER), `${id}.jsonl`));
    mkdirSync(path.join(home, 'projects', slug(FOLDER), `${id}.jsonl`));
    writeFileSync(path.join(home, 'projects', slug(FOLDER), 'notes.jsonl'), JSON.stringify(said('no conversation')));
    symlinkSync(path.join(home, 'nowhere'), path.join(home, 'projects', slug(FOLDER), 'aaaaaaaa-1111-4111-8111-000000000099.jsonl'), 'junction');
    had([said('whole')]);
    expect(await called()).toStrictEqual(['whole']);
  });
});

describe('what its own list leaves out is not there either', () => {
  const later = new Date(NOW).toISOString();
  const before = new Date(NOW - MINUTE).toISOString();

  it.each<[string, readonly Line[]]>([
    ['a program has begun it', [said('do this', { entrypoint: 'sdk-ts' })]],
    ['a program goes on with it', [said('do this', { entrypoint: undefined }), answered({ entrypoint: 'sdk-cli' })]],
    ['a service runs it', [said('do this', { sessionKind: 'daemon' })]],
    ['it is that of a helper', [said('do this', { isSidechain: true })]],
    ['it was begun inside of another one', [said('do this', { nestedSession: true }), answered({ nestedSession: true })]],
    ['it does the same again and again', [said('<command-name>/loop</command-name><command-args>5m look</command-args>')]],
    ['nobody has said anything', [{ type: 'mode', mode: 'normal' }, answered()]],
  ])('%s', async (_why, lines) => {
    had(lines);
    had([said('hello')]);
    expect(await called()).toStrictEqual(['hello']);
  });

  it('one that goes on in another file, unless that is not there or the person has gone on here', async () => {
    const next = had([said('the next one'), answered()]);
    const goesOn = (id: string): Line => ({ type: 'continued-in', continuedInSessionId: id });
    had([said('the one before'), goesOn(next)]);
    had([said('its next one is gone'), goesOn('aaaaaaaa-1111-4111-8111-999999999999')]);
    had([said('goes on here'), goesOn(next), said('and more')]);
    had([said('has answered since'), goesOn(next), answered()]);
    had([said('has failed since'), goesOn(next), answered({ isApiErrorMessage: true })]);
    expect(await called()).toStrictEqual(['the next one', 'its next one is gone', 'goes on here', 'has answered since']);
  });

  it('one the person has put away, unless they have written there since', async () => {
    had([said('put away', { timestamp: before })], { beside: { 'archived.json': { archived: true, at: later } } });
    had([said('put away and written to', { timestamp: later })], { beside: { 'archived.json': { archived: true, at: before } } });
    had([said('taken back')], { beside: { 'archived.json': { archived: false, at: later } } });
    expect(await called()).toStrictEqual(['put away and written to', 'taken back']);
  });

  it('but one is there when only its last words are near', async () => {
    const long = { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', content: 'x'.repeat(70_000) }] }, cwd: FOLDER };
    had([long, long, { type: 'last-prompt', lastPrompt: 'and now the  mails' }]);
    expect(await list()).toMatchObject([{ called: 'and now the mails', isNamed: false }]);
  });
});
