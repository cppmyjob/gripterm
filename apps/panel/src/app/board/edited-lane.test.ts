import type { LaneView } from '@gripterm/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BLOG, cardWith, closedCard, layBoard, laneWith, stageWith } from '../testing/board';
import { resizeWindow } from '../testing/browser-parts';
import { wordsIn } from '../testing/files-page';
import { ALT, find, key, lay, openPage, page, press, program, root } from '../testing/open-page';
import { terminal } from '../testing/pretend-connection';

const TEAM = laneWith('Team', [stageWith('Plan', { say: '/plan', with: { PM: 'answers', QA: '' } }), stageWith('Code', { optional: true }), stageWith('Fixes', { backTo: 'code', tooOften: 9, askMe: true }), 'PR'], { people: ['PM', 'QA'] });
const teamWith = (stages: Parameters<typeof laneWith>[1], people: readonly string[] = ['PM', 'QA']): LaneView => laneWith('Team', stages, { people });
const CARDS = [cardWith(1, 'team/code'), cardWith(2, 'blog/draft'), closedCard(9, 'team/code')];
beforeEach(async () => {
  await openPage();
  await lay([terminal(1), terminal(2)]);
  await layBoard(CARDS, [TEAM, BLOG]);
  await key('KeyA', ALT);
  find('g-lane[data-lane="team"] button', 'Edit').click();
  await page.whenStable();
  program.forget();
});
afterEach(() => { page.destroy(); });

const change = (what: object): object => ({ kind: 'change-workflow', workflow: 'team', change: what });
const row = (stage: string): HTMLElement => find(`g-edited-lane [data-row="${stage}"]`);
const field = (label: string): HTMLInputElement => find(`g-edited-lane [aria-label="${label}"]`) as HTMLInputElement;
/** As somebody writes over it and goes on. */
async function writes(label: string, words: string): Promise<void> {
  const one = field(label);
  one.value = words;
  one.dispatchEvent(new Event('input', { bubbles: true }));
  one.dispatchEvent(new Event('change', { bubbles: true }));
  await page.whenStable();
}
const answers = async (refused: string | null = null): Promise<void> => { program.answer(refused); await new Promise((resolve) => { setTimeout(resolve); }); await page.whenStable(); };
const names = (): readonly string[] => [...root().querySelectorAll<HTMLInputElement>('g-edited-lane .box input')].map(({ value }) => value);
const presses = async (selector: string, words = ''): Promise<void> => { find(selector, words).click(); await page.whenStable(); };
const ticks = async (one: HTMLInputElement): Promise<void> => { one.click(); await page.whenStable(); };
const chooses = async (one: HTMLSelectElement, value: string): Promise<void> => { one.value = value; one.dispatchEvent(new Event('change', { bubbles: true })); await page.whenStable(); };
const isOpen = (): boolean => root().querySelector('g-edited-lane') !== null;
const note = (): string | null => { const one = root().querySelector('g-board .note'); return one === null ? null : wordsIn(one); };

