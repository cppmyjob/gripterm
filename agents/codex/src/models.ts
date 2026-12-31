import { type FileHandle, open } from 'node:fs/promises';
import type { Ask, Model, OfModels, Worked } from '@gripterm/core';
import { fileOf } from './conversation-file';
import { type Row, SERVER, isRow, listFrom, parsed, textOf } from './server';

/** For its whole list it asks its service. It is not to answer for this computer when the person calls it from somewhere else. */
const START = { args: [...SERVER, '-c', 'features.remote_control=false'] };
/** More than any list has. */
const MOST_MODELS = 1000;
/** So much is read at the end of a conversation: what a command has printed since the last turn began may be long. */
const MOST = 16_777_216;
/** What it sends along with the call of a tool. */
const TURN = 'x-codex-turn-metadata';

const inside = (value: unknown): Row => (isRow(value) ? value : {});

function modelIn({ id, model, displayName, hidden, supportedReasoningEfforts: levels }: Row): readonly Model[] {
  const name = textOf(model) ?? textOf(id);
  if (name === null || hidden === true) return [];
  const efforts = (Array.isArray(levels) ? levels as readonly unknown[] : []).map((level) => textOf(inside(level).reasoningEffort)).filter((level) => level !== null);
  return [{ id: name, full: name, title: textOf(displayName) ?? name, efforts }];
}

/** The end of its file, line by line, the last one first; nothing when nobody can read it. */
async function lastLines(file: string | null): Promise<readonly string[]> {
  if (file === null) return [];
  let handle: FileHandle | null = null;
  try {
    handle = await open(file);
    const { size } = await handle.stat();
    const piece = Buffer.alloc(Math.min(MOST, size));
    await handle.read(piece, 0, piece.length, size - piece.length);
    return piece.toString().split('\n').toReversed();
  } catch {
    return [];
  } finally {
    await handle?.close();
  }
}

const list = async (ask: Ask): Promise<readonly Row[] | null> => await listFrom(ask, START, { method: 'model/list', most: MOST_MODELS });

export const models: OfModels = {
  // The first two of its servers on a computer may fall over each other while they make its database.
  all: async ({ ask }) => (await list(ask) ?? await list(ask))?.flatMap(modelIn) ?? null,
  start: ({ model, effort }) => ({ args: [...(model === null ? [] : ['-m', model.id]), ...(effort === null ? [] : ['-c', `model_reasoning_effort="${effort}"`])], env: {} }),
  // At the beginning of every turn it writes down what that goes with.
  last: async (conversation, after, env): Promise<Worked> => {
    const turns = (await lastLines(fileOf(conversation, env))).filter((line) => line.includes('"turn_context"')).map(parsed);
    const last = turns.find(({ type, timestamp }) => type === 'turn_context' && Date.parse(textOf(timestamp) ?? '') > after);
    const { model, effort } = inside(last?.payload);
    return { model: textOf(model), effort: textOf(effort) };
  },
  caller: async (about) => {
    const { model, reasoning_effort: effort } = inside(about[TURN]);
    return await Promise.resolve({ model: textOf(model), effort: textOf(effort) });
  },
};
