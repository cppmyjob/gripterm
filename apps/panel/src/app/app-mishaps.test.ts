import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTheTerminal } from './testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, send, write } from './testing/open-page';
import { PATIENTLY } from './testing/patience';
import { terminal } from './testing/pretend-connection';

beforeEach(openPage);
afterEach(() => { page.destroy(); });

describe('a new terminal', () => {
  it('is asked for once, however often Start is pressed', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await send();
    await send();
    expect([program.deeds.length, (find('button', 'Start') as HTMLButtonElement).disabled]).toStrictEqual([1, true]);
    program.answer('no');
    await vi.waitFor(() => { expect((find('button', 'Start') as HTMLButtonElement).disabled).toBe(false); }, PATIENTLY);
  });

  it('that comes late does not push itself to the front of somebody who has gone on', async () => {
    await lay([terminal(1), terminal(2)]);
    await key('KeyN', ALT);
    await send();
    await key('Escape');
    await lay([terminal(1), terminal(2), terminal(3, { kind: 'starting' })]);
    program.answer(null, 3);
    await page.whenStable();
    expect(inFront()).toBe('task 1');
  });

  it('is not moved while it is being asked for: the agent in front may go to another folder meanwhile', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await write('folder', 'C:\\work\\third');
    await lay([terminal(1, { kind: 'idle' }, { folder: 'C:\\work\\second' })]);
    expect((find('input[name=folder]') as HTMLInputElement).value).toBe('C:\\work\\third');
  });

  it('takes a path as Windows copies it', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await write('folder', ' "C:\\work\\shop" ');
    await send();
    expect(program.deeds).toMatchObject([{ folder: 'C:\\work\\shop' }]);
  });
});

it.each(['keydown', 'keyup'])('Alt alone does not take the keys to the menu of the browser: %s', async (name) => {
  await lay([terminal(1)]);
  const event = new KeyboardEvent(name, { key: 'Alt', code: 'AltLeft', altKey: name === 'keydown', bubbles: true, cancelable: true });
  document.activeElement?.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
});

it.each([
  ['the settings', async (): Promise<unknown> => await key('Comma', { ctrlKey: true })],
  ['a form', async (): Promise<unknown> => await key('KeyN', ALT)],
])('a key that is held goes on only where it began: the Escape that has closed %s does not interrupt the agent behind', async (_what, open) => {
  await lay([terminal(1)]);
  await open();
  await key('Escape');
  expect(inTheTerminal()).toBe(true);
  await key('Escape', { repeat: true });
  expect(program.deeds).toStrictEqual([]);
  await key('ArrowUp');
  await key('ArrowUp', { repeat: true });
  expect(program.deeds).toHaveLength(2);
});

it('an Enter that is held presses nothing it has not begun with: the question it has opened waits for another one', async () => {
  await lay([terminal(1, { kind: 'working' })]);
  const button = find('g-terminal-head button', 'Close');
  button.focus();
  await key('Enter');
  button.click();
  await page.whenStable();
  expect(document.activeElement?.textContent).toContain('Close it');
  expect((await key('Enter', { repeat: true })).defaultPrevented).toBe(true);
  expect((await key('Enter')).defaultPrevented).toBe(false);
});

it('a Tab that is held goes on through the page, and stops at the terminal: it is none for the agent', async () => {
  await lay([terminal(1), terminal(2)]);
  const [first, second] = [find('g-terminal-list button', 'task 1'), find('g-terminal-list button', 'task 2')];
  const heldAt = async (place: HTMLElement): Promise<boolean> => {
    place.focus();
    return (await key('Tab', { repeat: true })).defaultPrevented;
  };
  first.focus();
  await key('Tab');
  expect([await heldAt(second), await heldAt(find('g-screen-view textarea')), program.deeds]).toStrictEqual([false, true, []]);
});

it('whoever is chosen gets the keyboard, also when they are in front already. When nobody else waits it stays where it is', async () => {
  await lay([terminal(1, { kind: 'waiting', about: null })]);
  const chosen = async (how: () => Promise<unknown>): Promise<boolean> => {
    find('button', 'waits for you').focus();
    await how();
    return inTheTerminal();
  };
  expect(await chosen(async () => { await press('waits for you'); })).toBe(false);
  expect(await chosen(async () => await key('KeyJ', ALT))).toBe(false);
  expect(await chosen(async () => await key('Digit1', ALT))).toBe(true);
});

it('the menu of the browser never opens: what it offers opens another window beside this one', async () => {
  await lay([terminal(1)]);
  await key('KeyN', ALT);
  const refused = ['header', 'g-terminal-list', 'input[name=folder]'].map((place) => {
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    find(place).dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(refused).toStrictEqual([true, true, true]);
});

it('a question about one is never answered for another', async () => {
  await lay([terminal(1, { kind: 'working' }), terminal(2)]);
  await key('KeyX', ALT);
  await lay([terminal(2)]);
  expect([inFront(), root().querySelector('[role=alertdialog]')]).toStrictEqual(['task 2', null]);
  await key('KeyE', ALT);
  await lay([terminal(5)]);
  expect([inFront(), root().querySelector('input[name=title]'), program.deeds]).toStrictEqual(['task 5', null, []]);
});
