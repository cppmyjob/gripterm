import { questionIn } from '../agent/last-words';
import { type Spot, findSpot } from '../board/board';
import { boardOf } from '../board/cards';
import { partOf } from '../board/stages';
import { asWords } from '../command/first-words';
import type { Reason } from '../terminal/reason';
import type { Message, Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import { asksToWrite, hasOpened, withAnAgent } from './links';
import { withoutStop } from './owed';
import { type Outcome, done, refused } from './outcome';

/** Of one sender. Whoever writes more than that writes to nobody. */
const MOST_UNREAD = 20;
/** So often one may write to another that it has opened, until the person says something to it. */
export const MOST_ALONE = 10;

/** It has new work now: whoever waits for its answer waits for another one, it closes only after that, and it may work at another stage. */
function reach(desk: Desk, by: Terminal, other: Terminal, { message, at }: { readonly message: Message; readonly at?: Spot | undefined }): Desk {
  const { answers, closes = null, mail = [], address } = other;
  const again = { ...(at === undefined ? {} : partOf(desk, by, at)), ...(answers === undefined ? {} : { expects: answers, saidStop: false }), ...(closes === null ? {} : { closes: 'done' as const }) };
  const owed = withoutStop(by, address.number);
  return change(owed === (by.owed ?? owed) ? desk : change(desk, by.address, { owed }), address, { mail: [...mail, message], ...(hasOpened(by, other) ? again : {}) });
}

/** Whom the agent means, or why it cannot write there. */
function whom(desk: Desk, terminal: Terminal, to: number | null): Terminal | { readonly refused: string } {
  const wanted = to ?? (terminal.origin?.by === 'agent' ? terminal.origin.number : null);
  if (wanted === null) return { refused: 'No agent has opened this terminal. Say in "to" which of those you mean that you have opened, for example t12.' };
  const other = withAnAgent(desk.terminals, wanted);
  if (other === undefined) return { refused: `Nobody is in t${wanted} any more. When there is more to do, open another terminal or tell the person.` };
  if (hasOpened(terminal, other) || hasOpened(other, terminal)) return other;
  return { refused: terminal.isApart === true && to === null ? `t${wanted} or this terminal has gone on to another conversation, so they have nothing to do with each other any more. Tell the person.` : 'You can write to whoever has opened this terminal and to those you have opened from here, and to nobody else.' };
}

/** What it wants to say, as somebody would see it. */
function asMessage(text: string): { readonly words: string } | { readonly refused: string } {
  const asked = asWords(text);
  return 'words' in asked && asked.words === '' ? { refused: 'Write something.' } : asked;
}

/** To the one who has opened it. Whoever has asked something waits for a reply. */
function writeUp(desk: Desk, terminal: Terminal, other: Terminal, message: Message): Outcome {
  const isAsking = terminal.wrote === 'asked' || message.text.split('\n').some((line) => questionIn([line]) !== null);
  return done(reach(change(desk, terminal.address, { wrote: isAsking ? 'asked' : 'told' }), terminal, other, { message }));
}

/** To one that it has opened itself. After many such messages without a word of the person the next one waits for them. When they have said something since, it may write again, and that takes the place of the one that waits. */
function writeDown(desk: Desk, terminal: Terminal, other: Terminal, { message, at, now }: { readonly message: Message; readonly at: Spot | undefined; readonly now: number }): Outcome {
  const { writes = {}, held = [], address } = terminal;
  const { number: to } = other.address;
  const [count, others] = [writes[to] ?? 0, held.filter((one) => one.to !== to)];
  if (count < MOST_ALONE) return done(reach(change(desk, address, { writes: { ...writes, [to]: count + 1 }, held: others }), terminal, other, { message, at }));
  if (others.length < held.length) return refused(`Your last message to t${to} still waits for the person. Do not write more of them.`);
  return done(change(desk, address, { held: [...held, { to, text: message.text, since: now, ...(at === undefined ? {} : { at }) }] }));
}

/** The agent in this terminal writes to whoever has opened it, or to one that it has opened itself. */
export function write(desk: Desk, terminal: Terminal, { to, text, at }: { readonly to: number | null; readonly text: string; readonly at?: Spot | undefined }, now: number): Outcome {
  const [other, said] = [whom(desk, terminal, to), asMessage(text)];
  if ('refused' in other) return refused(other.refused);
  if ('refused' in said) return refused(said.refused);
  const message = { from: terminal.address.number, text: said.words };
  const unread = (other.mail ?? []).filter(({ from }) => from === message.from).length;
  if (unread >= MOST_UNREAD) return refused(`t${other.address.number} has not read your last ${MOST_UNREAD} messages yet. Do not write more of them. Tell the person.`);
  return hasOpened(terminal, other) ? writeDown(desk, terminal, other, { message, at, now }) : writeUp(desk, terminal, other, message);
}

/** The agent in this terminal has read all that was written to it. */
export const read = (desk: Desk, { address, mail = [] }: Terminal): Outcome => done(mail.length === 0 ? desk : change(desk, address, { mail: [] }));

/** Its agent asks to go on, and that is the last they have heard of it. Nobody can want to go to a stage that is gone. */
function asksToGoOn(desk: Pick<Desk, 'board'>, { stands }: Terminal): Reason | null {
  const { at = null, wish } = stands ?? {};
  if (at === null || wish === undefined || wish.isKnown === true) return null;
  const found = findSpot(boardOf(desk).lanes, { ...at, stage: wish.stage });
  return found === null ? null : { kind: 'ready', since: wish.since, stage: found.stage.name };
}

/** Its work was broken off, whatever it has asked for before that. */
const isCutOff = (reason: Reason | null): boolean => reason?.kind === 'cut-off' || reason?.kind === 'command-cut-off';

/** Why the person should come there: also when the program itself has something to ask them. */
export function whyCome(desk: Pick<Desk, 'board' | 'terminals'>, terminal: Terminal): Reason | null {
  const [asks, { reason = null }] = [asksToWrite(desk.terminals, terminal), terminal];
  if (asks !== null) return { kind: 'writes-on', since: asks.since };
  return isCutOff(reason) ? reason : asksToGoOn(desk, terminal) ?? reason;
}

/** The person has said something to the agent here, so what has waited for them goes out. Whoever has gone on to something else meanwhile gets nothing of it. */
export function sendHeld(desk: Desk, { address, held = [] }: Terminal): Desk {
  if (held.length === 0) return desk;
  const freed = change(desk, address, { held: [], writes: Object.fromEntries(held.map(({ to }) => [to, 1])) });
  return held.reduce((now, { to, text, at }) => {
    const [by, other] = [find(now, address), now.terminals.find((one) => one.address.number === to)];
    return by === undefined || other === undefined || !hasOpened(by, other) ? now : reach(now, by, other, { message: { from: address.number, text }, at });
  }, freed);
}

/** The person allows it to go on writing there, and what has waited goes out; or they do not, and it is thrown away. */
export function letWrite(desk: Desk, terminal: Terminal, { to, allowed }: { readonly to: number; readonly allowed: boolean }): Outcome {
  const { held = [], writes = {}, address } = terminal;
  const [one, other] = [held.find((waits) => waits.to === to), withAnAgent(desk.terminals, to)];
  if (one === undefined) return done(desk);
  const after = change(desk, address, { held: held.filter((waits) => waits !== one), ...(allowed ? { writes: { ...writes, [to]: 1 } } : {}) });
  return done(allowed && other !== undefined ? reach(after, terminal, other, { message: { from: address.number, text: one.text }, at: one.at }) : after);
}
