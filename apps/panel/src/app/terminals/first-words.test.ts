import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tell } from '../testing/files-page';
import { ALT, find, inFront, key, lay, openPage, page, press, program, root, write } from '../testing/open-page';
import { PATIENTLY } from '../testing/patience';
import { terminal } from '../testing/pretend-connection';

const OPEN = { kind: 'open', name: '', agent: 'first', folder: 'C:\\work\\1' };
const field = (): HTMLTextAreaElement => find('textarea[name=words]') as HTMLTextAreaElement;
const value = (name: string): string => (find(`input[name=${name}]`) as HTMLInputElement).value;
/** What the header says about messages; null when it says nothing. */
const said = (): string | null => root().querySelector('header .unsent')?.textContent ?? null;
const asks = (): boolean => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
async function say(words: string): Promise<void> {
  field().focus();
  field().value = words;
  field().dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}

beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await press('New terminal');
});
afterEach(() => { page.destroy(); });

describe('what a new agent is to begin with', () => {
  it('goes along with Enter in its field, however many rows it has', async () => {
    await say('Check the plan:\n- the price');
    const { defaultPrevented } = await key('Enter');
    expect([defaultPrevented, program.deeds]).toStrictEqual([true, [{ ...OPEN, words: 'Check the plan:\n- the price' }]]);
  });

  it('Shift with Enter begins a new row, and Enter that chooses a letter of another alphabet only does that', async () => {
    await say('Check');
    const pressed = [await key('Enter', { shiftKey: true }), await key('Enter', { isComposing: true })];
    expect([pressed.map(({ defaultPrevented }) => defaultPrevented), program.deeds]).toStrictEqual([[false, false], []]);
  });

  it('stays where it is when it cannot be given, and it is said why', async () => {
    await say('go on');
    await key('Enter');
    program.answer('This conversation is open already, in "task 1". Write your words there.');
    await vi.waitFor(() => { expect(find('g-new-terminal [role=alert]').textContent).toBe('This conversation is open already, in "task 1". Write your words there.'); }, PATIENTLY);
    expect(field().value).toBe('go on');
  });
});

describe('words that are begun in the form', () => {
  it('are there again when the person comes back, with everything around them', async () => {
    await write('folder', 'C:\\shop\\api');
    find('fieldset input[type=radio]:not(:checked)').click();
    await write('name', 'the test ');
    await say('/run-it SHOP-101');
    await press('Cancel');
    await key('Digit2', ALT);
    expect([root().querySelector('g-new-terminal'), inFront()]).toStrictEqual([null, 'task 2']);
    await press('New terminal');
    const agent = root().querySelector('fieldset label:has(:checked)')?.textContent.trim();
    expect([value('folder'), agent, value('name'), field().value, document.activeElement === field()]).toStrictEqual(['C:\\shop\\api', 'Second Agent', 'the test ', '/run-it SHOP-101', true]);
  });

  it('and so is the conversation they are meant for', async () => {
    const answers = async (times: number): Promise<void> => {
      await vi.waitFor(() => { expect(program.questions('earlier')).toHaveLength(times); }, PATIENTLY);
      await tell('earlier', { conversations: [{ id: 'c3', called: 'main talk', note: null, isNamed: true, agoMs: 1, isOpen: false }] });
    };
    await answers(1);
    find('g-conversations [role=option]', 'main talk').click();
    await say('go on');
    await press('Cancel');
    await press('New terminal');
    await answers(2);
    await key('Enter');
    expect(program.deeds).toStrictEqual([{ ...OPEN, conversation: { id: 'c3', called: 'main talk' }, words: 'go on' }]);
  });

  it('also when they press Enter before the conversations of that folder are there again', async () => {
    await vi.waitFor(() => { expect(program.questions('earlier')).toHaveLength(1); }, PATIENTLY);
    await tell('earlier', { conversations: [{ id: 'c3', called: 'main talk', note: null, isNamed: true, agoMs: 1, isOpen: false }] });
    find('g-conversations [role=option]', 'main talk').click();
    await say('go on');
    await press('Cancel');
    await press('New terminal');
    await key('Enter');
    expect(program.deeds).toStrictEqual([{ ...OPEN, conversation: { id: 'c3', called: 'main talk' }, words: 'go on' }]);
  });

  it('are a message that is not sent: it is counted while nobody sees it, and the window asks before it closes', async () => {
    expect(asks()).toBe(false);
    await say('go on');
    expect([said(), asks()]).toStrictEqual([null, true]);
    await press('Cancel');
    expect([said(), find('header .unsent').title, asks()]).toStrictEqual(['1 message not sent', 'New terminal', true]);
    await press('message not sent');
    expect([said(), field().value]).toStrictEqual([null, 'go on']);
  });

  it('are over when the terminal has started, and when the person has taken them away', async () => {
    await say('go on');
    await key('Enter');
    program.answer(null, 2);
    await vi.waitFor(() => { expect(root().querySelector('g-new-terminal')).toBeNull(); }, PATIENTLY);
    expect([said(), asks()]).toStrictEqual([null, false]);
    await press('New terminal');
    await write('name', 'later');
    await say(' \n');
    await press('Cancel');
    expect([said(), asks()]).toStrictEqual([null, false]);
    await press('New terminal');
    expect([value('name'), field().value]).toStrictEqual(['', '']);
  });
});
