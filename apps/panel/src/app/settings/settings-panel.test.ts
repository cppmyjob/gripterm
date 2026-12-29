import { type Settings, USUAL_SETTINGS } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const CTRL = { ctrlKey: true };

beforeEach(openPage);
afterEach(() => { page.destroy(); });

const isOpen = (): boolean => root().querySelector('g-settings') !== null;
const rest = (): string => root().style.getPropertyValue('--rest');
const wanted = (): readonly string[] => program.sent.flatMap((letter) => (letter.kind === 'turn' ? [`${letter.setting} ${letter.way}`] : []));
const row = (words: string): string => [...find('g-settings [role=group]', words).children].map((part) => part.textContent.trim()).join(' ');

async function say(sizes: Pick<Settings, 'rest' | 'terminalText'>): Promise<void> {
  program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, ...sizes } });
  await page.whenStable();
}

/** Presses a mouse button there, as the start of a click. */
async function touch(place: string): Promise<void> {
  find(place).dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  await page.whenStable();
}

async function step(name: string): Promise<void> {
  find(`g-settings [aria-label="${name}"]`).click();
  await page.whenStable();
}

describe('the settings', () => {
  it('show how big things are, and every press asks the program for a step, also one that comes before its answer', async () => {
    await lay([terminal(1)]);
    await press('Settings');
    expect([row('Terminal text'), row('List and buttons')]).toStrictEqual(['Terminal text − 14 px +', 'List and buttons − 100 % +']);
    await step('Terminal text: larger');
    await step('Terminal text: larger');
    await step('List and buttons: smaller');
    expect(wanted()).toStrictEqual(['terminalText up', 'terminalText up', 'rest down']);
    await say({ terminalText: 32, rest: 80 });
    expect([row('Terminal text'), row('List and buttons')]).toStrictEqual(['Terminal text − 32 px +', 'List and buttons − 80 % +']);
  });

  it('say where the end of a scale is', async () => {
    await lay([terminal(1)]);
    await press('Settings');
    await say({ terminalText: 32, rest: 80 });
    const atTheEnd = [...root().querySelectorAll('g-settings [aria-disabled=true]')].map((button) => button.getAttribute('aria-label'));
    expect(atTheEnd).toStrictEqual(['Terminal text: larger', 'List and buttons: smaller']);
  });

  it('say which program this is: many builds have the same number, so the commit is there too', async () => {
    await key('Comma', CTRL);
    expect(root().querySelector('g-settings footer')?.textContent).not.toContain('Gripterm');
    await lay([terminal(1)]);
    expect(find('g-settings footer').textContent).toContain('Gripterm 0.1.0 · abc1234');
  });

  it('make the list and the buttons so large as the program says, whoever has asked for it', async () => {
    expect(rest()).toBe('1');
    await say({ terminalText: 14, rest: 120 });
    expect(rest()).toBe('1.2');
  });
});

