import { type FileHandle, open } from 'node:fs/promises';
import type { EnvChange, Model, OfModels, Talk, Worked } from '@gripterm/core';
import { fileOf } from './conversation-file';
import { type Line, parsed, textOf } from './story';

/** Nothing of the person or of a folder is started for the question, and nothing of it stays. */
const LIST = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--strict-mcp-config', '--setting-sources', 'user', '--settings', '{"disableAllHooks":true}'];
const QUIET: EnvChange = { CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' };
const QUESTION = `${JSON.stringify({ type: 'control_request', request_id: 'models', request: { subtype: 'initialize' } })}\n`;
/** What the person has set in their settings. The list has a row for that, and it does not say which one it is. */
const THE_USUAL_ONE = 'default';
/** Stronger than the word for one run. */
const EFFORT_OF_THE_SHELL = 'CLAUDE_CODE_EFFORT_LEVEL';

/** So much is read at the end of a conversation: what a command has printed may be long. */
const MOST = 16_777_216;
/** Enough for the line of a call: it is the last one. */
const WINDOW = 1_048_576;
/** The line with the call comes into the file a moment after the call itself. */
const LOOK = { everyMs: 50, times: 40 };
const CALL = 'claudecode/toolUseId';

const inside = (value: unknown): Line => (typeof value === 'object' && value !== null ? value as Line : {});
const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/** Its answer, as soon as that line is whole. */
const answerIn = (printed: string): Line | undefined => printed.split('\n').slice(0, -1).map(parsed).find((line) => line?.type === 'control_response') ?? undefined;

const talk: Talk = (printed) => {
  if (printed === '') return QUESTION;
  return answerIn(printed) === undefined ? '' : null;
};

function modelIn(value: unknown): readonly Model[] {
  const { value: name, resolvedModel, displayName, supportedEffortLevels } = inside(value);
  const id = textOf(name);
  if (id === null || id === THE_USUAL_ONE) return [];
  // It writes a model down without what stands in brackets behind it.
  return [{ id, full: (textOf(resolvedModel) ?? id).replace(/\[.*\]$/u, ''), title: textOf(displayName) ?? id, efforts: listOf(supportedEffortLevels).filter((level) => typeof level === 'string') }];
}

/** The end of a file, line by line, the last one first; nothing when nobody can read it. */
async function lastLines(file: string | null, longest: number): Promise<readonly string[]> {
  if (file === null) return [];
  let handle: FileHandle | null = null;
  try {
    handle = await open(file);
    const { size } = await handle.stat();
    const piece = Buffer.alloc(Math.min(longest, size));
    await handle.read(piece, 0, piece.length, size - piece.length);
    return piece.toString().split('\n').toReversed();
  } catch {
    return [];
  } finally {
    await handle?.close();
  }
}

const workedIn = ({ requestedModel, effort }: Line): Worked => ({ model: textOf(requestedModel), effort: textOf(effort) });
/** An answer of the model. What the program says in its name has no model, and a helper may have another one. */
const isAnswer = (line: Line | null): line is Line => line?.type === 'assistant' && line.isSidechain !== true;

/** The answers after that time, the last one first. */
async function answersAfter(file: string | null, after: number): Promise<readonly Line[]> {
  const lines = (await lastLines(file, MOST)).filter((line) => line.includes('"requestedModel"')).map(parsed);
  return lines.filter(isAnswer).filter(({ timestamp }) => Date.parse(textOf(timestamp) ?? '') > after);
}

const isCall = (id: string) => (line: Line): boolean => listOf(inside(line.message).content).some((piece) => inside(piece).id === id);

export const models: OfModels = {
  all: async ({ ask }) => {
    const answer = answerIn(await ask(LIST, QUIET, talk) ?? '');
    const all = inside(inside(answer?.response).response).models;
    return Array.isArray(all) ? all.flatMap(modelIn) : null;
  },
  start: ({ model, effort }) => ({
    args: [...(model === null ? [] : ['--model', model.id]), ...(effort === null ? [] : ['--effort', effort])],
    env: effort === null ? {} : { [EFFORT_OF_THE_SHELL]: null },
  }),
  last: async (conversation, after, env) => {
    const all = (await answersAfter(fileOf(conversation, env), after)).map(workedIn);
    return { model: all.find(({ model }) => model !== null)?.model ?? null, effort: all.find(({ effort }) => effort !== null)?.effort ?? null };
  },
  caller: async (about, conversation, env) => {
    const id = textOf(about[CALL]);
    for (let look = 0; id !== null && conversation !== null && look < LOOK.times; look += 1) {
      const found = (await lastLines(fileOf(conversation, env), WINDOW)).filter((line) => line.includes(id)).map(parsed).filter(isAnswer).find(isCall(id));
      if (found !== undefined) return workedIn(found);
      await new Promise((resolve) => { setTimeout(resolve, LOOK.everyMs); });
    }
    return { model: null, effort: null };
  },
};