describe('a workflow that is changed', () => {
  it('is fields where it stood, the name first. The others stay as they are, and Done shows it again', async () => {
    expect([names(), document.activeElement === field('Name of the workflow'), root().querySelectorAll('g-lane[data-lane="team"] g-card').length, root().querySelectorAll('g-lane[data-lane="blog"] g-card').length]).toStrictEqual([['Plan', 'Code', 'Fixes', 'PR'], true, 0, 1]);
    expect([...root().querySelectorAll('g-edited-lane .told')].map((one) => one.textContent)).toStrictEqual(['may be skipped', 'asks me first, back to Code, marked from the 9th time']);
    await press('Done');
    expect([isOpen(), root().querySelectorAll('g-lane[data-lane="team"] g-card').length, program.deeds]).toStrictEqual([false, 2, []]);
  });

  it('sends each thing that is written over, without the space around it, and nothing when it is as before', async () => {
    await writes('Name of the workflow', ' Our team ');
    await writes('Who takes part', 'Ann');
    await writes('Name of stage 2', 'Build');
    await writes('Words for the agent at Plan', '/propose now');
    await writes('What PM does at PR', 'merges');
    await writes('What PM does at Plan', ' answers ');
    expect([program.deeds, field('What PM does at Plan').value]).toStrictEqual([[
      change({ what: 'name', name: 'Our team' }), change({ what: 'rename-person', who: 'PM', name: 'Ann' }), change({ what: 'stage', stage: 'code', now: { name: 'Build' } }), change({ what: 'stage', stage: 'plan', now: { say: '/propose now' } }), change({ what: 'does', stage: 'pr', who: 'PM', does: 'merges' }),
    ], 'answers']);
    await ticks(find('g-edited-lane .tick input') as HTMLInputElement);
    expect(program.deeds.at(-1)).toStrictEqual(change({ what: 'agents-move', isOn: false }));
  });

  it('a field says below itself why that cannot be, and Done waits until it was seen. Escape brings back what was there', async () => {
    await writes('Name of stage 2', 'plan');
    await press('Done');
    await answers('Two stages are called "Plan".');
    expect([isOpen(), find('g-edited-lane [role=alert]').textContent, field('Name of stage 2').value, field('Name of stage 2').ariaInvalid, note()]).toStrictEqual([true, 'Two stages are called "Plan".', 'plan', 'true', null]);
    field('Name of stage 2').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await page.whenStable();
    expect([field('Name of stage 2').value, root().querySelector('g-edited-lane [role=alert]')]).toStrictEqual(['Code', null]);
    await writes('Name of stage 2', 'plan');
    await answers('Two stages are called "Plan".');
    field('Name of stage 2').dispatchEvent(new Event('input', { bubbles: true }));
    await page.whenStable();
    expect(root().querySelector('g-edited-lane [role=alert]')).toBeNull();
    await press('Done');
    expect(isOpen()).toBe(false);
  });

  it('one more stage comes between two others or to the end, and its name is written over at once', async () => {
    await presses('g-edited-lane [aria-label="Add a stage after Plan"]');
    expect(program.deeds).toStrictEqual([change({ what: 'add-stage', name: 'New stage', before: 'code' })]);
    await layBoard(CARDS, [teamWith(['Plan', stageWith('New stage', { id: 'n1' }), 'Code', 'PR']), BLOG]);
    await answers();
    expect([names(), document.activeElement === field('Name of stage 2')]).toStrictEqual([['Plan', 'New stage', 'Code', 'PR'], true]);
    await press('Add a stage');
    expect(program.deeds.at(-1)).toStrictEqual(change({ what: 'add-stage', name: 'New stage 2', before: null }));
    await answers('There are at most 24 stages.');
    expect([note(), document.activeElement === field('Name of stage 2')]).toStrictEqual(['There are at most 24 stages.', true]);
  });

  it('a stage goes up and down, and the keyboard goes along. At the end it is on the other arrow', async () => {
    await presses('g-edited-lane [aria-label="Move Code down"]');
    await presses('g-edited-lane [aria-label="Move Fixes up"]');
    await presses('g-edited-lane [aria-label="Move Fixes down"]');
    expect(program.deeds).toStrictEqual([change({ what: 'move-stage', stage: 'code', before: 'pr' }), change({ what: 'move-stage', stage: 'fixes', before: 'code' }), change({ what: 'move-stage', stage: 'fixes', before: null })]);
    await layBoard(CARDS, [teamWith(['Plan', 'Code', 'PR', 'Fixes']), BLOG]);
    await answers();
    expect([names(), document.activeElement?.ariaLabel]).toStrictEqual([['Plan', 'Code', 'PR', 'Fixes'], 'Move Fixes up']);
    await presses('g-edited-lane [aria-label="Move Code up"]');
    await layBoard(CARDS, [teamWith(['Code', 'Plan', 'PR', 'Fixes']), BLOG]);
    await answers();
    expect(document.activeElement?.ariaLabel).toBe('Move Code down');
  });

  it('what is seldom set is under More: it may be skipped, it asks first, where it goes back to, and who comes too often', async () => {
    await presses('g-edited-lane [aria-label="More about Fixes"]');
    const rest = row('fixes').querySelector('.rest');
    const [optional, asks] = [...rest?.querySelectorAll('input') ?? []];
    const [back, often] = [...rest?.querySelectorAll('select') ?? []];
    if (optional === undefined || asks === undefined || back === undefined || often === undefined) throw new Error('something is missing');
    expect([optional.checked, asks.checked, back.value, [...back.options].map((one) => one.text), often.value, [...often.options].at(-1)?.text]).toStrictEqual([false, true, 'code', ['nowhere', 'Plan', 'Code'], '9', 'from the 9th time']);
    await ticks(optional);
    await ticks(asks);
    await chooses(back, 'plan');
    await chooses(back, '');
    await chooses(often, '3');
    await chooses(often, '');
    expect(program.deeds).toStrictEqual([{ optional: true }, { askMe: false }, { backTo: 'plan' }, { backTo: null }, { tooOften: 3 }, { tooOften: null }].map((now) => change({ what: 'stage', stage: 'fixes', now })));
    await presses('g-edited-lane [aria-label="Less about Fixes"]');
    expect(root().querySelector('g-edited-lane .rest')).toBeNull();
    // The first one goes back to none, and behind the last one there is no next.
    await presses('g-edited-lane [aria-label="More about Plan"]');
    expect([...row('plan').querySelectorAll('.rest label')].map((one) => one.firstChild?.nodeName === 'INPUT' ? one.textContent.trim() : one.firstChild?.textContent)).toStrictEqual(['may be skipped', 'ask me before the next', 'Mark who comes again']);
    await presses('g-edited-lane [aria-label="More about PR"]');
    expect(row('pr').textContent).not.toContain('ask me before the next');
  });

  it('a stage where nobody stands goes at once. Of one with cards it is asked where they go', async () => {
    await presses('g-edited-lane [aria-label="More about PR"]');
    await presses('g-edited-lane button', 'Delete this stage');
    expect(program.deeds).toStrictEqual([change({ what: 'drop-stage', stage: 'pr', to: null })]);
    await layBoard(CARDS, [teamWith(['Plan', 'Code', 'Fixes']), BLOG], true);
    await answers();
    expect(note()).toBe('\u201CPR\u201D is gone from Team Undo Alt+Z');
    const asks = async (stage: string): Promise<HTMLSelectElement> => { await presses(`g-edited-lane [aria-label="More about ${stage}"]`); await presses('g-edited-lane button', 'Delete this stage'); return find('g-edited-lane .rest select') as HTMLSelectElement; };
    const to = await asks('Code');
    expect([row('code').querySelector('.rest label')?.firstChild?.textContent, [...to.options].map(({ text }) => text), to.value]).toStrictEqual(['2 stand at \u201CCode\u201D. Where to?', ['Plan', 'Fixes'], 'plan']);
    await press('Keep it');
    expect([program.deeds.length, names().length]).toStrictEqual([1, 3]);
    await presses('g-edited-lane button', 'Delete this stage');
    (find('g-edited-lane .rest select') as HTMLSelectElement).value = 'fixes';
    await press('Delete the stage');
    expect(program.deeds.at(-1)).toStrictEqual(change({ what: 'drop-stage', stage: 'code', to: 'fixes' }));
    await answers('no');
    expect(root().querySelector('g-edited-lane .rest')).not.toBeNull();
    await press('Delete the stage');
    await layBoard([cardWith(1, 'team/plan'), cardWith(2)], [teamWith(['Plan', 'Fixes']), BLOG], true);
    await answers();
    // The first one offers the next, and there is always one left.
    const first = await asks('Plan');
    expect([row('plan').querySelector('.rest label')?.firstChild?.textContent, first.value]).toStrictEqual(['1 stands at \u201CPlan\u201D. Where to?', 'fixes']);
    await layBoard([cardWith(1, 'team/plan'), cardWith(2)], [teamWith(['Plan']), BLOG]);
    await press('Keep it');
    expect([row('plan').textContent.includes('may be skipped'), row('plan').textContent.includes('Delete this stage')]).toStrictEqual([true, false]);
  });
});