describe('while the settings are open', () => {
  it('no key goes to the agent, and after Escape or the same key again the next one does', async () => {
    await lay([terminal(1)]);
    for (const leave of [async () => await key('Escape'), async () => await key('Comma', CTRL)]) {
      await key('Comma', CTRL);
      expect([isOpen(), inTheTerminal()]).toStrictEqual([true, false]);
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Terminal text: larger');
      await key('KeyA');
      await leave();
      expect([isOpen(), inTheTerminal(), program.deeds]).toStrictEqual([false, true, []]);
    }
  });

  it('Escape closes them wherever the person has pressed last', async () => {
    await lay([terminal(1)]);
    await key('Comma', CTRL);
    (document.activeElement as HTMLElement).blur();
    await key('Escape');
    expect([isOpen(), inTheTerminal()]).toStrictEqual([false, true]);
  });

  it('they can be left with a press of the mouse too', async () => {
    await lay([terminal(1)]);
    await press('Settings');
    find('g-settings button', 'Close').click();
    await page.whenStable();
    expect([isOpen(), inTheTerminal()]).toStrictEqual([false, true]);
  });

  it('a press on the terminal closes them, and one on a size does not', async () => {
    await lay([terminal(1)]);
    await key('Comma', CTRL);
    await touch('g-settings h2');
    expect(isOpen()).toBe(true);
    await touch('g-screen-view');
    expect([isOpen(), inTheTerminal()]).toStrictEqual([false, true]);
  });

  it.each([
    ['a press', async (): Promise<void> => { await press('task 2'); }],
    ['a key', async (): Promise<void> => { await key('Digit2', ALT); }],
  ])('choosing a terminal closes them: with %s', async (_what, choose) => {
    await lay([terminal(1), terminal(2)]);
    await key('Comma', CTRL);
    expect(isOpen()).toBe(true);
    await choose();
    expect([isOpen(), inFront(), inTheTerminal()]).toStrictEqual([false, 'task 2', true]);
  });

  it('an agent that ends does not take the keyboard away, and gets it when they are closed: Enter goes on with it', async () => {
    await lay([terminal(1)]);
    await key('Comma', CTRL);
    await lay([terminal(1, { kind: 'stopped', code: 0, why: null })]);
    expect(document.activeElement?.closest('g-settings')).not.toBeNull();
    await key('Escape');
    expect(document.activeElement?.textContent).toContain('Go on');
  });

  it('a terminal that was asked for before and comes now does not close them or take the keyboard', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await send();
    await key('Comma', CTRL);
    await lay([terminal(1), terminal(2, { kind: 'starting' })]);
    program.answer(null, 2);
    await vi.waitFor(() => { expect(inFront()).toBe('task 2'); }, PATIENTLY);
    await page.whenStable();
    expect([isOpen(), document.activeElement?.getAttribute('aria-label')]).toStrictEqual([true, 'Terminal text: larger']);
  });

  it('the terminal cannot be reached with Tab either', async () => {
    await lay([terminal(1)]);
    const isOutOfReach = (): boolean => find('g-screen-view').closest('[inert]') !== null;
    await key('Comma', CTRL);
    expect(isOutOfReach()).toBe(true);
    await key('Escape');
    expect(isOutOfReach()).toBe(false);
  });
});

describe('the settings leave what the person was doing as it was', () => {
  it('a form with its words, and the field they were writing in. It is the same when there is no terminal yet', async () => {
    await lay([]);
    await write('name', 'report');
    find('input[name=folder]').focus();
    await key('Comma', CTRL);
    expect([isOpen(), (find('input[name=name]') as HTMLInputElement).value]).toStrictEqual([true, 'report']);
    await key('Escape');
    expect([isOpen(), (document.activeElement as HTMLInputElement).name, (find('input[name=name]') as HTMLInputElement).value]).toStrictEqual([false, 'folder', 'report']);
  });

  it('the button does not take the keyboard for itself', () => {
    const pressed = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    find('header button', 'Settings').dispatchEvent(pressed);
    expect(pressed.defaultPrevented).toBe(true);
  });

  it('whoever presses a field below them goes on there and not where they were before', async () => {
    await lay([]);
    find('input[name=name]').focus();
    await key('Comma', CTRL);
    expect(isOpen()).toBe(true);
    find('g-new-terminal').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
    find('input[name=folder]').focus();
    await page.whenStable();
    expect([isOpen(), (document.activeElement as HTMLInputElement).name]).toStrictEqual([false, 'folder']);
  });

  it('a name that is being written is kept, as always when the person goes away from it', async () => {
    await lay([terminal(1)]);
    await key('KeyE', ALT);
    await write('title', 'shop');
    await key('Comma', CTRL);
    expect([isOpen(), program.deeds]).toStrictEqual([true, [{ kind: 'rename', terminal: { machine: 'home', number: 1 }, name: 'shop' }]]);
  });
});
