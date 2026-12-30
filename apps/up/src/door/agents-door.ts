import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Address } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { instructionsFor, toolsFor } from './tools';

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
  /** The answers somebody waits for from the agent in this terminal; null when nobody does. */
  readonly expects: (terminal: Address) => readonly string[] | null;
  /** `isGone` tells whether the one who has asked is there no more. */
  readonly open: (by: Address, wish: Wish, isGone: () => boolean) => Promise<Said>;
  readonly answer: (by: Address, word: string) => Promise<Said>;
}

interface Letter {
  readonly id?: number | string | undefined;
  readonly method: string;
  readonly params?: Readonly<Record<string, unknown>> | undefined;
}
type Reply = { readonly result: unknown } | { readonly error: { readonly code: number; readonly message: string } };

const { record, text, whole, oneOf, orMissing, listOf } = shape;
const isLetter = record<Letter>({ id: orMissing(oneOf<number | string>(whole, text)), method: text, params: orMissing(record<Readonly<Record<string, unknown>>>({})) });
interface OpenArguments { readonly agent: string; readonly folder: string; readonly name: string; readonly first_words?: string | undefined; readonly wait_for?: readonly string[] | undefined }
const asksToOpen = record<OpenArguments>({ agent: text, folder: text, name: text, first_words: orMissing(text), wait_for: orMissing(listOf(text)) });
const asksToAnswer = record<{ readonly word: string }>({ word: text });

const wrong = (words: string): Said => ({ text: words, isError: true });
/** What the newer version wants to know of every answer. */
const WHOLE = { resultType: 'complete' } as const;
const FRESH = { ...WHOLE, ttlMs: 0, cacheScope: 'private' } as const;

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
 * of a terminal, to no browser, and only two things can be asked for.
 */
export class AgentsDoor {
  private readonly _whose: (key: string) => Address | null;
  private readonly _behind: Behind;

  /** `whose` tells in which terminal this key is, as long as an agent runs there. */
  constructor(whose: (key: string) => Address | null, behind: Behind) {
    this._whose = whose;
    this._behind = behind;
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
    await this._reply(by, letter, response);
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
    const expects = this._behind.expects(by);
    const instructions = instructionsFor(expects);
    switch (method) {
      case 'initialize': return { result: { protocolVersion: text(params.protocolVersion) ? params.protocolVersion : OLDER, capabilities: { tools: {} }, serverInfo: { name: 'gripterm', version }, instructions } };
      case 'server/discover': return { result: { ...FRESH, supportedVersions: [NEWER], capabilities: { tools: {} }, instructions, _meta: { 'io.modelcontextprotocol/serverInfo': { name: 'gripterm', version } } } };
      case 'tools/list': return { result: { ...FRESH, tools: toolsFor({ agents: this._behind.agents(), expects }) } };
      case 'tools/call': return await this._call(by, params, isGone);
      case 'ping': return { result: {} };
      default: return { error: { code: NO_SUCH_METHOD, message: `There is no "${method}" here.` } };
    }
  }

  private async _call(by: Address, { name, arguments: given }: Readonly<Record<string, unknown>>, isGone: () => boolean): Promise<Reply> {
    if (name !== 'open_terminal' && name !== 'answer') return { error: { code: NOT_LIKE_THIS, message: `There is no tool "${String(name)}".` } };
    const said = name === 'answer' ? await this._toAnswer(by, given) : await this._toOpen(by, given, isGone);
    return { result: { ...WHOLE, content: [{ type: 'text', text: said.text }], isError: said.isError } };
  }

  private async _toOpen(by: Address, given: unknown, isGone: () => boolean): Promise<Said> {
    if (!asksToOpen(given)) return wrong('Name agent, folder and name, each as a text. first_words is a text too, and wait_for a list of texts.');
    const { agent, folder, name, first_words: words = '', wait_for: answers = [] } = given;
    return await this._behind.open(by, { agent, folder, name, words, answers }, isGone);
  }

  private async _toAnswer(by: Address, given: unknown): Promise<Said> {
    return asksToAnswer(given) ? await this._behind.answer(by, given.word) : wrong('Name the word.');
  }
}
