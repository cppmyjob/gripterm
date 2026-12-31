import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyDown } from './testing/keys';
import { inTheTerminal, rowsIn } from './testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send, write } from './testing/open-page';
import { PATIENTLY } from './testing/patience';
import { terminal } from './testing/pretend-connection';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });

describe('the list', () => {
  it('tells who does what and for how long', async () => {
    await lay([terminal(1, { kind: 'working' }, { name: 'shop', forMs: 180_000 }), terminal(2, { kind: 'waiting', about: 'permission prompt' }, { agent: 'second' })]);
    expect(rowsIn(root())).toStrictEqual(['1 shop First Agent working 3 min', '2 task 2 Second Agent waits for you: permission prompt now']);
  });

  it('an agent with a mark of its own is shown by that. Its name is there for whoever points at it or cannot see it, and above its terminal', async () => {
    const mark = { letters: 'FA', ground: '#102030', ink: '#c0d0e0' };
    await lay([terminal(1), terminal(2, { kind: 'idle' }, { agent: 'second' })], { agents: [{ kind: 'first', title: 'First Agent', mark, found: true }, { kind: 'second', title: 'Second Agent', found: true }] });
    expect(rowsIn(root())).toStrictEqual(['1 task 1 FA free now', '2 task 2 Second Agent free now']);
    const shown = find('g-terminal-list .agent', 'FA');
    expect([shown.title, shown.role, shown.ariaLabel, shown.style.background, shown.style.color]).toStrictEqual(['First Agent', 'img', 'First Agent', 'rgb(16, 32, 48)', 'rgb(192, 208, 224)']);
    expect(find('g-terminal-head').textContent).toContain('First Agent');
  });

  it('a click brings a terminal to the front, and what is typed goes there', async () => {
    await lay([terminal(1), terminal(2)]);
    expect([inFront(), inTheTerminal()]).toStrictEqual(['task 1', true]);
    await press('task 2');
    expect([inFront(), inTheTerminal()]).toStrictEqual(['task 2', true]);
    expect(find('[aria-current=true]').textContent).toContain('task 2');
    await press('task 2');
    expect(inTheTerminal()).toBe(true);
  });

  it('those who wait are counted above it and in the title, and a press goes to them', async () => {
    await lay([terminal(1), terminal(2, { kind: 'waiting', about: null }), terminal(3, { kind: 'waiting', about: null })]);
    expect(document.title).toBe('(2) Gripterm');
    await press('2 wait for you');
    expect(inFront()).toBe('task 2');
    await lay([terminal(1), terminal(2, { kind: 'waiting', about: null })]);
    expect(find('header').textContent).toContain('1 waits for you');
    await lay([terminal(1)]);
    expect([document.title, find('header').textContent.includes('for you')]).toStrictEqual(['Gripterm', false]);
  });
});

describe('keys', () => {
  it('move between terminals and never reach an agent', async () => {
    await lay([terminal(1), terminal(2), terminal(3, { kind: 'waiting', about: null })]);
    const second = await key('Digit2', ALT);
    expect([inFront(), second.defaultPrevented]).toStrictEqual(['task 2', true]);
    await key('KeyJ', ALT);
    expect(inFront()).toBe('task 3');
    expect(program.deeds).toStrictEqual([]);
  });

  it('what is typed right after another terminal was chosen goes there, before the page has drawn anything', async () => {
    await lay([terminal(1), terminal(2)]);
    document.activeElement?.dispatchEvent(keyDown('Digit2', ALT));
    document.activeElement?.dispatchEvent(keyDown('KeyA'));
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: at(2), text: 'a' }]);
    await page.whenStable();
  });

  it('what a key has changed is there before the next key comes', async () => {
    await lay([terminal(1), terminal(2)]);
    const pressed = (code: string, held: KeyboardEventInit = {}): string => {
      document.activeElement?.dispatchEvent(keyDown(code, held));
      return (document.activeElement as HTMLInputElement).name;
    };
    expect([pressed('KeyE', ALT), pressed('Escape'), pressed('KeyN', ALT)]).toStrictEqual(['title', '', 'name']);
    find('button', 'Cancel').click();
    expect(inTheTerminal()).toBe(true);
    await page.whenStable();
  });

  it('a key that is held down acts once', async () => {
    await lay([terminal(1), terminal(2)]);
    await key('KeyX', { ...ALT, repeat: true });
    expect(program.deeds).toStrictEqual([]);
  });

  it('at the bottom those give way that stand on their buttons too, when there is little room', async () => {
    await lay([terminal(1)]);
    expect([...root().querySelectorAll('footer .also-above')].map((one) => one.textContent.trim())).toStrictEqual(['Alt+A board', 'Alt+F files', 'Alt+N new', 'Ctrl+, settings']);
  });

  it('that would close the window go to the agent and not to the browser', async () => {
    await lay([terminal(1)]);
    const event = await key('KeyW', { ctrlKey: true });
    expect(event.defaultPrevented).toBe(true);
    expect(program.deeds).toStrictEqual([{ kind: 'type', terminal: at(1), text: '\u0017' }]);
  });
});

