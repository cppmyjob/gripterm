import { EditorView } from '@codemirror/view';
import type { TerminalView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { folder, recent } from '../../testing/files';
import { appears, click, tell, text, toRead, work } from '../../testing/files-page';
import { inTheTerminal } from '../../testing/look';
import { ALT, find, key, lay, openPage, page, press, program, root, send, write } from '../../testing/open-page';
import { terminal } from '../../testing/pretend-connection';
import { FILE, about, mark, noted, openPlan, settled } from '../../testing/remarks';

const HERE = { machine: 'home', number: 1 };
const SHOP = 'C:\\work\\shop';
const one = (over: Partial<TerminalView> = {}): TerminalView => terminal(1, over.toSend === undefined ? { kind: 'idle' } : { kind: 'working' }, { folder: SHOP, ...over });
const NOTES = [about(1, 7, 'much later', 'When?\nName the step.'), about(2, 3, 'The price', 'Take it from the server.')];
const MESSAGE = ['Notes on plan.md, 2 places. Find each one and do what it says.', '', '1. Line 3:', '> The price', 'Take it from the server.', '', '2. Line 7:', '> much later', 'When?', 'Name the step.'].join('\n');
const ABOUT = { path: FILE, ids: [2, 1], words: '' };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] });
  await openPage();
  await lay([one(), terminal(2)]);
  await toRead(recent('plan.md'));
  await openPlan();
  await noted(...NOTES);
});
afterEach(() => {
  page.destroy();
  vi.useRealTimers();
});

const field = (): HTMLInputElement => find('g-reply input') as HTMLInputElement;
const answered = async (refused: string | null = null): Promise<void> => { program.answer(refused); await settled(); };
const line = (): readonly unknown[] => [field().value, [...root().querySelectorAll('g-reply form button')].map((button) => button.textContent.trim()), text('g-file-view .noted')];

describe('all notes about a file', () => {
  it('go to its agent as one message, from a line below the file, also beside the terminal. They are kept until it has them', async () => {
    expect(line()).toStrictEqual(['', ['Send 2 notes Enter'], '2 notes, not sent yet']);
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'put', terminal: HERE, text: MESSAGE, send: true, waits: 'remarks', remarks: ABOUT }]);
    expect([text('g-file-view .noted'), program.questions('remark')]).toStrictEqual(['2 notes, on the way to the agent', []]);
    await noted();
    await answered();
    expect(root().querySelector('g-reply, .remark-no, .noted')).toBeNull();
  });

  it('have what the person says about the whole of it in front. When they are refused, all of it is there still', async () => {
    await write('reply', ' Look at this. ');
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'put', terminal: HERE, text: `Look at this.\n\n${MESSAGE}`, send: true, waits: 'remarks', remarks: { ...ABOUT, words: 'Look at this.' } }]);
    await answered('These notes have 12 signs too many for one message.');
    expect([line(), text('g-reply [role=alert]')]).toStrictEqual([[' Look at this. ', ['Send 2 notes Enter'], '2 notes, not sent yet'], 'These notes have 12 signs too many for one message.']);
  });

  it('name the lines as they are on the disk, and the person is told that what they have not saved is not there. An agent in several folders gets the whole path', async () => {
    await work([recent('plan.md')], { folders: [folder(), folder({ path: 'C:\\work\\api' })] });
    expect(root().querySelector('g-reply [role=status]')).toBeNull();
    await click('.modes button', 'Edit');
    await tell('before', { text: null });
    await appears('.cm-content');
    EditorView.findFromDOM(find('g-editor'))?.dispatch({ changes: { from: 0, insert: 'New.\n' } });
    await page.whenStable();
    expect([text('g-reply [role=status]'), [...root().querySelectorAll('.cm-remark')].map(({ textContent }) => textContent)]).toStrictEqual(['This file has changes that are not saved. The agent reads what is on the disk.', ['The price', '- **much** later']]);
    await send();
    expect(program.deeds).toMatchObject([{ text: MESSAGE.replace('plan.md', FILE) }]);
  });

  it('wait for an agent that is at work. Taken back, what was said about the whole of it stands in the line, and the notes are in the file', async () => {
    await lay([one({ toSend: { words: `Look at this.\n\n${MESSAGE}`, of: 'remarks', waitsFor: 'its-turn', remarks: { ...ABOUT, words: 'Look at this.' } } }), terminal(2)]);
    expect([line(), text('g-terminal-list .hears')]).toStrictEqual([['2 notes on plan.md: Look at this.', ['Take it back'], '2 notes, on the way to the agent'], '\u201C2 notes on plan.md: Look at this.\u201D goes when its turn is over']);
    // Another one may come meanwhile. It waits for the next message.
    await mark('The server');
    await key('KeyC', ALT);
    await key('Escape');
    await noted(...NOTES, about(3, 4, 'The server', 'Which one?'));
    expect(text('g-file-view .noted')).toBe('1 note, not sent yet');
    await noted(...NOTES);
    await click('g-reply button', 'Take it back');
    await lay([one(), terminal(2)]);
    await answered();
    expect([program.deeds, line()]).toStrictEqual([[{ kind: 'take-words-back', terminal: HERE }], ['Look at this.', ['Send 2 notes Enter'], '2 notes, not sent yet']]);
  });
});

describe('the line below a file that lies beside the terminal', () => {
  it('has the keyboard only when the person goes there, and that goes round. When everything is sent they are in the file', async () => {
    await key('Escape');
    await press('task 1');
    expect(inTheTerminal()).toBe(true);
    for (const place of ['.pile button', 'g-document', 'g-reply input']) { await key('F6'); expect(document.activeElement).toBe(find(place)); }
    await settled();
    expect(document.activeElement).toBe(field());
    await send();
    await noted();
    await answered();
    await settled();
    expect(document.activeElement).toBe(find('g-document'));
  });

  it('keeps its words when the file is closed from there, and the keyboard goes to the terminal', async () => {
    field().focus();
    await write('reply', 'Look');
    await key('Escape');
    expect([root().querySelector('g-file-view'), inTheTerminal(), find('header .unsent').title]).toStrictEqual([null, true, 'task 1, plan.md']);
  });

  it('has no button for the terminal, which is there', async () => {
    expect([...root().querySelectorAll('g-reply > button')]).toStrictEqual([]);
    await key('KeyK', ALT);
    expect(text('g-reply > button')).toBe('Show the terminal Alt+K');
  });
});
