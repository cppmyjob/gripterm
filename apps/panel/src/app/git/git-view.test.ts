import type { Commit, CommittedFile, History, WorkFolder } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, folder, recent, textFile } from '../testing/files';
import { appears, click, shown, tell, text, wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const MINUTE = 60_000;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'], now: new Date('2026-03-01T12:00:00') });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await shown();
  await tell('work', { folders: [folder()], recent: [], again: null });
  await press('Git');
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const commit = (title: string, over: Partial<Commit> = {}): Commit => ({ id: title.replace(/\W/gu, '').padEnd(40, '0'), title, author: 'Ann', agoMs: 2 * MINUTE, ...over });
const some = (...commits: readonly Commit[]): History['unsent'] => ({ commits, inAll: commits.length });
const NOTHING = some();
const HISTORY: History = {
  branch: 'main', servers: ['origin'], push: { server: 'origin', isThere: true, saidAgoMs: 60 * MINUTE }, pull: { server: 'origin', isThere: true, saidAgoMs: 60 * MINUTE },
  unsent: NOTHING, elsewhere: 0, coming: NOTHING, sent: [commit('First')],
};
const history = (over: Partial<History> = {}): History => ({ ...HISTORY, ...over });
const many = (count: number): readonly Commit[] => Array.from({ length: count }, (_, place) => commit(`c${place} of many`));
/** The program tells what it has found. */
const git = async (...folders: readonly WorkFolder[]): Promise<void> => { await tell('work', { folders, recent: [], again: null }); };
const again = async (...folders: readonly WorkFolder[]): Promise<void> => { globalThis.dispatchEvent(new Event('focus')); await git(...folders); };
const lines = (): readonly string[] => [...root().querySelectorAll('g-git :is(h3, h4, p, .branch, .commit, g-file-row, .quiet, .fresh)')].map(wordsIn);

describe('the commits of a repository', () => {
  it('are asked for only while somebody looks at them', async () => {
    expect(program.questions('work').map(({ commits = false, anew }) => [commits, anew])).toStrictEqual([[false, true], [true, true]]);
    expect(lines()).toStrictEqual(['shop', 'Looking\u2026']);
    await git(folder({ history: HISTORY }));
    await press('Recent');
    globalThis.dispatchEvent(new Event('focus'));
    expect(program.questions('work').at(-1)).not.toHaveProperty('commits');
    await key('Digit2', ALT);
    await press('Git');
    expect(lines()).toStrictEqual(['Looking\u2026']);
  });

  it('stand in three groups: what is not committed, what is not sent, and what the server has. What is not here yet comes first there', async () => {
    await git(folder({
      changed: [{ path: at('src/a.ts'), mark: 'changed' }, { path: at('b.ts'), mark: 'gone' }], changedInAll: 2,
      history: history({ unsent: some(commit('Change the limit', { agoMs: 0 }), commit('Test it')), coming: some(commit('Of somebody else', { author: 'Joe' })), sent: [commit('First', { agoMs: 50 * 24 * 60 * MINUTE })] }),
    }));
    expect(lines()).toStrictEqual([
      'shop', 'main', 'Not committed 2', 'a.ts src M', 'b.ts D', 'Not sent to origin/main 2', 'Change the limit Ann now \u2191', 'Test it Ann 2 min \u2191',
      'On the server origin/main, as it said 1 h ago', 'Of somebody else Joe 2 min \u2193', 'First Ann 10 Jan 2026',
    ]);
    expect(find('.commit', 'First').title).toBe(`First\nAnn, 10 Jan 2026, 12:00\nFirst${'0'.repeat(35)}`);
  });

  it('a branch that is new to its server, one that goes to another server than it comes from, and what others have already', async () => {
    await git(folder({ history: history({ branch: 'fix/limit', servers: ['origin', 'mine'], push: { server: 'mine', isThere: false, saidAgoMs: null }, unsent: some(commit('One')), elsewhere: 200 }) }));
    expect(lines().slice(1)).toStrictEqual([
      'fix/limit', 'Everything is committed.', 'Not sent to mine/fix/limit, which is new there 1', 'One Ann 2 min \u2191', 'and 200 more that a server has already, in another branch or on another server',
      'On the server origin/fix/limit, as it said 1 h ago; mine', 'First Ann 2 min',
    ]);
  });

  it.each<[string, Partial<History>, readonly string[]]>([
    ['everything is sent', {}, ['main', 'Everything is committed.', 'Everything is sent to origin/main.', 'On the server origin/main, as it said 1 h ago', 'First Ann 2 min']],
    ['there is no server', { servers: [], push: null, pull: null, unsent: some(commit('One')), sent: [] }, ['main', 'Everything is committed.', 'Commits 1', 'One Ann 2 min', 'This repository knows no server.']],
    ['there is no branch', { branch: null, push: null, pull: null, unsent: some(commit('One')), sent: [] }, ['no branch', 'Everything is committed.', 'On no server 1', 'One Ann 2 min \u2191', 'There is no branch here now, as in the middle of a rebase. So nothing can be sent or fetched.']],
    ['the server has just answered', { pull: { server: 'origin', isThere: true, saidAgoMs: 900 }, push: { server: 'origin', isThere: true, saidAgoMs: 900 }, sent: [] , coming: some(commit('Theirs')) }, ['main', 'Everything is committed.', 'Everything is sent to origin/main.', 'On the server origin/main, as it said just now', 'Theirs Ann 2 min \u2193']],
    ['the copy follows only some branches', { branch: 'fix', push: { server: 'origin', isThere: null, saidAgoMs: null }, pull: { server: 'origin', isThere: null, saidAgoMs: null }, unsent: some(commit('One')), sent: [] }, ['fix', 'Everything is committed.', 'Not sent to origin/fix, as far as this copy knows 1', 'One Ann 2 min \u2191', 'This copy follows only some branches of origin, so git does not write down what of this one lies there.']],
    ['the branch goes to an address', { servers: ['origin'], push: { server: 'https://example.com/fork.git', isThere: null, saidAgoMs: null }, pull: { server: 'https://example.com/fork.git', isThere: null, saidAgoMs: null }, unsent: some(commit('One')) }, ['main', 'Everything is committed.', 'On no server 1', 'One Ann 2 min \u2191', 'This branch goes to https://example.com/fork.git, which has no name here. Git does not write down what lies there.', 'On the server', 'First Ann 2 min']],
    ['nothing is committed yet', { push: { server: 'origin', isThere: false, saidAgoMs: null }, pull: null, sent: [] }, ['main', 'Everything is committed.']],
  ])('when %s it is said', async (_when, over, said) => {
    await git(folder({ history: history(over) }));
    expect(lines().slice(1)).toStrictEqual(said);
  });

  it('of long groups the beginning is seen, and the rest when somebody wants it. All that is not sent is seen at once', async () => {
    const changed = Array.from({ length: 12 }, (_, place) => ({ path: at(`f${place}.ts`), mark: 'new' as const }));
    await git(folder({ changed, changedInAll: 15, history: history({ unsent: { commits: many(12), inAll: 14 }, coming: { commits: [commit('Theirs')], inAll: 3 }, sent: many(13) }) }));
    const count = (selector: string): number => root().querySelectorAll(selector).length;
    expect([count('g-file-row'), count('g-commit')]).toStrictEqual([10, 12 + 1 + 10]);
    expect(lines().filter((line) => line.startsWith('and') || line.startsWith('Show'))).toStrictEqual(['Show all 12', 'and 2 older ones', 'and 2 more that are not here yet', 'Show 3 more']);
    await press('Show all 12');
    await press('Show 3 more');
    expect([count('g-file-row'), count('g-commit')]).toStrictEqual([12, 12 + 1 + 13]);
    expect(lines()).toContain('and 3 more');
  });

  it('git may refuse, Subversion has none, and what nobody keeps is not here', async () => {
    await git(folder({ trouble: 'fatal: index file corrupt' }), folder({ path: 'C:\\old', keeper: 'svn' }), folder({ path: 'C:\\plain', keeper: 'none' }), folder({ path: 'C:\\work\\api', why: 'opened' }));
    expect(lines()).toStrictEqual(['shop', 'fatal: index file corrupt', 'old']);
    await again(folder({ keeper: 'none' }));
    expect(lines()).toStrictEqual(['Neither git nor Subversion keeps these folders.']);
    globalThis.dispatchEvent(new Event('focus'));
    await tell('work', 'Gripterm does not answer.');
    expect(lines()).toStrictEqual(['Gripterm does not answer.']);
  });
});

describe('while the mouse is over them', () => {
  it('nothing moves, and above stands how much there is to see', async () => {
    const pointer = async (kind: string): Promise<void> => { find('g-git').dispatchEvent(new MouseEvent(kind, { bubbles: true })); await page.whenStable(); };
    await pointer('pointermove');
    // What somebody has been waiting for is not held back.
    await git(folder({ history: HISTORY }));
    expect(lines()).toContain('First Ann 2 min');
    await again(folder({ changed: [{ path: at('a.ts'), mark: 'new' }], changedInAll: 1, history: history({ unsent: some(commit('One')) }) }));
    expect([lines()[0], lines().includes('Not committed 1'), lines().includes('One Ann 2 min \u2191')]).toStrictEqual(['2 new', false, false]);
    await click('.fresh');
    expect([lines()[0], lines().includes('Not committed 1'), lines().includes('One Ann 2 min \u2191')]).toStrictEqual(['shop', true, true]);
    await pointer('pointermove');
    await again(folder({ history: HISTORY }));
    expect(lines()[0]).toBe('2 gone');
    await pointer('pointerleave');
    expect(lines()).toContain('Everything is sent to origin/main.');
    // Another terminal has other repositories, wherever the mouse is.
    await pointer('pointermove');
    await key('Digit2', ALT);
    await git(folder({ path: 'C:\\work\\api', history: HISTORY }));
    expect(lines()[0]).toBe('api');
  });
});

describe('a commit', () => {
  const FILES: readonly CommittedFile[] = [{ path: at('src/a.ts'), mark: 'changed', was: null }, { path: at('new.ts'), mark: 'moved', was: at('old.ts') }];
  const ID = 'One'.padEnd(40, '0');
  const LOCKED = 'A commit has left it like this. Nothing can be changed here.';
  const inside = (): readonly string[] => [...root().querySelectorAll('g-commit .files > *')].map(wordsIn);

  const withOne = async (): Promise<void> => { await git(folder({ history: history({ unsent: some(commit('One')) }) })); };

  it('shows which files it has changed when somebody presses it, and hides them again', async () => {
    await withOne();
    await press('One');
    expect([program.questions('commit'), inside()]).toStrictEqual([[{ kind: 'commit', folder: 'C:\\work\\shop', id: ID }], ['Looking\u2026']]);
    await tell('commit', { files: FILES, inAll: 9 });
    expect(inside()).toStrictEqual(['a.ts src M', 'new.ts R', 'and 7 more files']);
    // It is there again after a look at another list, and nobody asks once more.
    await press('Recent');
    await press('Git');
    expect(inside()).toHaveLength(3);
    await press('One');
    expect(inside()).toStrictEqual([]);
  });

  it('nobody waits for the files of one that was closed, and git may not know them', async () => {
    await withOne();
    await press('One');
    await press('One');
    await tell('commit', { files: FILES, inAll: 2 });
    expect(inside()).toStrictEqual([]);
    await press('One');
    await tell('commit', 'This copy of the repository does not have what was before this commit.');
    expect(inside()).toStrictEqual(['This copy of the repository does not have what was before this commit.']);
    await click('.commit', 'First');
    await tell('commit', { files: [], inAll: 0 });
    expect(inside()).toStrictEqual(['This copy of the repository does not have what was before this commit.', 'No file was changed in it.']);
  });

  it('a press on a file shows what it has changed there. Nobody can change that or put it back', async () => {
    await withOne();
    await press('One');
    await tell('commit', { files: FILES, inAll: 2 });
    await press('new.ts');
    expect(program.questions('change')).toStrictEqual([{ kind: 'change', folder: 'C:\\work\\shop', id: ID, path: at('new.ts'), was: at('old.ts') }]);
    expect(text('g-file-view')).toBe('new.ts One0000 One \u2922 \u2715 Reading\u2026');
    await tell('change', { file: textFile(at('new.ts'), 'one\ntwo\n', { locked: LOCKED }), picture: null, before: 'one\n2\n' });
    await appears('.cm-content');
    expect([find('.cm-content').getAttribute('contenteditable'), root().querySelectorAll('.cm-deletedChunk').length, root().querySelector('.cm-deletedChunk button')]).toStrictEqual(['true', 1, null]);
    expect(text('g-file-view footer')).toBe(LOCKED);
    expect(find('g-file-row button[aria-current=true]').dataset.path).toBe(at('new.ts'));
    // The same file in another list is the one that lies on the disk now, and that one is not open.
    await press('Recent');
    globalThis.dispatchEvent(new Event('focus'));
    await tell('work', { folders: [folder({ history: HISTORY })], recent: [recent('new.ts')], again: null });
    expect(find('g-recent-files g-file-row button').getAttribute('aria-current')).toBe('false');
    await press('Git');
    // It does not change any more, so nobody asks for it, and nothing is saved.
    const before = program.sent.length;
    vi.advanceTimersByTime(4000);
    await key('KeyS', { ctrlKey: true });
    expect([program.sent.slice(before).filter(({ kind }) => kind === 'question'), program.questions('file'), program.questions('before')]).toStrictEqual([[], [], []]);
  });

  it('its files can do what a file can in every list: have the whole width, and show their menu', async () => {
    await git(folder({ changed: [{ path: at('b.ts'), mark: 'changed' }], changedInAll: 1, history: history({ unsent: some(commit('One')) }) }));
    await press('One');
    await tell('commit', { files: FILES, inAll: 2 });
    for (const name of ['b.ts', 'a.ts']) {
      const row = find('g-git g-file-row button', name);
      row.click();
      row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await page.whenStable();
      expect(root().querySelector('g-files.wide')).not.toBeNull();
      row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 9, clientY: 9 }));
      await page.whenStable();
      expect(find('g-file-menu [role=menu]').getAttribute('aria-label')).toBe(name);
      await key('Escape');
      await click('g-file-view header button', '\u2922');
    }
  });

  it('why there is nothing to see of it', async () => {
    await withOne();
    await press('One');
    await tell('commit', { files: FILES, inAll: 2 });
    await press('a.ts');
    await tell('change', 'fatal: could not fetch 1a2b from promisor remote');
    expect(text('g-file-view')).toContain('fatal: could not fetch 1a2b from promisor remote');
  });
});

describe('a file that is not committed', () => {
  it('opens as everywhere. Of one that was deleted the text it had is shown', async () => {
    await git(folder({ changed: [{ path: at('a.ts'), mark: 'changed' }, { path: at('b.ts'), mark: 'gone' }, { path: at('c.png'), mark: 'gone' }], changedInAll: 3, history: HISTORY }));
    await press('a.ts');
    expect(program.questions('file')).toMatchObject([{ path: at('a.ts') }]);
    await press('b.ts');
    expect(program.questions('before').at(-1)).toStrictEqual({ kind: 'before', path: at('b.ts'), letters: null });
    await tell('before', { text: 'the old text\n' });
    await appears('.cm-content', 'the old text');
    expect([text('g-file-view header'), text('g-file-view footer')]).toStrictEqual(['b.ts deleted since the last commit \u2922 \u2715', 'This file was deleted. This is how the last commit has it.']);
    await press('c.png');
    await tell('before', { text: null });
    expect(text('g-file-view')).toContain('It was no text, so it cannot be shown here.');
  });
});
