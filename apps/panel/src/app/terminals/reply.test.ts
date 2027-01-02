import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { appears, click, isText, opened, shown, tell, text, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const HERE = { machine: 'home', number: 1 };
const ASKS = { kind: 'waiting', about: null } as const;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await withFiles(recent('a.ts'), recent('my notes.md'));
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const field = (): HTMLInputElement => find('g-reply input') as HTMLInputElement;
const isWide = (): boolean => root().querySelector('g-files.wide') !== null;
const wide = async (): Promise<void> => {
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  await key('KeyK', ALT);
};
const answered = async (refused: string | null = null): Promise<void> => {
  program.answer(refused);
  await new Promise((resolve) => { setTimeout(resolve); });
  await page.whenStable();
};
/** Moves something from one place to another with the mouse. Tells whether it was taken there. */
async function drag(from: string, name: string, to: string): Promise<boolean> {
  const given = new Map<string, string>();
  // The pretend browser has nothing of that.
  const dataTransfer = { dropEffect: 'copy', effectAllowed: 'all', get types() { return [...given.keys()]; }, setData: (kind: string, value: string) => { given.set(kind, value); }, getData: (kind: string) => given.get(kind) ?? '' };
  const say = (kind: string, where: HTMLElement): void => { where.dispatchEvent(Object.assign(new MouseEvent(kind, { bubbles: true, cancelable: true }), { dataTransfer })); };
  say('dragstart', find(from, name));
  say('dragover', find(to));
  const isTaken = dataTransfer.dropEffect !== 'none';
  if (isTaken) say('drop', find(to));
  await page.whenStable();
  return isTaken;
}

describe('the whole width', () => {
  it('a file takes it and gives it back with a key, a button or two clicks on its name, and the terminal stays under it as it is', async () => {
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    const rooms = program.sent.filter(({ kind }) => kind === 'room').length;
    for (const turn of [async () => await key('KeyK', ALT), async () => { await click('[aria-label="The whole width"]'); }, async () => { find('g-file-view h3').dispatchEvent(new MouseEvent('dblclick')); await page.whenStable(); }]) {
      await turn();
      expect([isWide(), find('.terminal').hasAttribute('inert')]).toStrictEqual([true, true]);
      await turn();
      expect([isWide(), find('.terminal').hasAttribute('inert')]).toStrictEqual([false, false]);
    }
    find('g-file-row button', 'my notes.md').dispatchEvent(new MouseEvent('dblclick'));
    await page.whenStable();
    expect([isWide(), program.sent.filter(({ kind }) => kind === 'room').length]).toStrictEqual([true, rooms]);
  });

  it('when there is no file the key opens the list', async () => {
    await shown(false);
    await key('KeyK', ALT);
    expect([program.sent.find(({ kind }) => kind === 'arrange'), isWide()]).toMatchObject([{ files: { open: true } }, false]);
  });

  it('the line to write to the agent has the place of the terminal: F6 goes round, and Escape leaves the list for it and then the file', async () => {
    await key('KeyJ', ALT);
    await wide();
    expect(document.activeElement).toBe(field());
    await key('F6');
    expect(document.activeElement?.textContent).toContain('a.ts');
    await key('Escape');
    expect(document.activeElement).toBe(field());
    for (const place of ['a.ts', 'one']) { await key('F6'); expect(document.activeElement?.textContent).toContain(place); }
    await key('F6');
    expect(document.activeElement).toBe(field());
    await key('Escape');
    expect([root().querySelector('g-file-view'), isWide(), inTheTerminal()]).toStrictEqual([null, false, true]);
  });

  it('the list is there when somebody wants it', async () => {
    await wide();
    const isListed = (): boolean => find('g-files').classList.contains('listed');
    expect(isListed()).toBe(false);
    await click('[role=tab]', 'All files');
    expect(isListed()).toBe(true);
    await click('nav button', 'Hide the list');
    expect(isListed()).toBe(false);
  });

  it('every terminal remembers its own, and one that asks is shown', async () => {
    await wide();
    await lay([terminal(1), terminal(2, ASKS)]);
    await key('KeyJ', ALT);
    expect([inFront(), isWide()]).toStrictEqual(['task 2', false]);
    await key('Digit1', ALT);
    expect([inFront(), isWide(), document.activeElement === field()]).toStrictEqual(['task 1', true, true]);
    await lay([terminal(1, ASKS), terminal(2)]);
    expect([isWide(), text('g-reply .calls')]).toStrictEqual([true, 'waits for you · now task 1']);
    await lay([marked(1, 'asks'), terminal(2)]);
    expect(text('g-reply .calls')).toBe('asks you · now task 1');
    await press('task 1');
    expect([isWide(), root().querySelector('g-file-view') === null, inTheTerminal()]).toStrictEqual([false, false, true]);
    await lay([terminal(1), terminal(2)]);
    expect(isWide()).toBe(false);
  });

  it('steps aside for a form and for a name, and comes back', async () => {
    await wide();
    await key('KeyE', ALT);
    expect(isWide()).toBe(false);
    await key('Escape');
    expect([isWide(), document.activeElement === field()]).toStrictEqual([true, true]);
    await click('g-reply button', 'Show the terminal');
    expect([isWide(), inTheTerminal()]).toStrictEqual([false, true]);
  });
});

describe('words for the agent', () => {
  const say = async (words: string): Promise<void> => { await write('reply', words); await send(); };

  it('are sent once, and the line is empty when they have left', async () => {
    await wide();
    await say('  go on ');
    find('g-reply form').dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
    await page.whenStable();
    expect([program.deeds, field().readOnly]).toStrictEqual([[{ kind: 'put', terminal: HERE, text: 'go on', send: true, waits: 'file' }], true]);
    await answered();
    expect([field().value, field().readOnly]).toStrictEqual(['', false]);
    await send();
    expect(program.deeds).toHaveLength(1);
  });

  it('a path that comes while they are on their way stays, and nothing is sent twice', async () => {
    await wide();
    await say('go on');
    await key('KeyI', ALT);
    expect([field().value, field().readOnly]).toStrictEqual([`go on ${at('a.ts')}`, true]);
    await send();
    expect(program.deeds).toHaveLength(1);
    await answered();
    expect([field().value, field().readOnly]).toStrictEqual([at('a.ts'), false]);
  });

  it('that were refused stay with the reason, for this terminal, and the window does not close over them', async () => {
    await wide();
    await say('go on');
    await answered('The agent is still working. Send it when its turn is over.');
    expect([field().value, text('g-reply [role=alert]')]).toStrictEqual(['go on', 'The agent is still working. Send it when its turn is over.']);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    await press('task 2');
    await press('task 1');
    expect(field().value).toBe('go on');
    await write('reply', 'go on!');
    expect(root().querySelector('g-reply [role=alert]')).toBeNull();
    await write('reply', '');
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });
});

describe('words that wait for the agent', () => {
  const waiting = (waitsFor: 'asked' | 'its-turn' | null, words = 'go on'): TerminalView => terminal(1, { kind: 'working' }, { toSend: { words, of: 'file', waitsFor } });
  const line = (): readonly unknown[] => [field().value, field().readOnly, [...root().querySelectorAll('g-reply form button')].map((one) => one.textContent.trim()), root().querySelector('g-reply [role=status]')?.textContent ?? null];

  it('stand in the line, and what has to come first below it. The window does not close over them, and a path has to wait', async () => {
    await wide();
    await write('reply', 'go on');
    await send();
    await lay([waiting('its-turn'), terminal(2)]);
    await answered();
    expect(line()).toStrictEqual(['go on', true, ['Take it back'], 'It hears this when its turn is over.']);
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(false);
    await key('KeyI', ALT);
    expect([text('.notice'), field().value]).toStrictEqual(['Your last words still wait. Take them back first.', 'go on']);
    await send();
    expect(program.deeds).toHaveLength(1);
    await lay([terminal(1), terminal(2)]);
    expect(line()).toStrictEqual(['', false, ['Send Enter'], null]);
  });

  it('go when the person says so, and can be taken back and changed', async () => {
    await wide();
    await lay([waiting('asked'), terminal(2)]);
    expect(line()).toStrictEqual(['go on', true, ['Send now Enter', 'Take it back'], 'It has asked something. Send this now?']);
    await send();
    await answered();
    expect([program.deeds, field().value]).toStrictEqual([[{ kind: 'send-words-now', terminal: HERE }], 'go on']);
    await send();
    await answered('These words are on their way to the agent already.');
    expect(text('g-reply [role=alert]')).toBe('These words are on their way to the agent already.');
    await click('g-reply button', 'Take it back');
    await lay([terminal(1), terminal(2)]);
    await answered();
    expect([program.deeds.at(-1), line(), document.activeElement === field()]).toStrictEqual([{ kind: 'take-words-back', terminal: HERE }, ['go on', false, ['Send Enter'], null], true]);
  });
});

describe('the path of a file for the agent', () => {
  const put = (): unknown => program.deeds.at(-1);

  it('goes into its line with a key: the one the keyboard is at, or the one that is open. It is quoted when it has a space', async () => {
    await key('KeyI', ALT);
    expect([program.deeds, text('.notice')]).toStrictEqual([[], 'Which file? Open one, or go to it in the list of files.']);
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    find('g-file-row button', 'my notes.md').focus();
    await key('KeyI', ALT);
    expect(put()).toStrictEqual({ kind: 'put', terminal: HERE, text: `"${at('my notes.md')}"`, send: false });
    await answered();
    expect(inTheTerminal()).toBe(true);
    await key('KeyI', ALT);
    expect(put()).toMatchObject({ text: at('a.ts') });
  });

  it('is not put there when the agent asks. The person hears why, and stays where they are', async () => {
    find('g-file-row button', 'a.ts').focus();
    await key('KeyI', ALT);
    await answered('The agent asks something. Answer it in its terminal first.');
    expect([text('.notice'), document.activeElement?.textContent.includes('a.ts')]).toStrictEqual(['The agent asks something. Answer it in its terminal first.', true]);
    // Whoever writes on just then has not read it yet.
    const goOn = async (): Promise<Element | null> => { document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); await page.whenStable(); return root().querySelector('.notice'); };
    expect(await goOn()).not.toBeNull();
    vi.advanceTimersByTime(3000);
    expect(await goOn()).toBeNull();
  });

  it('beside a file in the whole width it goes to the words that are begun', async () => {
    await wide();
    await write('reply', 'look at');
    await key('KeyI', ALT);
    expect([field().value, program.deeds]).toStrictEqual([`look at ${at('a.ts')}`, []]);
    expect(await drag('g-file-row', 'my notes.md', 'g-reply')).toBe(true);
    expect([field().value, document.activeElement === field()]).toStrictEqual([`look at ${at('a.ts')} "${at('my notes.md')}"`, true]);
  });

  it('comes from the menu too', async () => {
    find('g-file-row button', 'a.ts').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    await page.whenStable();
    await click('g-file-menu button', 'Put the path into the terminal');
    expect(put()).toStrictEqual({ kind: 'put', terminal: HERE, text: at('a.ts'), send: false });
  });

  it('is dragged into the terminal from every list, and nowhere else', async () => {
    expect([await drag('g-file-row', 'a.ts', 'main'), put()]).toStrictEqual([true, { kind: 'put', terminal: HERE, text: at('a.ts'), send: false }]);
    expect(await drag('g-file-row', 'a.ts', 'g-works-in')).toBe(false);
    await click('[role=tab]', 'All files');
    await tell('folders', { folders: [{ path: at('').replace(/\\$/u, ''), entries: [{ name: 'src', isFolder: true, isIgnored: false, isRepository: false }], inAll: 1, trouble: null }] });
    expect([await drag('g-all-files li', 'src', 'main'), put()]).toMatchObject([true, { text: at('src') }]);
    expect(program.deeds).toHaveLength(2);
  });
});

it('a file that is opened from another one has the keyboard, so Escape leaves it', async () => {
  await press('my notes.md');
  await isText(textFile(at('my notes.md'), '[the code](a.ts)'));
  await tell('before', { text: null });
  await click('.modes button', 'Read');
  await appears('g-document .link');
  await click('g-document .link');
  await tell('find', { files: [[at('a.ts')]] });
  await isText(textFile(at('a.ts'), 'one'));
  await tell('before', { text: null });
  await appears('.cm-content');
  expect(document.activeElement?.className).toContain('cm-content');
});
