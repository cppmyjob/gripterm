import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Address } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { Streams } from './streams';
import { type Standing, type Tool, instructionsFor, toolsFor } from './tools';

/** Far more than the longest words somebody may give to a new agent. */
const LONGEST = 1_048_576;
/** Two versions of the protocol are spoken. The newer one is asked for by its name, and with the older one a talk begins. */
const NEWER = '2026-07-28';
const OLDER = '2025-06-18';

const OK = 200;
const HEARD = 202;
const NO_LETTER = 400;
const WHO_ARE_YOU = 401;
const NOT_YOU = 403;
const NOT_HERE = 404;
const ONLY_LETTERS = 405;
const TOO_LONG = 413;
const FALLEN = 500;
const NO_SUCH_METHOD = -32_601;
const NOT_LIKE_THIS = -32_602;

/** What an agent wants to open. */
export interface Wish {
  readonly agent: string;
  readonly folder: string;
  readonly name: string;
  readonly words: string;
  readonly answers: readonly string[];
  /** It closes by itself when its work is done. */
  readonly closes: boolean;
  /** The model and the effort it is to work with; null for what the agent has not named. */
  readonly model: string | null;
  readonly effort: string | null;
  /** At which stage of the work it works, by its name; null when the agent has not said so. */
  readonly stage: string | null;
  /** What the program of the agent has sent along. */
  readonly about: Readonly<Record<string, unknown>>;
}

/** What came of a wish, for the agent that reads it. */
export interface Said {
  readonly text: string;
  readonly isError: boolean;
}

/** Who does what is asked for here. */
export interface Behind {
  readonly version: string;
  /** The agents of this computer, by their short words. */
  readonly agents: () => readonly string[];
  readonly stand: (terminal: Address) => Standing;
  /** `isGone` tells whether the one who has asked is there no more. */
  readonly open: (by: Address, wish: Wish, isGone: () => boolean) => Promise<Said>;
  readonly answer: (by: Address, word: string) => Promise<Said>;
  /** To the terminal with this number, or to the one that has opened its own. That one works at this `stage` from then on, when one is named. */
  readonly write: (by: Address, to: number | null, text: string, stage: string | null) => Promise<Said>;
  readonly read: (by: Address) => Promise<Said>;
  /** The terminal with this number, which it has opened: when the work there is done, or at once. */
  readonly close: (by: Address, number: number, when: 'done' | 'now') => Promise<Said>;
  /** Its card goes to the stage with this name, and there it waits for somebody, when that is said. */
  readonly moveTo: (by: Address, stage: string, waitsFor: string | undefined) => Promise<Said>;
  /** Its program was given this list the last, and `listens` when it hears by itself that there is another one. */
  readonly knows: (by: Address, tools: readonly string[], listens: boolean) => void;
}

interface Letter {
  readonly id?: number | string | undefined;
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>> | undefined;
}
/** What is known of a call beside its words. */
interface Around {
  /** Whether the one who has asked is there no more. */
  readonly isGone: () => boolean;
  readonly about: Readonly<Record<string, unknown>>;
}
type Reply = { readonly result: unknown } | { readonly error: { readonly code: number; readonly message: string } };

const { record, text, whole, word, oneOf, orMissing, listOf, yesOrNo } = shape;
const isLetter = record<Letter>({ id: orMissing(oneOf<number | string>(whole, text)), method: text, params: orMissing(record<Readonly<Record<string, unknown>>>({})) });
interface OpenArguments { readonly agent: string; readonly folder: string; readonly name: string; readonly first_words?: string | undefined; readonly wait_for?: readonly string[] | undefined; readonly when_done?: 'close' | 'stay' | undefined; readonly model?: string | undefined; readonly reasoning_effort?: string | undefined; readonly stage?: string | undefined }
const asksToOpen = record<OpenArguments>({ agent: text, folder: text, name: text, first_words: orMissing(text), wait_for: orMissing(listOf(text)), when_done: orMissing(word('close', 'stay')), model: orMissing(text), reasoning_effort: orMissing(text), stage: orMissing(text) });
const isAbout = record<Readonly<Record<string, unknown>>>({});
const asksToAnswer = record<{ readonly word: string }>({ word: text });
const asksToWrite = record<{ readonly text: string; readonly to?: string | undefined; readonly stage?: string | undefined }>({ text, to: orMissing(text), stage: orMissing(text) });
const asksToClose = record<{ readonly terminal: string; readonly how?: 'now' | 'when_done' | undefined }>({ terminal: text, how: orMissing(word('now', 'when_done')) });
const asksToHear = record<{ readonly notifications: { readonly toolsListChanged: boolean } }>({ notifications: record<{ readonly toolsListChanged: boolean }>({ toolsListChanged: yesOrNo }) });
const asksToMove = record<{ readonly stage: string; readonly waits_for?: string | undefined }>({ stage: text, waits_for: orMissing(text) });
/** It wants to hear when there is another list of tools. */
const wantsToHear = ({ method, params }: Letter): boolean => method === 'subscriptions/listen' && asksToHear(params) && params.notifications.toolsListChanged;
/** As a terminal is called in what an agent reads. */
const A_TERMINAL = /^\s*t?(\d{1,9})\s*$/iu;

