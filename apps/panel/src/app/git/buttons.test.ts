import type { Errand, History, WorkFolder } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HISTORY, commit, git, history, some } from '../testing/commits';
import { SHOP, at, folder } from '../testing/files';
import { click, shown, tell, text, wordsIn } from '../testing/files-page';
import { find, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1)]);
  await shown();
  await tell('work', { folders: [folder()], recent: [], again: null });
  await press('Git');
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const THREE = history({ unsent: some(commit('One'), commit('Two'), commit('Three')) });
const NEW = { server: 'origin', isThere: false, saidAgoMs: null };
const buttons = (): readonly HTMLButtonElement[] => [...root().querySelectorAll<HTMLButtonElement>('g-repository-bar button')];
const named = (): readonly string[] => buttons().map(wordsIn);
const errand = (over: Partial<Errand> = {}): Errand => ({ folder: SHOP, what: 'push', state: 'runs', words: '', ...over });
const goes = async (...errands: readonly Errand[]): Promise<void> => { program.say({ kind: 'errands', errands }); await page.whenStable(); };
const choose = async (name: string, server: string): Promise<void> => {
  const select = find(`select[name=${name}]`) as HTMLSelectElement;
  select.value = server;
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await page.whenStable();
};
const lastWork = (): unknown => program.questions('work').at(-1);

describe('what can be done with a repository', () => {
  it.each<[string, Partial<WorkFolder>, readonly string[]]>([
    ['everything is on the server', { history: HISTORY }, ['Check now', 'Pull']],
    ['there is something on both sides', { history: { ...THREE, coming: { commits: [commit('Theirs')], inAll: 2 } }, tool: 'TortoiseGit' }, ['Check now', 'Pull 2', 'Push 3 to origin/main', 'TortoiseGit']],
    ['some of it lies on another server', { history: { ...THREE, elsewhere: 200 } }, ['Check now', 'Pull', 'Push 3 + 200 to origin/main']],
    ['all of it lies on another server', { history: history({ elsewhere: 2 }) }, ['Check now', 'Pull', 'Push 0 + 2 to origin/main']],
    ['the branch is new to the server', { history: { ...THREE, branch: 'fix/limit', push: NEW, pull: NEW } }, ['Check now', 'Push 3 to origin/fix/limit, new']],
    ['a new branch has nothing of its own yet', { history: history({ branch: 'fix', push: NEW, pull: NEW }) }, ['Check now', 'Push to origin/fix, new']],
    ['nobody knows whether the server has it', { history: { ...THREE, push: { ...NEW, isThere: null }, pull: { ...NEW, isThere: null } } }, ['Check now', 'Pull', 'Push 3 to origin/main']],
    ['nothing is committed yet', { head: null, history: history({ push: NEW }) }, ['Check now', 'Pull']],
    ['nothing is here yet, and nobody has asked the server', { head: null, history: history({ push: NEW, pull: NEW, sent: [] }) }, ['Check now']],
    ['there is no server', { history: history({ servers: [], push: null, pull: null }), tool: 'TortoiseGit' }, ['TortoiseGit']],
    ['there is no branch', { history: history({ branch: null, push: null, pull: null }) }, []],
    ['the branch goes to an address', { history: history({ push: { ...NEW, server: 'https://example.com/a.git' }, pull: null }) }, []],
    ['Subversion keeps it', { keeper: 'svn', history: null, tool: 'TortoiseSVN' }, ['TortoiseSVN']],
  ])('when %s', async (_when, over, names) => {
    await git(folder(over));
    expect(named()).toStrictEqual(names);
  });

  it('a press says what the person has seen, and for which servers', async () => {
    await git(folder({ history: { ...THREE, servers: ['origin', 'mine'], push: { server: 'mine', isThere: true, head: '5e5e', saidAgoMs: 1 } } }));
    const asked = { kind: 'errand', folder: SHOP, branch: 'main', head: '1a2b' };
    for (const words of ['Check now', 'Pull', 'Push 3 to mine/main']) await click('g-repository-bar button', words);
    expect(program.questions('errand')).toStrictEqual([{ ...asked, what: 'check', servers: ['origin', 'mine'], theirs: null }, { ...asked, what: 'pull', servers: ['origin'], theirs: null }, { ...asked, what: 'push', servers: ['mine'], theirs: '5e5e' }]);
  });

  it.each([['new to the server', NEW, ''], ['one of which nobody knows where it arrives', { ...NEW, isThere: true }, null], ['one this copy does not follow', { ...NEW, isThere: null }, null]])('a push of a branch that is %s says so', async (_what, push, theirs) => {
    await git(folder({ history: { ...THREE, push } }));
    await click('g-repository-bar button.main');
    expect(program.questions('errand')).toMatchObject([{ what: 'push', theirs }]);
  });

  it('with several servers the person says where it goes and where it comes from', async () => {
    await git(folder({ history: { ...THREE, servers: ['origin', 'mine'] } }));
    await choose('push', 'mine');
    expect(program.questions('server')).toStrictEqual([{ kind: 'server', folder: SHOP, branch: 'main', way: 'push', server: 'mine' }]);
    await tell('server', {});
    expect(lastWork()).toMatchObject({ touched: SHOP });
    await git(folder({ history: { ...THREE, servers: ['origin', 'mine'], push: { server: 'mine', isThere: false, saidAgoMs: null } } }));
    expect([named(), (find('select[name=push]') as HTMLSelectElement).value]).toStrictEqual([['Check now', 'Pull', 'Push 3 to mine/main, new'], 'mine']);
    await choose('pull', 'mine');
    expect(program.questions('server').at(-1)).toMatchObject({ way: 'pull', server: 'mine' });
    // That one does not have the branch, and the way back stays open.
    await tell('server', {});
    await git(folder({ history: { ...THREE, servers: ['origin', 'mine'], pull: { ...NEW, server: 'mine' } } }));
    expect([named(), (find('select[name=pull]') as HTMLSelectElement).value]).toStrictEqual([['Check now', 'Push 3 to origin/main'], 'mine']);
  });

  it('the program of the person shows more, or it says why not', async () => {
    await git(folder({ history: HISTORY, tool: 'TortoiseGit' }));
    await press('TortoiseGit');
    expect(program.questions('tool')).toStrictEqual([{ kind: 'tool', folder: SHOP }]);
    await tell('tool', 'It is broken.');
    expect(text('g-repository-bar > [role=alert]')).toBe('It is broken.');
    await click('g-repository-bar button', 'Check now');
    expect(root().querySelector('g-repository-bar > [role=alert]')).toBeNull();
  });
});