it('beside the tick for the agents stands who cannot do that before they are started again, and nobody from another workflow', async () => {
  const told = (): readonly string[] => [...root().querySelectorAll('g-edited-lane header p')].map((one) => one.textContent);
  expect(told()).toStrictEqual(['Every change counts at once']);
  await lay([terminal(1, undefined, { knowsBoard: false }), terminal(2, undefined, { knowsBoard: false }), terminal(3, undefined, { knowsBoard: false })]);
  await layBoard([...CARDS, cardWith(3, 'team/pr')], [TEAM, BLOG]);
  expect(told()).toStrictEqual(['Every change counts at once', 'task 1 and task 3 hear of it when they are started again']);
  await lay([terminal(1), terminal(2, undefined, { knowsBoard: false }), terminal(3, undefined, { knowsBoard: false })]);
  expect(told()).toStrictEqual(['Every change counts at once', 'task 3 hears of it when it is started again']);
});

describe('what the program does not take', () => {
  it('a tick and a choice show again what is there, so the next press means what it says', async () => {
    await presses('g-edited-lane [aria-label="More about Fixes"]');
    const [optional] = [...row('fixes').querySelectorAll<HTMLInputElement>('.rest input')];
    const [back] = [...row('fixes').querySelectorAll('select')];
    if (optional === undefined || back === undefined) throw new Error('something is missing');
    await ticks(optional);
    await answers('This file was changed meanwhile. The board shows it now: do it once more.');
    expect([optional.checked, note()]).toStrictEqual([false, 'This file was changed meanwhile. The board shows it now: do it once more.']);
    await chooses(back, 'plan');
    await answers('no');
    expect(back.value).toBe('code');
    await ticks(field('QA takes part at Plan'));
    await answers('no');
    expect(field('QA takes part at Plan').checked).toBe(true);
    await ticks(optional);
    await answers();
    expect([program.deeds.at(-1), optional.checked]).toStrictEqual([change({ what: 'stage', stage: 'fixes', now: { optional: true } }), true]);
  });

  it('the words of a field go once more with Enter when they were refused, also when somebody has written the same again. The browser says nothing of that', async () => {
    const one = (): HTMLInputElement => field('Name of stage 2');
    const enter = async (): Promise<void> => { one().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await page.whenStable(); };
    const types = (words: string): void => { one().value = words; one().dispatchEvent(new Event('input', { bubbles: true })); };
    await enter();
    // With Enter the browser says it too.
    types('Build');
    await enter();
    one().dispatchEvent(new Event('change', { bubbles: true }));
    const sent = (): number => program.deeds.length;
    expect(sent()).toBe(1);
    await answers('This file was changed meanwhile. The board shows it now: do it once more.');
    await enter();
    expect(sent()).toBe(2);
    await answers('This file was changed meanwhile. The board shows it now: do it once more.');
    types('Build');
    await enter();
    expect(program.deeds).toStrictEqual(Array.from({ length: 3 }, () => change({ what: 'stage', stage: 'code', now: { name: 'Build' } })));
  });
});