describe('a new terminal', () => {
  it('needs a name, an agent and a folder, and two of them are there already', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    expect((document.activeElement as HTMLInputElement).name).toBe('name');
    await write('name', 'report');
    find('label', 'Second Agent').click();
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: 'report', agent: 'second', folder: 'C:\\work\\1' }]);
    program.answer(null, 2);
    await lay([terminal(1), terminal(2, { kind: 'starting' }, { name: 'report' })]);
    expect([inFront(), root().querySelector('form'), inTheTerminal()]).toStrictEqual(['report', null, true]);
  });

  it('begins where the one in front works: whoever wants another one mostly wants it there', async () => {
    await lay([]);
    expect((find('input[name=folder]') as HTMLInputElement).value).toBe('C:\\work');
    await lay([terminal(1), terminal(2)]);
    await key('Digit2', ALT);
    await key('KeyN', ALT);
    expect((find('input[name=folder]') as HTMLInputElement).value).toBe('C:\\work\\2');
  });

  it('the reason why not stays with the form', async () => {
    await lay([terminal(1)]);
    await press('New terminal');
    await write('folder', 'C:\\nowhere');
    await send();
    program.answer('There is no folder "C:\\nowhere".');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('There is no folder "C:\\nowhere".'); }, PATIENTLY);
  });

  it('Escape leads back to the terminal, and so does going to another one', async () => {
    await lay([terminal(1), terminal(2)]);
    await key('KeyN', ALT);
    await key('Escape');
    expect([root().querySelector('form'), inTheTerminal()]).toStrictEqual([null, true]);
    await key('KeyN', ALT);
    await press('Cancel');
    expect([root().querySelector('form'), inTheTerminal()]).toStrictEqual([null, true]);
    await key('KeyN', ALT);
    await key('Digit2', ALT);
    expect([root().querySelector('form'), inFront()]).toStrictEqual([null, 'task 2']);
  });

  it('is offered at once when there is none, and there is nothing to go back to', async () => {
    await lay([]);
    expect(find('form').textContent).not.toContain('Cancel');
    await key('KeyX', ALT);
    await key('KeyE', ALT);
    expect(program.deeds).toStrictEqual([]);
  });

  it('the first one takes the place of the form, and nobody complains', async () => {
    const complained = vi.spyOn(console, 'warn');
    await lay([]);
    await send();
    await lay([terminal(1, { kind: 'starting' })]);
    program.answer(null, 1);
    await vi.waitFor(() => { expect(inFront()).toBe('task 1'); }, PATIENTLY);
    await page.whenStable();
    expect(complained).not.toHaveBeenCalled();
  });

  it('an agent that is not on this computer cannot be taken', async () => {
    await lay([], { agents: [{ kind: 'first', title: 'First Agent', found: false }, { kind: 'second', title: 'Second Agent', found: true }] });
    expect(find('label', 'First Agent').textContent).toContain('not on this computer');
    await send();
    expect(program.deeds).toMatchObject([{ agent: 'second' }]);
  });

  it('without a single agent the person hears why nothing can be started', async () => {
    await lay([], { agents: [{ kind: 'first', title: 'First Agent', found: false }] });
    expect(find('form').textContent).toContain('None of these agents is on this computer');
    await send();
    expect(program.deeds).toStrictEqual([]);
  });
});

describe('a name', () => {
  it('is changed in its place', async () => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await key('KeyE', ALT);
    expect((document.activeElement as HTMLInputElement).value).toBe('old');
    await write('title', '  new  ');
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'rename', terminal: at(1), name: 'new' }]);
    expect(inTheTerminal()).toBe(true);
  });

  /** What stands in the head of the terminal is where it is written. */
  const pressTheName = async (): Promise<void> => {
    find('g-terminal-head h1 button', 'old').click();
    await page.whenStable();
  };

  it('is written where it stands after a press on it, and the rest of the head stays', async () => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await pressTheName();
    expect((document.activeElement as HTMLInputElement).value).toBe('old');
    expect(find('g-terminal-head').textContent).toContain('First Agent');
    expect([...root().querySelectorAll('g-terminal-head button')].map((button) => button.textContent.trim())).toStrictEqual(['Close']);
  });

  it('begins with the one it has now, also when another one was written before', async () => {
    const field = (): string => (document.activeElement as HTMLInputElement).value;
    await lay([terminal(1, { kind: 'idle' }, { name: 'first' }), terminal(2, { kind: 'idle' }, { name: 'second' })]);
    await key('KeyE', ALT);
    const names = [field()];
    await send();
    await key('Digit2', ALT);
    await key('KeyE', ALT);
    names.push(field());
    await key('Escape');
    await lay([terminal(1), terminal(2, { kind: 'idle' }, { name: 'third' })]);
    await key('KeyE', ALT);
    expect([...names, field()]).toStrictEqual(['first', 'second', 'third']);
  });

  it.each([['Escape', 'other', 0], ['nothing at all', '  ', 0], ['Enter on the one that stands there: that is their word now', 'old', 1]])('is the word of the person or stays as it was, after %s', async (how, text, deeds) => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await pressTheName();
    await write('title', text);
    await (how === 'Escape' ? key('Escape') : send());
    expect([program.deeds, inTheTerminal()]).toStrictEqual([deeds === 0 ? [] : [{ kind: 'rename', terminal: at(1), name: 'old' }], true]);
  });

  it('is kept when the person goes away from it without a word', async () => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await pressTheName();
    await write('title', 'new');
    find('input[name=title]').dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await page.whenStable();
    expect(program.deeds).toStrictEqual([{ kind: 'rename', terminal: at(1), name: 'new' }]);
  });
});

