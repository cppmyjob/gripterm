import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { CONNECTION } from './connection/connection';
import { addBrowserParts } from './testing/browser-parts';
import { keyDown } from './testing/keys';
import { PretendConnection, deskWith, terminal } from './testing/pretend-connection';

let program = new PretendConnection();
let page: ComponentFixture<App>;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  addBrowserParts();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [{ provide: CONNECTION, useValue: program }] });
  page = TestBed.createComponent(App);
  document.body.append(page.nativeElement as HTMLElement);
  await page.whenStable();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const root = (): HTMLElement => page.nativeElement as HTMLElement;
async function lay(terminals: readonly TerminalView[], over: Parameters<typeof deskWith>[1] = {}): Promise<void> {
  program.say(deskWith(terminals, over));
  await page.whenStable();
}
/** What a person can press, by what is written on it. */
function find(selector: string, words = ''): HTMLElement {
  const found = [...root().querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent.includes(words));
  if (found === undefined) throw new Error(`There is no ${selector} "${words}" in: ${root().textContent}`);
  return found;
}
async function press(words: string): Promise<void> {
  find('button', words).click();
  await page.whenStable();
}
/** As if it was pressed wherever the person is now. */
async function key(code: string, held: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = keyDown(code, held);
  (document.activeElement ?? document.body).dispatchEvent(event);
  await page.whenStable();
  return event;
}
async function write(field: string, text: string): Promise<void> {
  const input = find(`input[name=${field}]`) as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}
async function send(): Promise<void> {
  find('form').dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  await page.whenStable();
}
const ALT = { altKey: true };
const inFront = (): string => find('h1').textContent.trim();
const rows = (): readonly string[] => [...root().querySelectorAll('g-terminal-list li')].map((row) => [...row.querySelectorAll('span')].map((part) => part.textContent).join(' '));
const inTheTerminal = (): boolean => document.activeElement?.classList.contains('xterm-helper-textarea') ?? false;
const at = (number: number): { readonly machine: string; readonly number: number } => ({ machine: 'home', number });

describe('the list', () => {
  it('tells who does what and for how long', async () => {
    await lay([terminal(1, { kind: 'working' }, { name: 'shop', forMs: 180_000 }), terminal(2, { kind: 'waiting', about: 'permission prompt' }, { agent: 'second' })]);
    expect(rows()).toStrictEqual(['1 shop First Agent working 3 min', '2 task 2 Second Agent waits for you: permission prompt now']);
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
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: 'report', agent: 'second', folder: 'C:\\work' }]);
    program.answer(null, 2);
    await lay([terminal(1), terminal(2, { kind: 'starting' }, { name: 'report' })]);
    expect([inFront(), root().querySelector('form'), inTheTerminal()]).toStrictEqual(['report', null, true]);
  });

  it('the reason why not stays with the form', async () => {
    await lay([terminal(1)]);
    await press('New terminal');
    await write('folder', 'C:\\nowhere');
    await send();
    program.answer('There is no folder "C:\\nowhere".');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('There is no folder "C:\\nowhere".'); });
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
    await vi.waitFor(() => { expect(inFront()).toBe('task 1'); });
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

  it.each([['Escape', 'other'], ['nothing new', 'old'], ['nothing at all', '  ']])('stays after %s', async (how, text) => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await press('Rename');
    await write('title', text);
    await (how === 'Escape' ? key('Escape') : send());
    expect([program.deeds, inTheTerminal()]).toStrictEqual([[], true]);
  });

  it('is kept when the person goes away from it without a word', async () => {
    await lay([terminal(1, { kind: 'idle' }, { name: 'old' })]);
    await press('Rename');
    await write('title', 'new');
    find('input[name=title]').dispatchEvent(new FocusEvent('blur'));
    await page.whenStable();
    expect(program.deeds).toStrictEqual([{ kind: 'rename', terminal: at(1), name: 'new' }]);
  });
});

describe('closing a terminal', () => {
  it('one that has ended goes at once', async () => {
    await lay([terminal(1, { kind: 'stopped', code: 0, why: null })]);
    await key('KeyX', ALT);
    expect(program.deeds).toStrictEqual([{ kind: 'close', terminal: at(1) }]);
  });

  it.each<[TerminalView['state'], string]>([
    [{ kind: 'idle' }, 'The agent ends, and the terminal leaves the list.'],
    [{ kind: 'working' }, 'It is in the middle of something'],
  ])('one that is there is asked about first: %o', async (state, words) => {
    await lay([terminal(1, state, { name: 'shop' })]);
    await press('Close');
    expect(find('[role=alertdialog]').textContent).toContain('Close “shop”?');
    expect(find('[role=alertdialog]').textContent).toContain(words);
    expect(program.deeds).toStrictEqual([]);
    await key('Escape');
    expect([root().querySelector('[role=alertdialog]'), inTheTerminal()]).toStrictEqual([null, true]);
    await key('KeyX', ALT);
    await press('Keep it');
    expect([root().querySelector('[role=alertdialog]'), program.deeds]).toStrictEqual([null, []]);
    await key('KeyX', ALT);
    expect(document.activeElement?.textContent).toContain('Close it');
    await press('Close it');
    expect(program.deeds).toStrictEqual([{ kind: 'close', terminal: at(1) }]);
  });
});

describe('a terminal whose program has ended', () => {
  it('says why and offers what can be done, and Enter goes on', async () => {
    await lay([terminal(1, { kind: 'stopped', code: null, why: 'There is no folder "C:\\gone".' })]);
    expect(find('g-stopped-bar').textContent).toContain('There is no folder "C:\\gone".');
    expect(document.activeElement?.textContent).toContain('Go on');
    await press('Go on');
    await press('Start over');
    find('g-stopped-bar button', 'Close').click();
    expect(program.deeds).toStrictEqual([
      { kind: 'restart', terminal: at(1), fresh: false }, { kind: 'restart', terminal: at(1), fresh: true }, { kind: 'close', terminal: at(1) },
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