describe('the cards of a workflow that is changed', () => {
  it('nobody sees them, so no key is for one of them. Whoever is led to one sees it again', async () => {
    await press('Done');
    find('g-card[data-card="1"] .title').focus();
    await presses('g-lane[data-lane="team"] button', 'Edit');
    program.forget();
    await key('KeyX', ALT);
    expect(program.deeds).toStrictEqual([]);
    await layBoard([{ ...cardWith(1, 'team/code'), awaits: [{ who: 'PM', forMs: 1 }] }, cardWith(2, 'blog/draft')], [TEAM, BLOG]);
    await press('You wait for');
    expect([isOpen(), document.activeElement?.closest<HTMLElement>('g-card')?.dataset.card]).toStrictEqual([false, '1']);
  });

  it('one that stands there below another one has no card, so its stage goes at once', async () => {
    await lay([terminal(1, { kind: 'idle' }, { group: 1 }), terminal(2, { kind: 'idle' }, { group: 1 })]);
    await layBoard([cardWith(1, 'team/code'), cardWith(2, 'team/pr')], [TEAM, BLOG]);
    await presses('g-edited-lane [aria-label="More about PR"]');
    await presses('g-edited-lane button', 'Delete this stage');
    expect(program.deeds).toStrictEqual([change({ what: 'drop-stage', stage: 'pr', to: null })]);
  });
});

