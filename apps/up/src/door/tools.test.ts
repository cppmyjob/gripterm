import { describe, expect, it } from 'vitest';
import { type Standing, instructionsFor, toolsFor } from './tools';

const EIGHT = Array.from({ length: 8 }, (_, number) => `answer${number}`.padEnd(16, 'x'));

const ALONE: Standing = { answers: null, expects: null, closes: false, isOpened: false };
/** Another agent has opened its terminal, and waits for these words. */
const opened = (expects: readonly string[] | null = null, over: Partial<Standing> = {}): Standing => ({ ...ALONE, isOpened: true, answers: expects, expects, ...over });
const names = (standing: Standing): readonly string[] => toolsFor({ agents: ['first-agent'], standing }).map(({ name }) => name);

describe('what an agent is told at its start', () => {
  it.each([[null], [['passed', 'failed']], [EIGHT]])('stands in one line that every model sees whole, also with the longest answers: %j', (expects) => {
    for (const closes of [false, true]) {
      const line = instructionsFor(opened(expects, { closes }));
      expect([line.length <= 247, line.includes('\n'), line.includes('another terminal') && !line.includes('open_terminal'), line.includes('send_message'), (expects ?? []).every((one) => line.includes(one)), line.includes('answer with') === (expects !== null), line.includes('closes')]).toStrictEqual([true, false, true, true, true, true, closes]);
    }
  });

  it('is nothing about others where the person has opened the terminal', () => {
    expect(instructionsFor(ALONE)).toBe('You run in Gripterm. When the person wants a terminal opened, or work handed to another agent, call open_terminal. close_terminal closes one that you have opened.');
  });
});

describe('an agent whose work the person follows by its stages', () => {
  const WORK = { stages: ['Plan', 'Code', 'Code review'], people: ['PM', 'QA'] };
  const described = (work: Standing['work']): string => toolsFor({ agents: [], standing: { ...ALONE, work } }).find(({ name }) => name === 'move_to_stage')?.description ?? '';

  it('reads so in the first line, which every model sees whole', () => {
    const line = instructionsFor({ ...ALONE, work: { stages: [], people: [] } });
    expect([line.length <= 247, line.endsWith('The person follows this work by its stages: call move_to_stage before you begin the next one.'), line.includes('open_terminal') && line.includes('close_terminal')]).toStrictEqual([true, true, true]);
  });

  it('has a harmless tool to say where it is, and hears from it which stages there are and who takes part', () => {
    expect(names({ ...ALONE, work: WORK })).toStrictEqual(['open_terminal', 'send_message', 'read_messages', 'close_terminal', 'move_to_stage']);
    const tool = toolsFor({ agents: [], standing: { ...ALONE, work: WORK } }).at(-1);
    expect([tool?.annotations, tool?.inputSchema.required, Object.keys(tool?.inputSchema.properties ?? {})]).toStrictEqual([{ readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }, ['stage'], ['stage', 'waits_for']]);
    expect(described(WORK)).toMatch(/These are the stages, in their order: Plan, Code, Code review\. Beside the person take part: PM, QA\.$/u);
    expect(described({ ...WORK, people: [] })).toMatch(/Code review\.$/u);
    expect(described({ stages: [], people: [] })).toMatch(/has put this terminal into no workflow you hear that, and just go on\.$/u);
  });

  it('can name the stage of one it opens, or of one it gives new work to. Nobody else is asked for it', () => {
    const fields = (standing: Standing, tool: string): readonly string[] => Object.keys(toolsFor({ agents: ['first-agent'], standing }).find(({ name }) => name === tool)?.inputSchema.properties ?? {});
    const followed = { ...ALONE, work: WORK };
    expect([followed, ALONE, opened()].map((standing) => ['open_terminal', 'send_message'].map((tool) => fields(standing, tool).includes('stage')))).toStrictEqual([[true, true], [false, false], [false, false]]);
    // What the person is asked about stands before it: an agent may show them no more than three fields.
    expect(fields(followed, 'open_terminal').toSorted().slice(0, 3)).toStrictEqual(['agent', 'first_words', 'folder']);
  });

  it('what matters comes before the names: the program of an agent shows its model no more than two thousand signs', () => {
    const many = { stages: Array.from({ length: 24 }, (_, place) => `${place} `.padEnd(48, 'x')), people: Array.from({ length: 12 }, (_, place) => `${place} `.padEnd(48, 'y')) };
    const before = described(many).indexOf('0 x');
    expect([before > 0, before < 600]).toStrictEqual([true, true]);
  });
});

