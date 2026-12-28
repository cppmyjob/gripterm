import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { find, lay, openPage, page, press, program, root, send, write } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
  await press('New terminal');
});
afterEach(() => { page.destroy(); });

const field = (): HTMLInputElement => find('input[name=folder]') as HTMLInputElement;
const asked = (): readonly { readonly id: string; readonly folder: string }[] => program.sent.flatMap((letter) => (letter.kind === 'browse' ? [letter] : []));
async function choose(folder: string | null, refused: string | null = null, id = asked().at(-1)?.id ?? ''): Promise<void> {
  program.say({ kind: 'browsed', id, folder, refused });
  await page.whenStable();
}

describe('the folder of a new terminal can be chosen in the window of the system', () => {
  it('which opens at the one that is written. The choice takes its place, and Enter starts the terminal there', async () => {
    await write('folder', ' "C:\\work\\shop" ');
    await press('Browse');
    expect(asked()).toMatchObject([{ folder: 'C:\\work\\shop' }]);
    await choose('D:\\other');
    await vi.waitFor(() => { expect(field().value).toBe('D:\\other'); });
    expect(document.activeElement).toBe(field());
    await send();
    expect(program.deeds).toStrictEqual([{ kind: 'open', name: '', agent: 'first', folder: 'D:\\other' }]);
  });

  it('nothing changes when none was chosen', async () => {
    await press('Browse');
    await choose(null);
    expect([field().value, root().querySelector('form [role=alert]')]).toStrictEqual(['C:\\work\\1', null]);
  });

  it('the person hears why it did not open, until they try again', async () => {
    await press('Browse');
    await choose(null, 'Write it here instead.');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Write it here instead.'); });
    await press('Browse');
    expect(root().querySelector('form [role=alert]')).toBeNull();
  });

  it('pressed twice, the second window counts: the first one was closed by the program', async () => {
    await press('Browse');
    await press('Browse');
    const [first, second] = asked();
    await choose(null, null, first?.id);
    await choose('D:\\second', null, second?.id);
    await vi.waitFor(() => { expect(field().value).toBe('D:\\second'); });
  });

  it('goes with the form: nobody would hear any more what is chosen there', async () => {
    await press('Browse');
    await press('Cancel');
    expect(program.sent.at(-1)).toStrictEqual({ kind: 'unbrowse' });
  });

  it('and nobody is told to close it when it is not there', async () => {
    await press('Cancel');
    await press('New terminal');
    await press('Browse');
    await choose(null);
    await press('Cancel');
    expect(program.sent.filter(({ kind }) => kind === 'unbrowse')).toStrictEqual([]);
  });

  it('and an answer that comes when the form is gone is for nobody', async () => {
    await press('Browse');
    await press('Cancel');
    await press('New terminal');
    await choose('D:\\late');
    expect(field().value).toBe('C:\\work\\1');
  });

  it('without the program there is no window, and the person hears that', async () => {
    await press('Browse');
    program.open.set(false);
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Gripterm does not answer.'); });
    await press('Browse');
    await vi.waitFor(() => { expect(find('form [role=alert]').textContent).toContain('Gripterm does not answer.'); });
    expect(asked()).toHaveLength(1);
  });
});