describe('while something is under way', () => {
  it('everybody hears how it goes, everything else waits for it, and it can be stopped', async () => {
    await git(folder({ history: THREE }));
    await goes(errand());
    expect([text('.errand'), text('header .settings:nth-last-of-type(2)')]).toStrictEqual(['Push: begins\u2026 Cancel', 'Files Push\u2026 Alt+F']);
    // Another terminal may have the same folder in other letters.
    await goes(errand({ folder: SHOP.toUpperCase(), words: 'Writing objects: 30%' }));
    expect([text('.errand p'), buttons().map(({ disabled }) => disabled)]).toStrictEqual(['Push: Writing objects: 30%', [true, true, true, false]]);
    await press('Cancel');
    expect(program.questions('cancel')).toStrictEqual([{ kind: 'cancel', folder: SHOP }]);
    await tell('cancel', 'The files are being changed now, and that goes to its end.');
    expect(text('g-repository-bar > [role=alert]')).toContain('goes to its end');
  });

  it('the person may be asked something in another window, and that is seen when the files are closed too', async () => {
    await git(folder({ history: THREE }));
    await goes(errand({ folder: 'C:\\work\\api', what: 'check' }), errand({ state: 'waits', words: 'Connecting' }));
    expect(find('.errand p').textContent).toBe('Push: Connecting\nNothing was heard for a while. It may wait for the server, or for you in another window.');
    await shown(false);
    expect(text('header .busy')).toBe('Push waits');
  });

  it('the window does not close over it', async () => {
    const leaves = (): boolean => { const event = new Event('beforeunload', { cancelable: true }); globalThis.dispatchEvent(event); return !event.defaultPrevented; };
    await goes(errand());
    expect(leaves()).toBe(false);
    await goes(errand({ state: 'done', words: 'It is there.' }));
    expect(leaves()).toBe(true);
  });
});

describe('when it is over', () => {
  it('its words stay until somebody takes them away, and what has come of it is seen wherever the mouse is', async () => {
    await git(folder({ history: THREE }));
    find('g-git').dispatchEvent(new MouseEvent('pointermove', { bubbles: true }));
    await goes(errand());
    await goes(errand({ state: 'done', words: 'Everything up to 1a2b is on origin/main now.' }));
    expect(lastWork()).toMatchObject({ touched: SHOP });
    await git(folder({ history: HISTORY }));
    expect([named(), text('g-git')]).toStrictEqual([['Check now', 'Pull', '\u2715'], expect.stringContaining('Everything is sent to origin/main.')]);
    expect(find('.errand').getAttribute('role')).toBe('status');
    // From now on nothing moves again while the mouse is there.
    globalThis.dispatchEvent(new Event('focus'));
    await git(folder({ history: THREE }));
    expect([named(), text('.fresh')]).toStrictEqual([['Check now', 'Pull', '\u2715'], '3 new']);
    await click('[aria-label="Take these words away"]');
    expect(program.questions('cancel')).toHaveLength(1);
  });

  it('a refusal is told in the words of git, and the page that is loaded again finds it', async () => {
    await goes(errand({ state: 'failed', words: 'the tests are red\nerror: failed to push some refs' }));
    await git(folder({ history: THREE }));
    expect([find('.errand p').textContent, find('.errand').getAttribute('role'), root().querySelector('header .busy')]).toStrictEqual(['the tests are red\nerror: failed to push some refs', 'alert', null]);
  });

  it('while an agent works there Pull wants to hear it once more', async () => {
    await git(folder({ history: history({ coming: some(commit('Theirs')) }) }));
    await goes(errand({ what: 'pull', state: 'asks', words: '1 commit can come, but an agent works in this folder now.' }));
    expect([named(), text('header .busy')]).toStrictEqual([['Check now', 'Pull 1', 'Pull all the same', 'Not now'], 'Pull waits']);
    await press('Pull all the same');
    expect(program.questions('sure')).toStrictEqual([{ kind: 'sure', folder: SHOP }]);
    await press('Not now');
    expect(program.questions('cancel')).toHaveLength(1);
  });

  it('of a folder nobody shows now it goes on, and nothing breaks', async () => {
    const other: History = history();
    await git(folder({ path: at('inner'), history: other }));
    await goes(errand());
    await goes(errand({ state: 'done' }));
    expect(root().querySelector('.errand')).toBeNull();
  });
});
