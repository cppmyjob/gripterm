import type { AgentNews } from '../agent/agent';
import type { Works } from '../agent/works';
import { withLatest, withWordTo } from '../board/cards';
import { withRevived } from '../board/go-on';
import { withFollowing } from '../board/parts';
import { withTrails } from '../board/trail';
import { withoutWishes } from '../board/went';
import type { Address } from '../terminal/address';
import type { TerminalState } from '../terminal/state';
import { NO_PLACES, withFound, withoutGone } from '../terminal/places';
import type { Conversation, Message, Terminal, Written } from '../terminal/terminal';
import { withBrought } from './carry';
import { type Desk, change, find, sameConversation } from './desk';
import { doneAfter } from './finished';
import { findLeaving } from './leaving';
import { nameFor, withoutWays } from './names';
import { apart, isDue, withoutOldQuestions } from './links';
import { sendHeld } from './messages';
import { withHeard, withStop, withTold, withoutWaiting } from './owed';
import { chosenAt, comingFrom } from './started-with';
import type { Telling } from './telling';
import { type NewsOfWords, learnWords, whenAtRest, whenBegun, whenGone, whenOver, withoutWords } from './to-send';
import { withPartOf } from './took-part';
import { type NewsOfTurns, learnTurn, withoutTurn } from './turns';

/** Where an agent works. The files it has named are looked for on the disk, and that takes a moment. */
type NewsOfPlaces =
  /** All folders it has named files in since the program was started, the last one first. */
  | { readonly kind: 'works-in'; readonly folders: readonly string[] }
  /** This one is not on the disk any more. */
  | { readonly kind: 'folder-gone'; readonly folder: string };

/** What an agent has heard from Gripterm itself. */
type NewsOfTellings =
  /** It was told this. `isSent` when it stood in its line and has left that, or was said by its program: a turn begins. Or it was said in the middle of one: `isInItsTurn`. */
  | { readonly kind: 'told'; readonly what: Telling; readonly isSent?: true; readonly isInItsTurn?: true }
  /** It has heard at once what came of the terminal with this number. */
  | { readonly kind: 'heard'; readonly from: number }
  /** What was sent to it has begun no turn that anybody has seen. */
  | { readonly kind: 'no-turn' }
  /** This message was brought to it, word for word, at rest or in the middle of its turn. */
  | { readonly kind: 'brought'; readonly message: Message; readonly isInItsTurn?: true }
  /** Its program could not do that with what there is now. */
  | { readonly kind: 'not-brought' };

/** What its program knows and what it does not. */
type NewsOfWhatItKnows =
  /** It has asked what it can ask Gripterm for. `isSo` when it can say at which stage it is, or hears as soon as it can. */
  | { readonly kind: 'knows-stages'; readonly isSo: boolean }
  /** Its program asks what there is to bring, or does not ask any more. */
  | { readonly kind: 'reached'; readonly isSo: boolean }
  /** These words were sent to it, and it knows no such command. */
  | { readonly kind: 'unknown-command'; readonly words: string };

export type News =
  | Exclude<AgentNews, { kind: 'conversation' }>
  /** `byThePerson` when they have pressed a key for it a moment ago. */
  | (Extract<AgentNews, { kind: 'conversation' }> & { readonly byThePerson?: true })
  | NewsOfPlaces
  | NewsOfTurns
  | NewsOfTellings
  | NewsOfWhatItKnows
  | NewsOfWords
  /** The person has begun to write to the agent and has not sent it; or it is sent, or taken away. */
  | { readonly kind: 'line'; readonly isBegun: boolean }
  /** Its program is started with these now. */
  | { readonly kind: 'started-with'; readonly works: Works }
  /** The agent has what it was to begin with. */
  | { readonly kind: 'words-taken' }
  /** It has stood still for so long that the answer somebody waits for does not come. */
  | { readonly kind: 'in-vain' }
  /** `isRefused` when the person has said No to what it asks before it is there, whether it may work in this folder for example. */
  | { readonly kind: 'ended'; readonly code: number | null; readonly why: string | null; readonly isRefused?: true };