describe('a terminal whose program has ended', () => {
  it('because the person did not trust the folder is closed with Enter, or asks again', async () => {
    await lay([terminal(1, { kind: 'stopped', code: 1, why: null, isRefused: true })]);
    expect([[...root().querySelectorAll('g-stopped-bar button')].map((button) => button.textContent.trim()), find('g-stopped-bar p').textContent, document.activeElement?.textContent.trim()]).toStrictEqual([['Close', 'Ask again'], 'The agent has not started.', 'Close']);
    await press('Ask again');
    find('g-stopped-bar button', 'Close').click();
    expect(program.deeds).toStrictEqual([{ kind: 'restart', terminal: at(1), fresh: false }, { kind: 'let-go', terminal: at(1) }]);
  });

  it('takes the keyboard only when the person has paused: the rest of their sentence presses nothing there, and does not go to somebody else', async () => {
    const REFUSED = { kind: 'stopped', code: null, why: 'The keeper of this terminal has fallen.', isRefused: true } as const;
    await lay([terminal(1, { kind: 'starting' }), terminal(2)]);
    await key('KeyA');
    await lay([terminal(1, REFUSED), terminal(2)]);
    expect([inTheTerminal(), find('g-stopped-bar p').textContent]).toStrictEqual([true, 'The keeper of this terminal has fallen.']);
    vi.advanceTimersByTime(1000);
    await vi.waitFor(() => { expect(document.activeElement?.textContent.trim()).toBe('Close'); }, PATIENTLY);
    expect([(await key('Space', { key: ' ' })).defaultPrevented, (await key('Enter', { key: 'Enter' })).defaultPrevented]).toStrictEqual([true, false]);
  });

  it('says why and offers what can be done, and Enter goes on', async () => {
    await lay([terminal(1, { kind: 'stopped', code: null, why: 'There is no folder "C:\\gone".' })]);
    expect(find('g-stopped-bar').textContent).toContain('There is no folder "C:\\gone".');
    expect(document.activeElement?.textContent).toContain('Go on');
    await press('Go on');
    await press('Start over');
    find('g-stopped-bar button', 'Close').click();
    expect(program.deeds).toStrictEqual([
      { kind: 'restart', terminal: at(1), fresh: false }, { kind: 'restart', terminal: at(1), fresh: true }, { kind: 'let-go', terminal: at(1) },
    ]);
    await lay([terminal(1, { kind: 'starting' })]);
    expect(inTheTerminal()).toBe(true);
  });

  it('says its code when it did not end well', async () => {
    await lay([terminal(1, { kind: 'stopped', code: 3, why: null })]);
    expect(find('g-stopped-bar').textContent).toContain('ended with code 3');
  });

  it('does not take a person away from a form', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await lay([terminal(1, { kind: 'stopped', code: 0, why: null })]);
    expect((document.activeElement as HTMLInputElement).name).toBe('name');
  });
});

describe('the window', () => {
  it('takes no files: the browser would open them in a window of its own, and this one would not be the last', async () => {
    await lay([terminal(1)]);
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    find('g-screen-view').dispatchEvent(over);
    find('g-screen-view').dispatchEvent(drop);
    expect([over.defaultPrevented, drop.defaultPrevented]).toStrictEqual([true, true]);
  });

  const leaving = (): boolean => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('asks before it closes when somebody is in the middle of something', async () => {
    await lay([terminal(1), terminal(2, { kind: 'stopped', code: 0, why: null })]);
    expect(leaving()).toBe(false);
    await lay([terminal(1), terminal(2, { kind: 'working' })]);
    expect(leaving()).toBe(true);
    page.destroy();
    expect(leaving()).toBe(false);
  });

  it('says when the program is gone, and only when it has been there', async () => {
    program.open.set(false);
    await page.whenStable();
    expect(root().textContent).not.toContain('not running');
    program.open.set(true);
    await lay([terminal(1, { kind: 'working' })]);
    program.open.set(false);
    await page.whenStable();
    expect(find('[role=alert]').textContent).toContain('Gripterm is not running any more.');
    expect(leaving()).toBe(false);
  });
});
