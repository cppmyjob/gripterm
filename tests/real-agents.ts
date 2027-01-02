import path from 'node:path';
import { onTestFinished } from 'vitest';
import type { Hands, Order } from '../packages/testkit/src';
import { type Talk, scriptedAnthropic } from './models/anthropic.ts';
import { claudeEnvironment } from './models/claude-profile.ts';
import { codexEnvironment } from './models/codex-profile.ts';
import { scriptedOpenAi } from './models/openai.ts';
import type { OpenedWindow } from './window.ts';

/** Long enough for a person to see that somebody works, and for the list to show it: a shorter turn passes it by now and then. */
const THINKS_MS = 2000;
/** As a quick person types. What comes faster is taken for a paste, and in a paste Enter begins a new line. */
const BETWEEN_KEYS_MS = 45;
const BEFORE_ENTER_MS = 400;
/** Enough for the slowest screen. */
const LOOKS = 1300;
/** The newest Codex throws away what is written while it begins a new conversation. A person looks first whether it is there. */
const NEW_CONVERSATION_MS = 1500;

const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };

/** The order in a message, and whom it is for, so that every terminal gets an answer of its own. The number tells it from the one before, which is still on the screen. */
const messageFor = (order: Order, name: string, number: number): string => `order:${order} for:${name} message:${number}`;
function orderIn(text: string): { readonly order: string; readonly name: string } {
  const [, order = 'answer', name = ''] = [...text.matchAll(/order:(\w+) for:(\w+)/gu)].at(-1) ?? [];
  return { order, name };
}
export const answerFor = (name: string): string => `This is the answer for ${name}.`;
/** What an agent asks in plain words after `order:wonder`. */
export const QUESTION = 'The price is a third of a second late. Shall I move it to the server?';

/** Two scripted models, and the environment in which both real agents know nobody else. */
export interface Agents {
  readonly env: Readonly<Record<string, string>>;
  /** When a model spoke last. */
  readonly spokeAt: () => number;
  /** What the models were asked, word for word. */
  readonly heard: () => readonly string[];
  /**
   * What a model is asked from now on it does not answer, or only when its conversation begins otherwise, until somebody calls what comes back or the
   * test is over. A turn that is looked at has to last until it was seen, and a busy computer takes longer for that than the models do.
   */
  readonly holds: (whose?: RegExp) => () => void;
  readonly close: () => void;
}

/** What the models say besides the answers everybody gets: after `order:tell`, and when Claude Code wants a title for a conversation. */
interface Words {
  readonly told?: string;
  readonly title?: (words: string) => string;
  /** What a model does in a conversation of its own kind: it calls a tool of Gripterm or says something. Null for one that follows orders. */
  readonly does?: (talk: Talk) => Call | string | null;
}

/** A tool of Gripterm, by its short name. What is none of them becomes a look at the files of the folder, or with `BOTH` that and a new file in the same reply. About the file Claude Code asks. */
export const BOTH = 'both';
export interface Call {
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
}

interface Tool { readonly type: 'tool_use'; readonly id: string; readonly name: string; readonly input: Call['input'] }
const looks = (id: string): Tool => ({ type: 'tool_use', id, name: 'Glob', input: { pattern: '*' } });
const makes = (id: string, file: string): Tool => ({ type: 'tool_use', id, name: 'Write', input: { file_path: file, content: 'hello\n' } });
/** In the first question the model does not know the tools of Gripterm yet, so it looks at something first. */
function toolsFor({ tool, input }: Call, { whole }: Talk, { id, file }: { readonly id: string; readonly file: string }): Tool | readonly Tool[] {
  if (tool === BOTH) return [looks(id), makes(`${id}_too`, file)];
  const name = `mcp__gripterm__${tool}`;
  return whole.includes(name) ? { type: 'tool_use', id, name, input } : looks(id);
}