const sameState = (one: TerminalState, other: TerminalState): boolean => one.kind === other.kind && (one.kind !== 'waiting' || other.kind !== 'waiting' || one.about === other.about);

/** It has only been started, and nobody has set it to work: it is at rest since the day before. */
const restSince = ({ restedSince }: Terminal, { kind }: TerminalState, now: number): number => (kind === 'idle' ? restedSince ?? now : now);

/** Something is said there now, so neither the conversation nor what was noted before it is new any more. */
const worked = ({ conversation, isNoteAhead = false }: Terminal): Partial<Terminal> => ({ restedSince: null, ...(conversation?.isNew === true ? { conversation: { id: conversation.id } } : {}), ...(isNoteAhead ? { isNoteAhead: false } : {}) });

/** What a turn is made of: it begins with work and ends with the next rest. */
function turnWith(terminal: Terminal, { kind }: TerminalState): Partial<Terminal> {
  const { isInTurn = false, isDone = null, isCalled = false } = terminal;
  if (kind === 'working') return { isInTurn: true, ...worked(terminal), ...(isInTurn ? {} : { isDone: false, wasDone: isDone, ...whenBegun(terminal) }), ...(isCalled ? { isCalled: false } : {}) };
  return isInTurn && (kind === 'idle' || kind === 'background') ? { isInTurn: false, ...heardAll(terminal), ...whenAtRest(terminal) } : {};
}
/** Its turn is over, and with it what it was told in it. */
const heardAll = ({ brought = null }: Terminal): Partial<Terminal> => (brought === null ? {} : { brought: null });

/** Whoever works was told something. And what nobody can read is no proof that nobody has said anything there. */
const spokenTo = ({ isSilent = false }: Terminal, { kind }: TerminalState): Partial<Terminal> => (isSilent && (kind === 'working' || kind === 'unclear') ? { isSilent: false } : {});

/** For the person it is the same work, whoever does it. */
const goesOn = (before: TerminalState['kind'], after: TerminalState['kind']): boolean => before === after || (before === 'working' && after === 'background');

/** Whoever goes on waiting asks something else now. */
function askedWith({ state: before, asked = null }: Terminal, { kind }: TerminalState, now: number): Partial<Terminal> {
  if (kind === 'waiting' && before.kind === 'waiting') return { asked: now };
  return asked === null ? {} : { asked: null };
}

function enter(desk: Desk, terminal: Terminal, state: TerminalState, now: number): Desk {
  if (sameState(terminal.state, state)) return desk;
  return change(desk, terminal.address, { state, since: goesOn(terminal.state.kind, state.kind) ? terminal.since : restSince(terminal, state, now), ...turnWith(terminal, state), ...spokenTo(terminal, state), ...askedWith(terminal, state, now) });
}

const isAboutPlaces = (news: News): news is NewsOfPlaces => news.kind === 'works-in' || news.kind === 'folder-gone';

function learnPlaces(desk: Desk, { address, places: before = NO_PLACES }: Terminal, news: NewsOfPlaces): Desk {
  const places = news.kind === 'works-in' ? withFound(before, news.folders) : withoutGone(before, news.folder);
  return places === before ? desk : change(desk, address, { places });
}

type NewsOfNames = Extract<News, { kind: 'conversation' | 'knows-name' | 'name' }>;
const isAboutNames = (news: News): news is NewsOfNames => news.kind === 'conversation' || news.kind === 'knows-name' || news.kind === 'name';

/** The later word of the person counts: what they have written here, or what they have said there since. Two terminals with one name nobody can tell apart, so it may get a number here that it does not have there. */
function learnName(desk: Desk, terminal: Terminal, { name, saidAt }: Extract<AgentNews, { kind: 'name' }>): Desk {
  const { address, folder, name: before, written } = terminal;
  if (written && (name === null || saidAt === null || saidAt <= written.at)) return desk;
  const called = nameFor(saidAt === null ? withoutWays(name ?? '') : name ?? '', folder, desk.terminals.filter((other) => other !== terminal).map((other) => other.name));
  return called === before && !written ? desk : change(desk, address, { name: called, written: null });
}

