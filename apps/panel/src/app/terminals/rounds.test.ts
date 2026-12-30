import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { at, recent, textFile } from '../testing/files';
import { opened, text, withFiles } from '../testing/files-page';
import { inTheTerminal } from '../testing/look';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { marked, terminal } from '../testing/pretend-connection';

const WAITS = { kind: 'waiting', about: null } as const;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  await openPage();
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

/** The person is at this terminal, with a file over it when they want one. */
async function begin(place: number, isUnderFile = false): Promise<void> {
  await key(`Digit${place}`, ALT);
  if (!isUnderFile) return;
  await withFiles(recent('a.ts'));
  await opened('a.ts', textFile(at('a.ts'), 'one'));
  await key('KeyK', ALT);
}
const where = (): string => `${inFront()}${root().querySelector('g-files.wide') === null ? '' : ' under its file'}`;
async function presses(count: number): Promise<readonly string[]> {
  const led: string[] = [];
  for (let one = 0; one < count; one += 1) {
    await key('KeyJ', ALT);
    led.push(where());
  }
  return led;
}
/** Sends a message to the agent in front, and the program takes it. */
async function message(): Promise<void> {
  await key('Enter');
  program.answer();
  await page.whenStable();
}

describe('the key that leads to whoever calls', () => {
  it('goes to everybody who asks, back under the file, to those nobody has seen, back again, and begins anew', async () => {
    await lay([marked(1, 'asks'), terminal(2), marked(3, 'unseen'), terminal(4, WAITS), marked(5, 'cut-off')]);
    await begin(2, true);
    expect(await presses(7)).toStrictEqual(['task 4', 'task 1', 'task 2 under its file', 'task 3', 'task 5', 'task 2 under its file', 'task 4']);
  });

  it('a file over the one that asks steps aside, and is there again with the next press', async () => {
    await lay([marked(1, 'asks'), terminal(2)]);
    await begin(1, true);
    expect(await presses(2)).toStrictEqual(['task 1', 'task 1 under its file']);
  });

  it('whoever was writing into a file goes on there', async () => {
    await lay([terminal(1), marked(2, 'asks')]);
    await withFiles(recent('a.ts'));
    await opened('a.ts', textFile(at('a.ts'), 'one'));
    find('.cm-content').focus();
    await key('KeyJ', ALT);
    expect([inFront(), inTheTerminal()]).toStrictEqual(['task 2', true]);
    await key('KeyJ', ALT);
    await expect.poll(() => document.activeElement?.closest('.cm-editor') !== null).toBe(true);
    expect(inFront()).toBe('task 1');
  });

  it('goes again to an agent that has asked something else meanwhile, also when nobody has seen it work between the two', async () => {
    const asks = async (words: string): Promise<void> => { program.say({ kind: 'words', words: [{ terminal: { machine: 'home', number: 1 }, words }] }); await page.whenStable(); };
    await lay([terminal(1, WAITS), terminal(2), marked(3, 'asks')]);
    await asks('npm run build');
    await begin(2);
    expect(await presses(2)).toStrictEqual(['task 3', 'task 1']);
    await asks('git push');
    await begin(2);
    expect(await presses(2)).toStrictEqual(['task 3', 'task 1']);
    await key('KeyJ', ALT);
    await asks('rm -r dist');
    expect([inFront(), ...await presses(2)]).toStrictEqual(['task 2', 'task 1', 'task 2']);
  });

  it('a button above does the same, as long as somebody waits', async () => {
    await lay([marked(1, 'asks'), terminal(2)]);
    await begin(2);
    await press('1 waits for you');
    expect([inFront(), inTheTerminal()]).toStrictEqual(['task 1', true]);
    await press('1 waits for you');
    expect(inFront()).toBe('task 2');
  });
});

describe('when there is nobody to go to', () => {
  it('that is said, also over a file, and everything else stays as it is', async () => {
    await lay([terminal(1), terminal(2)]);
    await begin(1, true);
    expect(await presses(1)).toStrictEqual(['task 1 under its file']);
    expect([text('.notice'), find('.notice').closest('main')]).toStrictEqual(['Nobody waits for you.', null]);
  });

  it('nothing is lost of a form that somebody has begun', async () => {
    await lay([terminal(1)]);
    await key('KeyN', ALT);
    await write('name', 'half a na');
    await key('KeyJ', ALT);
    expect([(find('input[name=name]') as HTMLInputElement).value, text('.notice')]).toStrictEqual(['half a na', 'Nobody waits for you.']);
  });

  it('the one in front may ask something, and then nobody else does', async () => {
    await lay([marked(1, 'asks'), terminal(2)]);
    await key('KeyJ', ALT);
    expect([inFront(), text('.notice')]).toStrictEqual(['task 1', 'Nobody else waits for you.']);
    await lay([marked(1, 'asks'), marked(2, 'asks')]);
    expect(await presses(2)).toStrictEqual(['task 2', 'task 1']);
  });
});

describe('a round is over, and the next one begins where the person is', () => {
  const everybody = [marked(1, 'asks'), terminal(2), marked(3, 'asks'), terminal(4)];

  it('when they go somewhere by themselves', async () => {
    await lay(everybody);
    await begin(2);
    expect(await presses(1)).toStrictEqual(['task 3']);
    await press('task 4');
    expect(await presses(3)).toStrictEqual(['task 1', 'task 3', 'task 4']);
  });

  it('when they stay and write a second message. The first may be only the answer', async () => {
    await lay(everybody);
    await begin(2);
    await presses(1);
    await message();
    expect(await presses(2)).toStrictEqual(['task 1', 'task 2']);
    await begin(2);
    await presses(1);
    await message();
    await message();
    expect(await presses(2)).toStrictEqual(['task 1', 'task 3']);
  });

  it('when they begin a new terminal, also when nothing comes of it', async () => {
    await lay(everybody);
    await begin(2);
    await presses(1);
    await key('KeyN', ALT);
    await press('Cancel');
    expect(await presses(2)).toStrictEqual(['task 1', 'task 3']);
  });
});
