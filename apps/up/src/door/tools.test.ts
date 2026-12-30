import { describe, expect, it } from 'vitest';
import { instructionsFor, toolsFor } from './tools';

const EIGHT = Array.from({ length: 8 }, (_, number) => `answer${number}`.padEnd(16, 'x'));

describe('what an agent is told at its start', () => {
  it('stands in one line that every model sees whole, also with the longest answers', () => {
    for (const expects of [null, ['passed', 'failed'], EIGHT]) {
      const line = instructionsFor(expects);
      expect([line.length <= 247, line.includes('\n'), line.includes('open_terminal'), (expects ?? []).every((one) => line.includes(one)), line.includes('answer with') === (expects !== null)]).toStrictEqual([true, false, true, true, true]);
    }
  });
});

describe('the tools', () => {
  it('to answer has only the one from whom an answer is expected, with those words to choose from. It is harmless, and to open a terminal is not', () => {
    const [open, answer] = toolsFor({ agents: ['first-agent', 'second-agent'], expects: ['passed', 'failed'] });
    expect([open?.name, answer?.name, toolsFor({ agents: ['first-agent'], expects: null }).map(({ name }) => name)]).toStrictEqual(['open_terminal', 'answer', ['open_terminal']]);
    expect([open?.annotations, answer?.annotations]).toStrictEqual([{ readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }, { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false }]);
    expect(answer?.inputSchema.properties).toStrictEqual({ word: { type: 'string', enum: ['passed', 'failed'], description: 'The one that is right' } });
  });

  it('the first three fields by the alphabet are the agent, the words and the folder: more than these an agent may not show the person it asks', () => {
    const [open] = toolsFor({ agents: ['first-agent'], expects: null });
    expect(Object.keys(open?.inputSchema.properties ?? {}).toSorted().slice(0, 3)).toStrictEqual(['agent', 'first_words', 'folder']);
    expect([open?.inputSchema.required, open?.inputSchema.additionalProperties]).toStrictEqual([['agent', 'folder', 'name'], false]);
  });
});
