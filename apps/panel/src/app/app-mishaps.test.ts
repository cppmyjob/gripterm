import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALT, find, inFront, key, lay, openPage, page, program, root, send, write } from './testing/open-page';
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
    await vi.waitFor(() => { expect((find('button', 'Start') as HTMLButtonElement).disabled).toBe(false); });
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

it('a question about one is never answered for another', async () => {
  await lay([terminal(1), terminal(2)]);
  await key('KeyX', ALT);
  await lay([terminal(2)]);
  expect([inFront(), root().querySelector('[role=alertdialog]')]).toStrictEqual(['task 2', null]);
  await key('KeyE', ALT);
  await lay([terminal(5)]);
  expect([inFront(), root().querySelector('input[name=title]'), program.deeds]).toStrictEqual(['task 5', null, []]);
});