/** What was written for the conversation before is meant for the one that goes on with it, and what was written before there was any for the first one. */
function isMeantFor(written: Written, before: string | null, continues: boolean): boolean {
  return written.conversation === null || (continues && written.conversation === before);
}

/** Of a conversation the person has only just come to nobody knows anything. */
export const NOTHING_SAID = { reason: null, ended: null, isDone: null, wasDone: null, expects: null, closes: null, owed: [], mail: [], held: [] } as const;

/** The person has gone to this conversation from another one. What was asked there, or is waited for, is no matter of this one. */
const leavesFor = ({ conversation }: Terminal, id: string): boolean => conversation !== null && !sameConversation(conversation.id, id);

/** Their name for the conversation before may be meant for this one too. */
const writtenFor = ({ conversation, written }: Terminal, id: string, continues: boolean): Partial<Terminal> => (written && isMeantFor(written, conversation?.id ?? null, continues) ? { written: { ...written, conversation: id } } : {});

/** One that has begun here is new until the agent works in it. It may tell the rest of its number later. */
function numbered(terminal: Terminal, id: string, isOld: boolean): Conversation {
  const { conversation } = terminal;
  const isNew = conversation === null || leavesFor(terminal, id) ? !isOld : conversation.isNew === true;
  return { id, ...(isNew ? { isNew } : {}) };
}

/** In an older one somebody has said something. */
const spokenIn = ({ isSilent = false }: Terminal, isOld: boolean): Partial<Terminal> => (isOld && isSilent ? { isSilent: false } : {});

function learnConversation(desk: Desk, terminal: Terminal, { id, continues = false, byThePerson = false, isOld = false }: { readonly id: string; readonly continues?: boolean; readonly byThePerson?: boolean; readonly isOld?: boolean }): Desk {
  const { address, conversation } = terminal;
  if (conversation?.id === id) return desk;
  const leaves = byThePerson && leavesFor(terminal, id);
  return change(leaves ? withoutWishes(withoutWaiting(desk, address.number), address.number) : desk, address, { ...(leavesFor(terminal, id) ? comingFrom(terminal) : {}), conversation: numbered(terminal, id, isOld), ...(leaves ? { ...withoutTurn(terminal), ...NOTHING_SAID, ...apart(terminal), ...withoutWords(terminal) } : {}), ...spokenIn(terminal, isOld), ...writtenFor(terminal, id, continues) });
}

function learnNames(desk: Desk, terminal: Terminal, news: NewsOfNames): Desk {
  const { address, conversation, written } = terminal;
  if (news.kind === 'conversation') return learnConversation(desk, terminal, news);
  if (news.kind === 'name') return learnName(desk, terminal, news);
  return written ? change(desk, address, { written: { ...written, conversation: conversation?.id ?? null, isKnown: true } }) : desk;
}

const isAboutTurns = (news: News): news is NewsOfTurns => news.kind === 'answered' || news.kind === 'asks-anew' || news.kind === 'question-gone' || news.kind === 'looked' || news.kind === 'left' || news.kind === 'took-part' || news.kind === 'turn-over';

/** They take part here, so it does not close by itself any more, and what it writes to others is not without them. */
const withThePerson = ({ closes = null, writes, opens = 0 }: Terminal): Partial<Terminal> => ({ ...(closes === null ? {} : { closes: null }), ...(writes === undefined ? {} : { writes: {} }), ...(opens === 0 ? {} : { opens: 0 }) });

/** An agent that has read nothing by the end of its turn was stopped, or has forgotten it. It is told once more, and no more than that: it could go on so for ever. */
const MOST_TOLD = 2;
const isForgotten = (one: Message): boolean => !isDue(one) && (one.told ?? 0) < MOST_TOLD;
const withUnread = ({ mail = [] }: Terminal): Partial<Terminal> => (mail.some(isForgotten) ? { mail: mail.map((one) => (isForgotten(one) ? { ...one, isTold: false } : one)) } : {});

