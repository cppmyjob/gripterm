import type { Model } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { tell } from '../testing/files-page';
import { find, lay, openPage, page, press, program, root, send } from '../testing/open-page';
import { rowsIn } from '../testing/look';
import { terminal } from '../testing/pretend-connection';

const BIG: Model = { id: 'big', full: 'maker-big-5', title: 'Big', efforts: ['low', 'high', 'max'] };
const SMALL: Model = { id: 'small', full: 'maker-small-5', title: 'Small', efforts: ['low', 'high'] };
const OPEN = { kind: 'open', name: '', agent: 'first', folder: 'C:\\work\\1' };

beforeEach(async () => {
  await openPage();
  await lay([terminal(1)]);
  await press('New terminal');
});
afterEach(() => { page.destroy(); });

const field = (name: 'effort' | 'model'): HTMLSelectElement => find(`select[name=${name}]`) as HTMLSelectElement;
const offered = (): readonly (readonly string[])[] => (['model', 'effort'] as const).map((name) => [...field(name).options].map((option) => `${option.selected ? '> ' : ''}${option.text}`));
const answers = async (models: readonly Model[] | string): Promise<void> => { await tell('models', typeof models === 'string' ? models : { models }); };
async function choose(name: 'effort' | 'model', words: string): Promise<void> {
  const select = field(name);
  select.value = [...select.options].find(({ text }) => text === words)?.value ?? 'nothing like it';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  await page.whenStable();
}
const chooseAgent = async (words: string): Promise<void> => { find('fieldset label', words).querySelector('input')?.click(); await page.whenStable(); };

describe('the model of a new terminal', () => {
  it('is the usual one as long as nobody chooses another, and nothing is said of it then', async () => {
    expect(offered()).toStrictEqual([['> Usual'], ['> Usual']]);
    await answers([BIG, SMALL]);
    expect(offered()).toStrictEqual([['> Usual', 'Big', 'Small'], ['> Usual', 'low', 'high']]);
    await send();
    expect(program.deeds).toStrictEqual([OPEN]);
  });

  it('is chosen among those the agent offers, and the effort among those of that model. One that the next model does not have is the usual one again', async () => {
    await answers([BIG, SMALL]);
    await choose('model', 'Big');
    await choose('effort', 'max');
    expect(offered()).toStrictEqual([['Usual', '> Big', 'Small'], ['Usual', 'low', 'high', '> max']]);
    await choose('model', 'Small');
    expect(offered()).toStrictEqual([['Usual', 'Big', '> Small'], ['> Usual', 'low', 'high']]);
    await send();
    expect(program.deeds).toStrictEqual([{ ...OPEN, works: { model: { id: 'small', full: 'maker-small-5', title: 'Small' }, effort: null } }]);
  });

  it('may be left to the agent when only the effort is chosen', async () => {
    await answers([BIG, SMALL]);
    await choose('effort', 'high');
    await send();
    expect(program.deeds).toStrictEqual([{ ...OPEN, works: { model: null, effort: 'high' } }]);
  });
});

describe('what an agent offers', () => {
  it('is asked of the one that is chosen, once while the form is there. Another one has other models, so nothing is chosen for it', async () => {
    await answers([BIG]);
    await choose('model', 'Big');
    await chooseAgent('Second Agent');
    expect(offered()).toStrictEqual([['> Usual'], ['> Usual']]);
    await chooseAgent('First Agent');
    expect(offered()).toStrictEqual([['> Usual', 'Big'], ['> Usual', 'low', 'high', 'max']]);
    expect(program.questions('models')).toStrictEqual([{ kind: 'models', agent: 'first' }, { kind: 'models', agent: 'second' }]);
  });

  it('stands there at once the next time, until the agent has answered anew. What it does not offer any more is not chosen', async () => {
    await answers([BIG, SMALL]);
    await press('Cancel');
    await press('New terminal');
    expect(program.questions('models')).toHaveLength(2);
    expect(offered()[0]).toStrictEqual(['> Usual', 'Big', 'Small']);
    await choose('model', 'Big');
    await answers([SMALL]);
    expect(offered()).toStrictEqual([['> Usual', 'Small'], ['> Usual', 'low', 'high']]);
    await send();
    expect(program.deeds).toStrictEqual([OPEN]);
  });

  it('stays what it was when it does not answer', async () => {
    await answers([BIG]);
    await press('Cancel');
    await press('New terminal');
    await answers('no list');
    expect(offered()[0]).toStrictEqual(['> Usual', 'Big']);
  });
});

it('the model somebody has chosen stands in the list beside the state and above the terminal behind the name of the agent. In one that belongs to another it has no room there, and the words over it say it', async () => {
  await press('Cancel');
  await lay([terminal(1, { kind: 'idle' }, { works: 'Big, high', group: 1 }), terminal(2, { kind: 'idle' }, { works: 'Small', group: 1 }), terminal(3)]);
  expect(rowsIn(root())).toStrictEqual(['1 task 1 First Agent free Big, high now', 'task 2 First Agent free now', '2 task 3 First Agent free now']);
  expect([...root().querySelectorAll<HTMLElement>('g-terminal-list .row')].map(({ title }) => title)).toStrictEqual(['task 1 (t1)\nStarted with Big, high', 'task 2 (t2)\nStarted with Small', 'task 3 (t3)']);
  const head = find('g-terminal-head .agent');
  expect([head.textContent, head.title]).toStrictEqual(['First Agent, Big, high', 'Started with Big, high']);
});
