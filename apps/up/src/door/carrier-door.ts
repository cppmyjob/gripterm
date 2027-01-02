import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Address } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import type { Carriers, Done } from '../desk/carriers';
import { NO_LETTER, OK, ONLY_LETTERS, knock, letterIn, withCare } from './knock';

/** Somebody else does that there. */
const ANOTHER_ONE = 409;

const { record, text, whole, oneOf, orNull, yesOrNo } = shape;
const isDone = record<Done>({ order: whole, isDelivered: yesOrNo });
/** `first` is the conversation its program has begun with, and `id` the one it is in now. */
interface Names { readonly first: string; readonly id: string }
const NAMES = { first: text, id: text };
/** It asks what it is to do, and waits for that. */
type Asks = Names & { readonly done: Done | null };
/** A tool has come to its end, and its agent can hear something. It waits until it knows whether something comes. */
type Hears = Names & { readonly hears: true };
/** It says something of which it expects no answer: that the conversation is over, what has come of words for its own agent, and whether a message was let in. */
type Leaves = Names & { readonly left: string };
type Tells = Names & { readonly since: Done };
type Comes = Names & { readonly came: number };
type Misses = Names & { readonly missed: number };
type Letter = Asks | Comes | Hears | Leaves | Misses | Tells;
const isTrue = (value: unknown): value is true => value === true;
const isLetter = oneOf<Letter>(
  record<Tells>({ ...NAMES, since: isDone }), record<Leaves>({ ...NAMES, left: text }), record<Comes>({ ...NAMES, came: whole }), record<Misses>({ ...NAMES, missed: whole }),
  record<Hears>({ ...NAMES, hears: isTrue }), record<Asks>({ ...NAMES, done: orNull(isDone) }),
);

type Behind = Pick<Carriers, 'asks' | 'comes' | 'hears' | 'leaves' | 'misses' | 'tells'>;

/**
 * The door for the addition to the program of an agent that brings messages. It opens with the
 * key of a terminal, like that of the agents, and nothing can be asked for there but what to do
 * next. What an agent writes never comes in here.
 */
export class CarrierDoor {
  private readonly _whose: (key: string) => Address | null;
  private readonly _behind: Behind;

  constructor(whose: (key: string) => Address | null, behind: Behind) {
    this._whose = whose;
    this._behind = behind;
  }

  public async hear(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const gone = new AbortController();
    response.on('close', () => { gone.abort(); });
    await withCare(response, async () => {
      const heard = await knock(request, this._whose);
      if ('status' in heard) { response.writeHead(heard.status, heard.status === ONLY_LETTERS ? { Allow: 'POST' } : {}).end(); return; }
      const letter = letterIn(heard.words, isLetter);
      if (letter === null) { response.writeHead(NO_LETTER).end(); return; }
      const given = await this._given(heard.by, letter, gone.signal);
      if (given === null) response.writeHead(ANOTHER_ONE).end();
      else response.writeHead(OK, { 'Content-Type': 'application/json' }).end(JSON.stringify(given));
    });
  }

  private async _given(by: Address, letter: Letter, gone: AbortSignal): Promise<object | null> {
    if ('done' in letter) return await this._behind.asks(by, { first: letter.first, session: letter.id, done: letter.done }, gone);
    if ('hears' in letter) return { comes: this._behind.hears(by, letter.first) ?? undefined };
    if ('since' in letter) this._behind.tells(by, letter.since);
    else if ('came' in letter) this._behind.comes(by, letter.came);
    else if ('missed' in letter) this._behind.misses(by, letter.missed);
    else this._behind.leaves(by, letter.first);
    return {};
  }
}