function learnTurns(desk: Desk, terminal: Terminal, news: NewsOfTurns, now: number): Desk {
  if (news.kind === 'asks-anew') return terminal.state.kind === 'waiting' ? change(desk, terminal.address, { asked: now }) : desk;
  // While its program only starts there is nothing on the screen that somebody could see.
  if (news.kind === 'looked' && terminal.state.kind === 'starting') return desk;
  const difference = { ...learnTurn(terminal, news), ...doneAfter(terminal, news), ...(news.kind === 'answered' ? { ...withThePerson(terminal), ...understood(terminal) } : {}), ...(news.kind === 'turn-over' && news.how !== 'shortened' ? withUnread(terminal) : {}), ...whenOver(terminal, news) };
  const after = Object.keys(difference).length === 0 ? desk : change(desk, terminal.address, difference);
  return news.kind === 'answered' ? sendHeld(withWordTo(after, terminal.address.number), terminal) : after;
}

const isAboutTellings = (news: News): news is NewsOfTellings => news.kind === 'heard' || news.kind === 'no-turn' || news.kind === 'told' || news.kind === 'brought' || news.kind === 'not-brought';

function learnTellings(desk: Desk, terminal: Terminal, news: NewsOfTellings, now: number): Desk {
  switch (news.kind) {
    case 'told': return withTold(desk, terminal, news);
    case 'heard': return withHeard(desk, terminal, news.from);
    case 'brought': return withBrought(desk, terminal, { ...news, now });
    case 'not-brought': return terminal.isByHand === true ? desk : change(desk, terminal.address, { isByHand: true });
    case 'no-turn': return withoutATurn(desk, terminal);
  }
}
/** Nothing has come of what was sent to it. Nor of the first words of the person: they may do something and begin no turn. */
function withoutATurn(desk: Desk, terminal: Terminal): Desk {
  const { address, isCalled = false, isInTurn = false, answered = null } = terminal;
  if (isCalled) return change(desk, address, { isCalled: false, isDone: true, ...withUnread(terminal), ...heardAll(terminal) });
  return answered === null || isInTurn ? desk : change(desk, address, { answered: null });
}

const isAboutWhatItKnows = (news: News): news is NewsOfWhatItKnows => news.kind === 'knows-stages' || news.kind === 'reached' || news.kind === 'unknown-command';
/** Whether its program asks what there is to bring. When it begins to ask it can do that again, whatever it could not do before. */
const withReach = (desk: Desk, { address, isReached = false }: Terminal, isSo: boolean): Desk => (isReached === isSo ? desk : change(desk, address, { isReached: isSo, isByHand: false }));
function learnWhatItKnows(desk: Desk, terminal: Terminal, news: NewsOfWhatItKnows, now: number): Desk {
  const { address, knowsStages, answered = null } = terminal;
  if (news.kind === 'reached') return withReach(desk, terminal, news.isSo);
  // No turn comes of that, so nobody waits for the end of one.
  if (news.kind === 'unknown-command') return change(desk, address, { unknown: { words: news.words, at: now }, ...(answered === null ? {} : { answered: null }) });
  return knowsStages === news.isSo ? desk : change(desk, address, { knowsStages: news.isSo });
}
/** No turn has begun with what was sent to it last, so nobody there has heard that. It is at rest again, and the next program brings it once more. */
function notBegun(terminal: Terminal): Partial<Terminal> {
  const { isCalled = false, brought = null, mail: before = [] } = terminal;
  const { mail = before } = withUnread(terminal);
  return isCalled ? { isCalled: false, isDone: true, mail: brought === null ? mail : [{ from: brought.from, text: brought.text }, ...mail] } : {};
}
/** Nothing that it has not understood is to be said once more: the person has said something else, or does not want to. */
const understood = ({ unknown = null }: Terminal): Partial<Terminal> => (unknown === null ? {} : { unknown: null });
/** The next program there asks anew. */
const knowsNothing = (terminal: Terminal): Partial<Terminal> => ({ ...understood(terminal), ...heardAll(terminal), ...(terminal.knowsStages === undefined ? {} : { knowsStages: null }), ...(terminal.isReached === undefined ? {} : { isReached: false, isByHand: false }) });
export const withUnderstood = (desk: Desk, address: Address): Desk => { const terminal = find(desk, address); return (terminal?.unknown ?? null) === null ? desk : change(desk, address, { unknown: null }); };