const wrong = (words: string): Said => ({ text: words, isError: true });
/** What the newer version wants to know of every answer. */
const WHOLE = { resultType: 'complete' } as const;
const FRESH = { ...WHOLE, ttlMs: 0, cacheScope: 'private' } as const;

/** The number an agent means; null when it means whoever has opened its own terminal, and undefined when nobody knows which one it means. */
function numberIn(to: string | undefined): number | null | undefined {
  const number = to === undefined ? null : A_TERMINAL.exec(to)?.[1];
  return number === null || number === undefined ? number : Number(number);
}

/** All of what somebody says, or null when it is more than there can be to say. */
async function wordsOf(request: IncomingMessage): Promise<string | null> {
  const pieces: Buffer[] = [];
  let length = 0;
  for await (const piece of request as AsyncIterable<Buffer>) {
    length += piece.length;
    if (length <= LONGEST) pieces.push(piece);
  }
  return length > LONGEST ? null : Buffer.concat(pieces).toString();
}

function letterIn(words: string): Letter | null {
  try {
    const letter: unknown = JSON.parse(words);
    return isLetter(letter) ? letter : null;
  } catch {
    return null;
  }
}

/**
 * The door for the agents that run here. It is no door of the page: it opens with the key
 * of a terminal, to no browser, and only a few things can be asked for.
 */
export class AgentsDoor {
  private readonly _whose: (key: string) => Address | null;
  private readonly _behind: Behind;
  private readonly _streams: Streams;

  /** `whose` tells in which terminal this key is, as long as an agent runs there. `isThere` tells the same of a terminal. */
  constructor(whose: (key: string) => Address | null, behind: Behind, isThere: (terminal: Address) => boolean) {
    this._whose = whose;
    this._behind = behind;
    this._streams = new Streams({ toolsOf: (terminal) => (isThere(terminal) ? this._toolsFor(terminal).map(({ name }) => name) : null), knows: (terminal, tools, listens) => { behind.knows(terminal, tools, listens); } });
  }

  /** The desk is another one now, and there may be something else to ask for. */
  public changed(): void {
    this._streams.changed();
  }

  /** Another program begins in this terminal. */
  public leaves(terminal: Address): void {
    this._streams.leaves(terminal);
  }

  /** Whatever goes wrong here ends with this letter and not with the program: a caller may hang up in the middle of a word. */
  public async hear(request: IncomingMessage, response: ServerResponse): Promise<void> {
    try {
      await this._hear(request, response);
    } catch {
      response.writeHead(FALLEN).end();
    }
  }

  private async _hear(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const words = await wordsOf(request);
    const by = this._whose((request.headers.authorization ?? '').replace(/^Bearer /u, ''));
    const letter = by === null ? null : letterIn(words ?? '');
    const status = this._statusOf(request, { words, by, letter });
    if (status !== OK || by === null || letter === null) { response.writeHead(status, status === ONLY_LETTERS ? { Allow: 'POST' } : {}).end(); return; }
    if (wantsToHear(letter)) this._streams.opens(by, { id: letter.id ?? '', response });
    else await this._reply(by, letter, response);
  }

  private _toolsFor(by: Address): readonly Tool[] {
    return toolsFor({ agents: this._behind.agents(), standing: this._behind.stand(by) });
  }

  private _list(by: Address): Reply {
    const tools = this._toolsFor(by);
    this._streams.gives(by, tools.map(({ name }) => name));
    return { result: { ...FRESH, tools } };
  }