/** `home` becomes the whole memory of both programs. */
export async function realAgents(home: string, folders: readonly string[], claudeSettings: Readonly<Record<string, unknown>> = {}, { told = '', title, does }: Words = {}): Promise<Agents> {
  let spokeAt = 0;
  let asked = 0;
  const heard: string[] = [];
  const held = new Set<{ readonly whose: RegExp; readonly until: Promise<void> }>();
  const think = async (text: string, { begins, hasResult }: { readonly begins: string; readonly hasResult: boolean }): Promise<{ readonly order: string; readonly name: string }> => {
    // After a No the next order comes together with the news of it.
    heard.push(text);
    const isHeldBy = [...held].filter(({ whose }) => whose.test(begins));
    const said = hasResult && !text.includes('order:') ? { order: 'answer', name: 'the one who was allowed' } : orderIn(text);
    await pause(THINKS_MS);
    for (const { until } of isHeldBy) await until;
    spokeAt = Date.now();
    asked += 1;
    return said;
  };
  const wordsFor = (order: string, name: string): string => ({ tell: told, wonder: `I have looked at it.\n\n${QUESTION}` }[order] ?? answerFor(name));
  const anthropic = await scriptedAnthropic(async ({ text, results, talk }) => {
    const { order, name } = await think([text, ...results.map((one) => one.text)].join('\n'), { begins: talk.begins, hasResult: results.length > 0 });
    const step = does?.(talk) ?? null;
    if (typeof step === 'string') return { type: 'text', text: step };
    const [id, file] = [`tool_${asked}`, path.join(folders[0] ?? home, `file-${asked}.txt`)];
    if (step !== null) return toolsFor(step, talk, { id, file });
    if (order === 'think') return null;
    if (order === 'fail') return { type: 'error', text: 'The service does not like this.' };
    return order === 'ask' ? makes(id, file) : { type: 'text', text: wordsFor(order, name) };
  }, title);
  const openAi = await scriptedOpenAi(async ({ text, results, talk }) => {
    const { order, name } = await think([text, ...results].join('\n'), { begins: talk.begins, hasResult: results.length > 0 });
    const step = does?.(talk) ?? null;
    if (typeof step === 'string') return { type: 'text', text: step };
    if (step !== null) return { type: 'tool', name: step.tool, input: step.input };
    if (order === 'think') return null;
    if (order === 'fail') return { type: 'error', text: 'The service does not like this.' };
    // Not in the folder itself: a newer Codex asks in a repository which copy of it a new conversation is to work in.
    if (order === 'ask') return { type: 'command', command: ['git', 'init', 'made'] };
    return { type: 'text', text: wordsFor(order, name) };
  });
  return {
    env: {
      // A person's own way of allowing things is not asked: here every change needs a yes.
      ...claudeEnvironment({ home: path.join(home, 'claude'), model: anthropic.address, trusted: folders, settings: { permissions: { defaultMode: 'default' }, ...claudeSettings } }),
      ...codexEnvironment({ home: path.join(home, 'codex'), model: openAi.address, trusted: folders }),
    },
    spokeAt: () => spokeAt,
    heard: () => heard,
    holds: (whose = /^/u) => {
      const { promise, resolve } = Promise.withResolvers<undefined>();
      const one = { whose, until: promise };
      held.add(one);
      const goesOn = (): void => { held.delete(one); resolve(undefined); };
      onTestFinished(goesOn);
      return goesOn;
    },
    close: (): void => { anthropic.close(); openAi.close(); },
  };
}

/** What the exam leaves to each agent: its name in the form, its question and its keys. */
export interface RealAgent {
  readonly title: string;
  readonly question: RegExp;
  readonly yes: string;
  readonly anew: string;
}
export const CLAUDE: RealAgent = { title: 'Claude Code', question: /Do you want/u, yes: '1', anew: '/clear' };
export const CODEX: RealAgent = { title: 'Codex', question: /Would you like to run/u, yes: 'y', anew: '/new' };

interface Person extends Hands {
  /** Writes any message and sends it. */
  readonly write: (text: string) => Promise<void>;
  /** When the key that counts was pressed. */
  readonly actedAt: () => number;
}

/** A person at the terminal in front. */
export function handsOf(window: OpenedWindow, agent: RealAgent, name: string): Person {
  let actedAt = 0;
  let messages = 0;
  const { keyboard } = window.page;
  const press = async (key: string): Promise<void> => {
    actedAt = Date.now();
    await keyboard.press(key);
  };
  /** Nobody presses Enter before they see what they have written. On a busy computer that takes a while. */
  const seen = async (text: string): Promise<void> => {
    const plain = (words: string): string => words.replaceAll(/\s/gu, '');
    for (let look = 0; look < LOOKS; look += 1) {
      if (plain(await window.screen()).includes(plain(text))) return;
      await pause(BETWEEN_KEYS_MS);
    }
    throw new Error(`Nobody sees "${text}" in the terminal:\n${await window.screen()}`);
  };
  const write = async (text: string): Promise<void> => {
    // A message that was interrupted may be back in the field.
    await keyboard.press('Control+u');
    await keyboard.type(text, { delay: BETWEEN_KEYS_MS });
    await seen(text);
    await pause(BEFORE_ENTER_MS);
    await press('Enter');
  };
  const pressAtQuestion = async (key: string): Promise<void> => {
    while (!agent.question.test(await window.screen())) await pause(BETWEEN_KEYS_MS);
    await press(key);
  };
  return {
    write,
    say: async (order) => {
      messages += 1;
      await write(messageFor(order, name, messages));
    },
    allow: async () => { await pressAtQuestion(agent.yes); },
    refuse: async () => { await pressAtQuestion('Escape'); },
    interrupt: async () => { await press('Escape'); },
    beginAnew: async () => {
      await write(agent.anew);
      await pause(NEW_CONVERSATION_MS);
    },
    actedAt: () => actedAt,
  };
}