it('the tool that opens a terminal says that a model can be named, and which ones there are says only a refusal: the program of an agent reads this once, at its start', () => {
  const [open] = toolsFor({ agents: ['first-agent'], standing: ALONE });
  expect(Object.keys(open?.inputSchema.properties ?? {})).toStrictEqual(['agent', 'folder', 'name', 'first_words', 'model', 'reasoning_effort', 'wait_for', 'when_done']);
  expect(open?.description).toContain('It works with the model and the effort you work with, when it is an agent of your kind. You may name others: when there is no such one, you hear which there are.');
});

describe('the tools', () => {
  it('to answer has only the one from whom an answer is expected, with those words to choose from. It is harmless, and to open a terminal is not', () => {
    const [open] = toolsFor({ agents: ['first-agent', 'second-agent'], standing: ALONE });
    const answer = toolsFor({ agents: ['first-agent'], standing: opened(['passed', 'failed']) }).at(-1);
    // Whoever was opened by an agent opens none itself.
    expect([open?.name, answer?.name, names(ALONE), names(opened())]).toStrictEqual(['open_terminal', 'answer', ['open_terminal', 'send_message', 'read_messages', 'close_terminal'], ['send_message', 'read_messages']]);
    // It may have answered already. When somebody writes to it another answer is expected, and an agent looks for its tools only once.
    expect(names(opened(['passed'], { expects: null }))).toContain('answer');
    expect([open?.annotations, answer?.annotations]).toStrictEqual([{ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }, { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }]);
    expect(answer?.inputSchema.properties).toStrictEqual({ word: { type: 'string', enum: ['passed', 'failed'], description: 'The one that is right' } });
  });

  it('the first three fields by the alphabet are the agent, the words and the folder: more than these an agent may not show the person it asks', () => {
    const [open] = toolsFor({ agents: ['first-agent'], standing: ALONE });
    expect(Object.keys(open?.inputSchema.properties ?? {}).toSorted().slice(0, 3)).toStrictEqual(['agent', 'first_words', 'folder']);
    expect([open?.inputSchema.required, open?.inputSchema.additionalProperties]).toStrictEqual([['agent', 'folder', 'name'], false]);
    expect(open?.inputSchema.properties.when_done).toMatchObject({ type: 'string', enum: ['stay', 'close'] });
  });

  it('to write, to read and to close what the agent has opened itself are harmless too', () => {
    const [, send, read, close] = toolsFor({ agents: ['first-agent'], standing: ALONE });
    const HARMLESS = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
    expect([send?.annotations, send?.inputSchema.required, read?.annotations, read?.inputSchema.properties]).toStrictEqual([HARMLESS, ['text'], HARMLESS, {}]);
    expect([close?.annotations, close?.inputSchema.required, close?.inputSchema.properties.how]).toMatchObject([{ ...HARMLESS, idempotentHint: true }, ['terminal'], { enum: ['when_done', 'now'] }]);
  });

  it('an agent may look for messages in the middle of a long piece of work, and whoever opens a terminal is told to ask for that', () => {
    const [open, , read] = toolsFor({ agents: ['first-agent'], standing: ALONE });
    expect([open, read].map((tool) => /between (?:its|two) steps/u.test(tool?.description ?? ''))).toStrictEqual([true, true]);
  });

  it('whoever closes by itself after its answer is told so, and that it need do nothing for that', () => {
    const says = (closes: boolean): boolean | undefined => toolsFor({ agents: ['first-agent'], standing: opened(['passed'], { closes }) }).at(-1)?.description.includes('closes by itself');
    expect([says(true), says(false)]).toStrictEqual([true, false]);
  });
});