  /** The program of an agent names no page it comes from. A browser always does. */
  private _statusOf({ method, headers }: IncomingMessage, { words, by, letter }: { readonly words: string | null; readonly by: Address | null; readonly letter: Letter | null }): number {
    if (headers.origin !== undefined) return NOT_YOU;
    if (by === null) return WHO_ARE_YOU;
    if (method !== 'POST') return ONLY_LETTERS;
    if (words === null) return TOO_LONG;
    if (letter === null) return NO_LETTER;
    return letter.id === undefined ? HEARD : OK;
  }

  private async _reply(by: Address, letter: Letter, response: ServerResponse): Promise<void> {
    const reply = await this._answer(by, letter, () => response.destroyed);
    const status = 'error' in reply && reply.error.code === NO_SUCH_METHOD ? NOT_HERE : OK;
    response.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ jsonrpc: '2.0', id: letter.id, ...reply }));
  }

  private async _answer(by: Address, { method, params = {} }: Letter, isGone: () => boolean): Promise<Reply> {
    const { version } = this._behind;
    const instructions = instructionsFor(this._behind.stand(by));
    switch (method) {
      case 'initialize': return { result: { protocolVersion: text(params.protocolVersion) ? params.protocolVersion : OLDER, capabilities: { tools: {} }, serverInfo: { name: 'gripterm', version }, instructions } };
      case 'server/discover': return { result: { ...FRESH, supportedVersions: [NEWER], capabilities: { tools: { listChanged: true } }, instructions, _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'gripterm', version } } } };
      case 'tools/list': return this._list(by);
      case 'subscriptions/listen': return { error: { code: NOT_LIKE_THIS, message: 'Only toolsListChanged can be heard here.' } };
      case 'tools/call': return await this._call(by, params, isGone);
      case 'ping': return { result: {} };
      default: return { error: { code: NO_SUCH_METHOD, message: `There is no "${method}" here.` } };
    }
  }

  private async _call(by: Address, { name, arguments: given, _meta: about }: Readonly<Record<string, unknown>>, isGone: () => boolean): Promise<Reply> {
    const said = await this._doneBy(by, String(name), given, { isGone, about: isAbout(about) ? about : {} });
    return said === null ? { error: { code: NOT_LIKE_THIS, message: `There is no tool "${String(name)}".` } } : { result: { ...WHOLE, content: [{ type: 'text', text: said.text }], isError: said.isError } };
  }

  /** What came of a tool; null when there is none of this name. */
  private async _doneBy(by: Address, name: string, given: unknown, around: Around): Promise<Said | null> {
    switch (name) {
      case 'open_terminal': return await this._toOpen(by, given, around);
      case 'answer': return await this._toAnswer(by, given);
      case 'send_message': return await this._toWrite(by, given);
      case 'read_messages': return await this._behind.read(by);
      case 'close_terminal': return await this._toClose(by, given);
      case 'move_to_stage': return await this._toMove(by, given);
      default: return null;
    }
  }

  private async _toOpen(by: Address, given: unknown, { isGone, about }: Around): Promise<Said> {
    if (!asksToOpen(given)) return wrong('Name agent, folder and name, each as a text. first_words, model, reasoning_effort and stage are texts too, wait_for a list of texts, and when_done is stay or close.');
    const { agent, folder, name, first_words: words = '', wait_for: answers = [], when_done: whenDone, model = null, reasoning_effort: effort = null, stage = null } = given;
    return await this._behind.open(by, { agent, folder, name, words, answers, closes: whenDone === 'close', model, effort, stage, about }, isGone);
  }

  private async _toWrite(by: Address, given: unknown): Promise<Said> {
    const to = asksToWrite(given) ? numberIn(given.to) : undefined;
    return asksToWrite(given) && to !== undefined ? await this._behind.write(by, to, given.text, given.stage ?? null) : wrong('Write a text. In "to" name a terminal by its number, for example t12. stage is a text too.');
  }

  private async _toClose(by: Address, given: unknown): Promise<Said> {
    const number = asksToClose(given) ? numberIn(given.terminal) : undefined;
    return asksToClose(given) && typeof number === 'number' ? await this._behind.close(by, number, given.how === 'now' ? 'now' : 'done') : wrong('Name the terminal by its number, for example t12. how is when_done or now.');
  }

  private async _toMove(by: Address, given: unknown): Promise<Said> {
    return asksToMove(given) ? await this._behind.moveTo(by, given.stage, given.waits_for) : wrong('Name the stage. waits_for is a text too.');
  }

  private async _toAnswer(by: Address, given: unknown): Promise<Said> {
    return asksToAnswer(given) ? await this._behind.answer(by, given.word) : wrong('Name the word.');
  }
}
