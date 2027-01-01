import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, realAgents } from './real-agents.ts';
import { BoardHands, fileOf, leaveOnDisk } from './the-board.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** How workflows come to the board, and how they are changed there. Nobody runs here: all terminals have ended. No workflow is taken off: its file would lie in the bin of the person at this computer. */
const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-flows-')));
const at = (way: string): string => path.join(root, way);
let agents: Agents;
let window: OpenedWindow;
let board: BoardHands;

beforeAll(async () => {
  mkdirSync(at('work'));
  leaveOnDisk({ data: at('data'), folder: at('work'), agent: 'codex' }, ['one', 'two', 'three'].map((name) => ({ name, is: 'ended' })));
  rmSync(at('data/workflows'), { recursive: true });
  agents = await realAgents(root, [at('work')]);
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: agents.env });
  await window.page.setViewportSize({ width: 1536, height: 1000 });
  board = new BoardHands(window);
  await window.page.keyboard.press('Alt+a');
  await vi.waitUntil(async () => await board.isOpen(), SOON);
});
afterAll(async () => {
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

const cells = async (): Promise<readonly string[]> => await board.cells();
const text = async (selector: string): Promise<string> => (await window.page.locator(selector).first().innerText()).replaceAll(/\s+/gu, ' ').trim();
/** The stages on the diagram that grows, and those of a lane on the board. */
const drawn = async (): Promise<readonly string[]> => await window.page.locator('g-new-workflow .box b').allInnerTexts();
const stages = async (lane: string): Promise<readonly string[]> => await window.page.locator(`g-lane[data-lane="${lane}"] .box b`).allInnerTexts();
const put = async (): Promise<void> => { await window.page.locator('g-new-workflow button', { hasText: 'Put it on the board' }).click(); await expect.poll(async () => await window.page.locator('g-new-workflow').count(), SOON).toBe(0); };
const wants = async (): Promise<void> => { await window.page.locator('g-board .tools button', { hasText: 'New workflow' }).click(); };
const edit = async (lane: string): Promise<void> => { await window.page.locator(`g-lane[data-lane="${lane}"] button`, { hasText: 'Edit' }).click(); };
const done = async (): Promise<void> => { await window.page.locator('g-edited-lane button', { hasText: 'Done' }).click(); await expect.poll(async () => await window.page.locator('g-edited-lane').count(), SOON).toBe(0); };
const names = async (): Promise<readonly string[]> => await window.page.locator('g-edited-lane .box input').evaluateAll((all) => all.map((one) => (one as unknown as { readonly value: string }).value));
/** What stands in the field that has the keyboard. */
const writesIn = async (): Promise<string> => await window.page.evaluate("document.activeElement.value ?? ''");
const kept = (workflow: string): readonly string[] => fileOf(at('data'), workflow).stages.map(({ name }) => name);

/** As somebody would write about it, with the names of real agents and commands in it. */
const ARTICLE = `---
title: "How we work with agents: from a ticket to a release"
---

Claude Code makes a plan first, and Codex looks at it. Here is what we wanted:

1. Less waiting.
2. Fewer mistakes.

## Before we begin

You need both, and an account for each.

## 1. Plan

Everything begins with \`/make-plan\`. When something is not clear, I ask the PM.

## 2. Plan review

For a small ticket you can skip this stage. Codex reads the plan, and the lead does too.

### What it looks for

1. Gaps.
2. Contradictions.

## 3. Code

\`\`\`
## 4. This is no stage
\`\`\`

At 3 PM this can lead to trouble, so lead the way slowly.

## 4. Code review

A skill, \`/review-the-code\`, does it. The PM answers questions.

## 5. Release

The lead merges, and then QA looks at it.

## What is next

More of the same.
`;

describe('the first time', () => {
  it('the board begins with the place for a workflow: three lines, and a terminal is carried to one of them', async () => {
    const { page } = window;
    expect(await text('g-board .tools')).toBe('Board 3 terminals, 0 workflows');
    await page.locator('g-new-workflow textarea').click();
    await page.keyboard.type('Plan\nBuild\nCheck');
    await expect.poll(drawn, SOON).toStrictEqual(['Plan', 'Build', 'Check']);
    expect([readdirSync(at('data')).includes('workflows'), await text('g-new-workflow .found')]).toStrictEqual([false, '3 stages from the lines.']);
    await put();
    await board.carry(1, 'my-workflow/build');
    await expect.poll(cells, SOON).toStrictEqual(['my-workflow/build: 1', '-: 2 3']);
    expect(kept('my-workflow')).toStrictEqual(['Plan', 'Build', 'Check']);
    await board.carry(2, 'my-workflow/build');
    await expect.poll(cells, SOON).toStrictEqual(['my-workflow/build: 1 2', '-: 3']);
  });
});

describe('a text that was not written for it', () => {
  it('an article: its stages are found, two are not wanted, and it stands above the other', async () => {
    const { page } = window;
    await wants();
    await page.locator('g-new-workflow textarea').fill(ARTICLE);
    await expect.poll(drawn, SOON).toStrictEqual(['Plan', 'Plan review', 'Code', 'Code review', 'Release']);
    expect(await text('g-new-workflow .found')).toBe('5 stages from the numbered headings. PM, Lead, and QA take part.');
    expect(await page.evaluate("[...document.querySelectorAll('g-new-workflow .step')].map((step) => [...step.querySelectorAll('.cards')].map((cell) => (cell.querySelector('.part') === null ? '-' : 'o')).join(''))")).toStrictEqual(['o--', '-o-', '---', 'o--', '-oo']);
    await page.locator('g-new-workflow .who', { hasText: 'QA' }).hover();
    await page.locator('[aria-label="Leave out QA"]').click();
    await page.locator('g-new-workflow .step', { hasText: 'Plan review' }).hover();
    await page.locator('[aria-label="Leave out Plan review"]').click();
    await expect.poll(async () => await text('g-new-workflow .found'), SOON).toBe('4 stages from the numbered headings. PM and Lead take part. 2 left out. Take all');
    await page.locator('#flow-name').fill('Our way');
    await put();
    expect([await page.locator('g-lane h3').allInnerTexts(), await stages('our-way'), await page.locator('g-lane[data-lane="our-way"] .heads .who').allInnerTexts()]).toStrictEqual([['Our way', 'My workflow'], ['Plan', 'Code', 'Code review', 'Release'], ['You', 'PM', 'Lead']]);
    expect(JSON.parse(readFileSync(at('data/workflows/our-way.json'), 'utf8'))).toMatchObject({ stages: [{ say: '/make-plan' }, {}, { say: '/review-the-code' }, {}] });
  });

  it('a file is opened or let go on the board. A broken one says where, and is mended there', async () => {
    const { page } = window;
    writeFileSync(at('good.md'), '1. Write\n2. Read it again\n3. Send\n');
    writeFileSync(at('bad.json'), '{\n  "stages": [\n    "Plan"\n    "Code"\n  ]\n}');
    await wants();
    await page.locator('g-new-workflow input[type=file]').setInputFiles(at('bad.json'));
    await expect.poll(async () => await text('g-new-workflow .found'), SOON).toBe('Line 4: A comma is missing before this, or a bracket is.');
    expect(await page.locator('g-new-workflow button.main').isDisabled()).toBe(true);
    await page.locator('g-new-workflow textarea').focus();
    // Behind "Plan" in the third line.
    await page.evaluate("((field) => { const at = field.value.indexOf('\"Plan\"') + 6; field.setSelectionRange(at, at); })(document.activeElement)");
    await page.keyboard.type(',');
    await expect.poll(drawn, SOON).toStrictEqual(['Plan', 'Code']);
    await page.locator('g-new-workflow input[type=file]').setInputFiles(at('good.md'));
    await expect.poll(async () => [await text('g-new-workflow .found'), await page.locator('#flow-name').inputValue()], SOON).toStrictEqual(['3 stages from the numbered list.', 'good']);
    await page.locator('g-new-workflow button', { hasText: 'Cancel' }).click();
    await page.evaluate(`(() => {
      const brought = new DataTransfer();
      brought.items.add(new File(['Draft\\nPublish'], 'post.txt'));
      for (const kind of ['dragover', 'drop']) document.querySelector('g-board .rolls').dispatchEvent(new DragEvent(kind, { bubbles: true, cancelable: true, dataTransfer: brought }));
    })()`);
    await expect.poll(async () => [await drawn(), await page.locator('#flow-name').inputValue()], SOON).toStrictEqual([['Draft', 'Publish'], 'post']);
    await page.locator('g-new-workflow button', { hasText: 'Cancel' }).click();
    expect(readdirSync(at('data/workflows')).toSorted()).toStrictEqual(['my-workflow.json', 'our-way.json']);
  });
});

describe('a workflow that is changed', () => {
  it('a name, one more stage, a step down. A stage with terminals goes when it is said where they go, and each step is taken back', async () => {
    const { page } = window;
    await edit('my-workflow');
    await page.locator('[aria-label="Name of stage 3"]').fill('Look at it');
    await page.keyboard.press('Enter');
    await expect.poll(() => kept('my-workflow'), SOON).toStrictEqual(['Plan', 'Build', 'Look at it']);
    await page.locator('[aria-label="Add a stage after Plan"]').click();
    await expect.poll(writesIn, SOON).toBe('New stage');
    await page.keyboard.type('Design');
    await page.keyboard.press('Tab');
    await expect.poll(() => kept('my-workflow'), SOON).toStrictEqual(['Plan', 'Design', 'Build', 'Look at it']);
    await page.locator('[aria-label="Move Design down"]').click();
    await expect.poll(names, SOON).toStrictEqual(['Plan', 'Build', 'Design', 'Look at it']);
    // The keyboard has gone along with it.
    await page.keyboard.press('Enter');
    await expect.poll(names, SOON).toStrictEqual(['Plan', 'Build', 'Look at it', 'Design']);

    await page.locator('[aria-label="More about Build"]').click();
    await page.locator('g-edited-lane button', { hasText: 'Delete this stage' }).click();
    expect(await text('g-edited-lane .rest label')).toContain('2 stand at \u201CBuild\u201D. Where to?');
    await page.locator('g-edited-lane .rest select').selectOption({ label: 'Design' });
    await page.locator('g-edited-lane button', { hasText: 'Delete the stage' }).click();
    await expect.poll(() => kept('my-workflow'), SOON).toStrictEqual(['Plan', 'Look at it', 'Design']);
    await done();
    const [design] = (await cells()).filter((cell) => cell.startsWith('my-workflow'));
    expect(design).toMatch(/^my-workflow\/[^/]+: 1 2$/u);
    await page.keyboard.press('Alt+z');
    await expect.poll(cells, SOON).toStrictEqual(['my-workflow/build: 1 2', '-: 3']);
    for (let step = 0; step < 5; step += 1) await page.keyboard.press('Alt+z');
    await expect.poll(() => kept('my-workflow'), SOON).toStrictEqual(['Plan', 'Build', 'Check']);
    expect(await cells()).toStrictEqual(['my-workflow/build: 1 2', '-: 3']);
  });

  it('who takes part: added, called by their name, told what they do, and taken away. A name that is taken says so', async () => {
    const { page } = window;
    await edit('our-way');
    await page.locator('g-edited-lane .join').click();
    await expect.poll(writesIn, SOON).toBe('QA');
    await page.keyboard.type('Ann');
    await page.keyboard.press('Enter');
    await page.locator('[aria-label="What Ann does at Release"]').fill('watches it');
    await page.keyboard.press('Enter');
    const people = (): unknown => (JSON.parse(readFileSync(at('data/workflows/our-way.json'), 'utf8')) as { readonly people: unknown }).people;
    await expect.poll(people, SOON).toStrictEqual(['PM', 'Lead', 'Ann']);
    await page.locator('[aria-label="Name of stage 2"]').fill('plan');
    await page.keyboard.press('Enter');
    await expect.poll(async () => await text('g-edited-lane [role=alert]'), SOON).toBe('Two stages are called "plan".');
    await page.keyboard.press('Escape');
    expect(await page.locator('[aria-label="Name of stage 2"]').inputValue()).toBe('Code');
    await page.locator('[aria-label="PM takes no part any more"]').click();
    await expect.poll(people, SOON).toStrictEqual(['Lead', 'Ann']);
    await done();
    expect([await page.locator('g-lane[data-lane="our-way"] .heads .who').allInnerTexts(), (await page.locator('g-lane[data-lane="our-way"] .does').allInnerTexts()).filter((words) => words !== '')]).toStrictEqual([['You', 'Lead', 'Ann'], ['watches it']]);
  });

  it('its file stands beside the board and follows. Read again it gives the same workflow', async () => {
    const { page } = window;
    await page.locator('g-lane[data-lane="our-way"] .dots').click();
    await page.locator('g-menu button', { hasText: 'Show its file' }).click();
    const shown = async (): Promise<string> => (await page.locator('g-workflow-file pre').innerText()).trim();
    const written = (): string => readFileSync(at('data/workflows/our-way.json'), 'utf8').trim();
    await expect.poll(shown, SOON).toBe(written());
    expect(await text('g-workflow-file .path')).toBe(at('data/workflows/our-way.json').replaceAll('/', path.sep));
    await edit('our-way');
    await page.locator('[aria-label="Words for the agent at Code"]').fill('/build it');
    await page.keyboard.press('Enter');
    await expect.poll(shown, SOON).toContain('"say": "/build it"');
    await done();
    await page.locator('g-workflow-file button', { hasText: 'Copy' }).click();
    await wants();
    await page.locator('g-new-workflow textarea').fill(await page.evaluate('navigator.clipboard.readText()'));
    await put();
    const parts = async (lane: string): Promise<unknown> => [await stages(lane), await page.locator(`g-lane[data-lane="${lane}"] .say`).allTextContents(), await page.locator(`g-lane[data-lane="${lane}"] .cards.with`).allInnerTexts()];
    expect(await parts('our-way-2')).toStrictEqual(await parts('our-way'));
    await page.locator('g-workflow-file button', { hasText: 'Close' }).click();
    // One that is broken by hand is shown with the line, and nobody changes it on the board.
    writeFileSync(at('data/workflows/our-way-2.json'), '{\n  "stages": [\n    "Plan"\n    "Code"\n  ]\n}');
    await expect.poll(async () => await page.locator('g-lane[data-lane="our-way-2"] .wrong').count(), SOON).toBe(1);
    await page.locator('g-lane[data-lane="our-way-2"] .dots').click();
    await page.locator('g-menu button', { hasText: 'Show its file' }).click();
    await expect.poll(async () => await text('g-workflow-file .bad'), SOON).toBe('"Code"');
    expect(await page.locator('g-lane[data-lane="our-way-2"] button', { hasText: 'Edit' }).count()).toBe(0);
  });
});