describe('those who take part', () => {
  it('the likely next one comes, and the name is written over at once. They go with everything they do', async () => {
    await press('Person');
    expect(program.deeds).toStrictEqual([change({ what: 'add-person', who: 'Lead' })]);
    await layBoard(CARDS, [teamWith(['Plan', 'Code'], ['PM', 'QA', 'Lead']), BLOG]);
    await answers();
    expect([(document.activeElement as HTMLInputElement).value, root().querySelectorAll('g-edited-lane .heads input').length]).toStrictEqual(['Lead', 3]);
    await layBoard(CARDS, [teamWith(['Plan', 'Code'], ['PM', 'QA', 'Lead', 'devops', 'Designer', 'Person']), BLOG]);
    await press('+ Person');
    await answers('no');
    await presses('g-edited-lane [aria-label="QA takes no part any more"]');
    await answers();
    expect([program.deeds.slice(1), note()]).toStrictEqual([[change({ what: 'add-person', who: 'Person 2' }), change({ what: 'drop-person', who: 'QA' })], 'QA takes no part in Team any more Undo Alt+Z']);
  });

  it('a tick says that somebody takes part at a stage, also without a word of what they do', async () => {
    const [plan, code] = [field('QA takes part at Plan'), field('QA takes part at Code')];
    expect([plan.checked, code.checked]).toStrictEqual([true, false]);
    await ticks(plan);
    await ticks(code);
    expect(program.deeds).toStrictEqual([change({ what: 'does', stage: 'plan', who: 'QA', does: null }), change({ what: 'does', stage: 'code', who: 'QA', does: '' })]);
  });
});

describe('the place of it', () => {
  it('a folded lane unfolds for it. Nobody changes what nobody can read, and it goes on when that is mended', async () => {
    await press('Done');
    await presses('g-lane[data-lane="team"] .fold');
    await presses('g-lane[data-lane="team"] button', 'Edit');
    expect([isOpen(), names().length]).toStrictEqual([true, 4]);
    await layBoard(CARDS, [{ ...TEAM, wrong: { why: 'It breaks off.', line: 2 } }, BLOG]);
    expect([isOpen(), [...root().querySelectorAll('g-lane[data-lane="team"] header button')].map((one) => one.textContent)]).toStrictEqual([false, ['', '\u22EF']]);
    await layBoard(CARDS, [TEAM, BLOG]);
    expect(isOpen()).toBe(true);
  });

  it('without room for its columns everything stands below its stage', async () => {
    const isStacked = async (width: number): Promise<boolean> => { Object.defineProperty(find('g-edited-lane'), 'clientWidth', { configurable: true, value: width }); resizeWindow(); await page.whenStable(); return find('g-edited-lane .table').classList.contains('stacked'); };
    expect([await isStacked(1400), await isStacked(700)]).toStrictEqual([false, true]);
    expect(find('g-edited-lane .table').style.getPropertyValue('--cols')).toBe('minmax(190px, 1fr) minmax(210px, 1.5fr) minmax(124px, 190px) minmax(124px, 190px) 78px');
  });
});