const isAboutWords = (news: News): news is NewsOfWords => news.kind === 'words-leave' || news.kind === 'words-sent' || news.kind === 'words-stay';

const endOf = ({ code, why, isRefused }: Extract<News, { kind: 'ended' }>): TerminalState => ({ kind: 'stopped', code, why, ...(isRefused === true ? { isRefused } : {}) });
/** Whoever has given it its first words waits for the answer, as if they had written them there; not when it has thrown them away already. An agent hears of it in another way. */
const takesWords = (terminal: Terminal): Partial<Terminal> => ({ firstWords: null, ...(terminal.origin?.by === 'agent' || (terminal.unknown ?? null) !== null ? {} : learnTurn(terminal, { kind: 'answered' })) });

const learnLine = (desk: Desk, { address, begun = false }: Terminal, isBegun: boolean): Desk => (begun === isBegun ? desk : change(desk, address, { begun: isBegun }));

function learnRun(desk: Desk, terminal: Terminal, news: Exclude<News, NewsOfNames | NewsOfPlaces | NewsOfTellings | NewsOfTurns | NewsOfWhatItKnows | NewsOfWords | { kind: 'in-vain' }>, now: number): Desk {
  const { address } = terminal;
  switch (news.kind) {
    // What was not sent is gone with the program.
    case 'ended': return change(desk, address, { state: endOf(news), since: now, begun: false, ...withoutTurn(terminal), ...knowsNothing(terminal), ...notBegun(terminal), ...whenGone(terminal) });
    case 'line': return learnLine(desk, terminal, news.isBegun);
    case 'started-with': return change(desk, address, chosenAt(news.works, now));
    case 'words-taken': return (terminal.firstWords ?? null) === null ? desk : change(desk, address, takesWords(terminal));
    case 'folder': return terminal.folder === news.folder ? desk : change(desk, address, { folder: news.folder });
    case 'state': return enter(desk, terminal, news.state, now);
  }
}

/** One that is leaving goes on for a moment, and may come back. */
function learnLeaving(desk: Desk, address: Address, news: News, now: number): Desk {
  const { leaving = [] } = desk;
  const left = findLeaving(desk, address);
  if (left === undefined) return desk;
  const [terminal = left.terminal] = learn({ ...desk, terminals: [left.terminal], leaving: [] }, address, news, now).terminals;
  return terminal === left.terminal ? desk : withLatest({ ...desk, leaving: leaving.map((one) => (one === left ? { ...left, terminal } : one)) }, terminal);
}

/** News about a terminal and the desk before it: the desk after it. The very same desk when nothing is new. */
export const learn = (desk: Desk, address: Address, news: News, now: number): Desk => withTrails(desk, withFollowing(withRevived(desk, withoutOldQuestions(withPartOf(learnOne(desk, address, news, now), address, news)))), now);

function learnOne(desk: Desk, address: Address, news: News, now: number): Desk {
  const terminal = find(desk, address);
  if (terminal === undefined) return learnLeaving(desk, address, news, now);
  // Also after the end: what it has named before that is found on the disk a moment later.
  if (isAboutPlaces(news)) return learnPlaces(desk, terminal, news);
  if (news.kind === 'in-vain') return withStop(desk, terminal);
  // After the end only a new start counts: what comes now was said before it.
  if (terminal.state.kind === 'stopped') return desk;
  if (isAboutTurns(news)) return learnTurns(desk, terminal, news, now);
  if (isAboutTellings(news)) return learnTellings(desk, terminal, news, now);
  if (isAboutWhatItKnows(news)) return learnWhatItKnows(desk, terminal, news, now);
  if (isAboutWords(news)) return learnWords(desk, terminal, news);
  return isAboutNames(news) ? learnNames(desk, terminal, news) : learnRun(desk, terminal, news, now);
}
