import { type Address, type Arrangement, type Begun, type BoardArrangement, type ComesFirst, DIALS, type Deed, type Desk, FILES_WIDTH, LEAVES_AFTER_MS, LIST_WIDTH, LONGEST_LINE, type ListArrangement, type Machine, type Monogram, type Owed, type Reason, type SentRemarks, type Settings, type Terminal, type TerminalState, type ThemeChoice, type ToSend, type Way, asksToWrite, callsSince, closingOf, comesFirst, commandOf, finishedIn, hasNotHeard, hearsWhen, isAtWork, isUnder, nameOf, turnOf, visitedOn, waitsForIts, whyCome, worksInWords } from '@gripterm/core';
import { address } from './address';
import { type AwaitedView, type BoardLetter, awaitedView, isAwaited, isBoardLetter } from './board';
import { deed, whatTheyAre } from './deeds';
import { type ErrandsLetter, errandsLetter } from './errands';
import { type Question, type Told, isQuestion, isTold } from './questions';
import { type RemarksLetter, isRemarksLetter, isSentRemarks } from './remarks';
import { type ThemesLetter, isThemesLetter, themeChoice } from './themes';
import { type Check, between, count, listOf, oneOf, orMissing, orNull, record, text, whole, word, yesOrNo } from './shape';

/** Machines are not updated together, so every letter says which version it speaks. */
const LETTER_VERSION = 1;

/** How many lines back a person can scroll. The same on both sides, or a picture would not fit. */
export const SCROLLBACK = 2000;

export interface Size {
  readonly cols: number;
  readonly rows: number;
}

/** From now on, or no longer, the page wants to see this terminal. */
interface Watching {
  readonly kind: 'unwatch' | 'watch';
  readonly terminal: Address;
}

/** What a page says to a program. */
export type PageLetter =
  | { readonly kind: 'command'; readonly id: string; readonly deed: Deed }
  /** The person is in the middle of something with these, and the program would not know it. They are not to close by themselves meanwhile. */
  | { readonly kind: 'hold'; readonly terminals: readonly Address[] }
  /** How much room the page has for a terminal. */
  | { readonly kind: 'room'; readonly size: Size }
  /** A setting shall go a step up or down. The program counts, or a press that comes before its answer would be lost. */
  | { readonly kind: 'turn'; readonly setting: keyof typeof DIALS; readonly way: Way }
  /** The files are to be there from now on, also the next time. */
  | { readonly kind: 'arrange'; readonly files: Arrangement }
  /** The list of terminals stands so in this window from now on, also the next time. */
  | { readonly kind: 'arrange-list'; readonly list: ListArrangement }
  /** The board looks so in this window from now on, also the next time. */
  | { readonly kind: 'arrange-board'; readonly board: BoardArrangement }
  /** So the next Markdown file opens. */
  | { readonly kind: 'markdown'; readonly opens: Settings['markdown'] }
  /** The window has another theme from now on, or its terminals another font; null for the usual one. */
  | { readonly kind: 'look'; readonly theme?: ThemeChoice | undefined; readonly font?: string | null | undefined }
  /** The person wants to choose a folder in a window of the system. It opens at this one. */
  | { readonly kind: 'browse'; readonly id: string; readonly folder: string }
  /** Nobody waits for that any more. */
  | { readonly kind: 'unbrowse' }
  /** About the files of this machine. */
  | { readonly kind: 'question'; readonly id: string; readonly question: Question }
  | Watching
  /** The person has this terminal before them now: the window is in front, and nothing lies over it. Null when they have none. */
  | { readonly kind: 'view'; readonly terminal: Address | null }
  /** So many characters of the stream have been drawn. */
  | { readonly kind: 'seen'; readonly terminal: Address; readonly chars: number };

export interface AgentView {
  readonly kind: string;
  readonly title: string;
  /** Left out when it has none. */
  readonly mark?: Monogram | undefined;
  /** Its program is on this computer. */
  readonly found: boolean;
}

export interface TerminalView {
  readonly address: Address;
  readonly name: string;
  readonly agent: string;
  /** The model and the effort it was started with, in words; null when nobody has chosen them. */
  readonly works: string | null;
  readonly folder: string;
  readonly state: TerminalState;
  /** How long the state has lasted. Not when it began: two machines may disagree about the time. */
  readonly forMs: number;
  /** Something stands in the line of the agent that nobody has sent, and what it is only its screen says; or the agent has not taken yet what it is to begin with. */
  readonly begun: boolean;
  /** Why the person should come, by what the program has concluded; null when there is no reason. */
  readonly reason: ReasonView | null;
  /** Those who have the turn there instead of the person. That stands in the list then, and nothing there calls. Null when nobody has. */
  readonly turn: readonly AwaitedView[] | null;
  /** Another number with everything new that calls the person there, and null when nothing does. It is a time by the clock of that machine, so it says nothing more. */
  readonly call: number | null;
  /** What the person has noted down about it. */
  readonly note: string | null;
  /** Those with the same number stand in one group, below the first of them; null for one that has never been in one. */
  readonly group: number | null;
  /** What the terminal was called whose agent has opened this one; null when the person has opened it. */
  readonly openedBy: string | null;
  /** The number of that terminal. */
  readonly opener: number | null;
  /** It has not come to an end yet with what it was opened for. Left out when it has. */
  readonly isAtWork?: boolean | undefined;
  /** Its agent rests, and waits for those it has opened. Left out when it does not. */
  readonly waitsForIts?: boolean | undefined;
  /** False when its agent may move its card on the board and has not heard so: it asks once more when it is started again. Left out when that is not so. */
  readonly knowsBoard?: boolean | undefined;
  /** What the person has sent to its agent and that could not hear yet; and what has to come first, null when they go just now. Left out when there is nothing of that. */
  readonly toSend?: ToSendView | undefined;
  /** Its agent knows no such command, and has thrown away what was sent with it. `words` are all of that; null when they are more than one line from here. `at` is another number each time: a time by the clock of that machine, so it says nothing more. Left out when there is nothing of that. */
  readonly unknown?: { readonly command: string; readonly words: string | null; readonly at: number } | undefined;
  /** Its work is done, and it goes when those who have finished in its group are closed. */
  readonly canGo: boolean;
  /** It closes by itself: `later`, when its work is done, or `now`, when the person does not look at it any more. `wanted` is the same in the middle of its work. Null when only they close it. */
  readonly closes: 'later' | 'now' | 'wanted' | null;
  /** What came of terminals it has opened, as long as nobody has told it so, the first news first. */
  readonly owed: readonly Owed[];
  /** What others have written to its agent, as long as nobody has told it so. */
  readonly mail: readonly WrittenView[];
  /** When it is told all this: when its turn is over, and by its own program also between two steps of it, or only after the next word of the person to it. Null when there is nothing to wait for. */
  readonly hears: 'after-its-turn' | 'after-your-word' | 'in-its-turn' | null;
  /** What the agent in the terminal of this `name` has said to it in the turn that is under way, where the programs of both have brought that by themselves. Left out when there is nothing of that. */
  readonly brought?: { readonly name: string; readonly words: string } | undefined;
  /** The person lets it go on to the stage it has asked for, and it has not heard so yet. Left out when there is nothing of that. */
  readonly mayGo?: boolean | undefined;
  /** Its agent would go on writing `to` the terminal with that number, and the person has to say whether it may; null when it does not ask. They know it by its name. */
  readonly asks: { readonly to: number; readonly name: string; readonly words: string } | null;
}

/** Words that wait for their agent. Why its line has not taken them is `refused`. */
export interface ToSendView {
  readonly words: string;
  readonly of: ToSend['of'];
  readonly waitsFor: ComesFirst | null;
  readonly refused?: string | undefined;
  /** The remarks that are in them. Left out when they have none. */
  readonly remarks?: SentRemarks | undefined;
}

/** How a message begins, and the number of the terminal it is from. */
export interface WrittenView {
  readonly from: number;
  readonly words: string;
}

export interface ReasonView extends Pick<Reason, 'isUrgent' | 'kind' | 'stage'> {
  /** It was so before the program was started. */
  readonly isEarlier: boolean;
  readonly forMs: number;
}

/** What an agent has asked or said last, as far as the list has room for it. */
export interface WordsView {
  readonly terminal: Address;
  readonly words: string;
}

/** Words on a screen that a program has made a link. */
export interface Link {
  readonly words: string;
  /** As the program has written it. */
  readonly address: string;
}

export type ScreenPart =
  /** Clear the screen and draw this. Where the links in it lead the text does not say. */
  | { readonly kind: 'whole'; readonly text: string; readonly size: Size; readonly links: readonly Link[] }
  | { readonly kind: 'more'; readonly text: string }
  | { readonly kind: 'size'; readonly size: Size };

/** Which program speaks. Between two releases many builds have the same number, and the commit tells them apart. */
export interface Version {
  readonly number: string;
  readonly commit: string;
}

export interface LeavingView {
  readonly address: Address;
  readonly name: string;
  readonly leftMs: number;
  /** The same number in those who were closed with one press and come back with one. Left out for one that was closed alone. */
  readonly together?: number | undefined;
  /** What the terminal is called whose agent has closed it. Left out when the person has, or its work was done. */
  readonly by?: string | undefined;
  /** It was stopped in the middle of something and does not come back. */
  readonly isOver?: boolean | undefined;
  /** Not the person has closed it but the program. Left out when it was the person. */
  readonly byItself?: boolean | undefined;
}

export interface VisitedView {
  readonly folder: string;
  readonly agoMs: number | null;
}

/** The systems this program runs on. */
export type SystemName = 'mac' | 'windows';

export interface DeskLetter {
  readonly kind: 'desk';
  readonly version: Version;
  /** The page shows the keys of this one, and calls things as it does. */
  readonly system: SystemName;
  readonly machine: Machine;
  /** Terminals on Windows need to know which one it is; null elsewhere. */
  readonly windowsBuild: number | null;
  /** Where a new terminal starts unless the person says otherwise. */
  readonly folder: string;
  readonly agents: readonly AgentView[];
  readonly terminals: readonly TerminalView[];
  /** Where terminals were started, the last one first, and how long ago; null when nobody knows. */
  readonly visited: readonly VisitedView[];
  /** Closed a moment ago, and for how long they can still be brought back. */
  readonly leaving: readonly LeavingView[];
}

/** What came of the window for folders: nothing when the person has thought better of it, and the reason when it could not open. */
export interface FolderChoice {
  readonly folder: string | null;
  readonly refused: string | null;
}

/** What a program says to a page. The desk and a screen are separate letters, so that one can be shown without the other. */
export type ProgramLetter =
  | DeskLetter
  | BoardLetter
  /** How big things are in the window, now that somebody has come or has changed it. */
  | { readonly kind: 'settings'; readonly settings: Settings }
  /** `isStep` when that can be taken back now, as the last step of the person. */
  | { readonly kind: 'answer'; readonly id: string; readonly refused: string | null; readonly opened: Address | null; readonly isStep?: true | undefined }
  | { readonly kind: 'browsed'; readonly id: string } & FolderChoice
  /** The answer to a question, or why there is none. */
  | { readonly kind: 'told'; readonly id: string; readonly refused: string | null; readonly told: Told | null }
  /** What is under way with the servers, and how the last of it has ended. */
  | ErrandsLetter
  | RemarksLetter
  | ThemesLetter
  /** All last words that stand in the list now. Not with the desk, so that somebody can be shown the one without the other. */
  | { readonly kind: 'words'; readonly words: readonly WordsView[] }
  /** What the program keeps could not be read or written, and the person has to know. */
  | { readonly kind: 'trouble'; readonly words: string }
  /** There is something new about the files of this terminal. Whoever wants to know asks. */
  | { readonly kind: 'stirred'; readonly terminal: Address }
  | { readonly kind: 'screen'; readonly terminal: Address; readonly part: ScreenPart };

export type Reading<Letter> =
  | { readonly ok: true; readonly letter: Letter }
  | { readonly ok: false; readonly why: 'unreadable' | 'version' };

/** No screen is that big. A wild number would be given to a real terminal. */
const MOST_CELLS = 1000;

const size = record<Size>({ cols: between(1, MOST_CELLS), rows: between(1, MOST_CELLS) });

const within = ({ least, most }: { readonly least: number; readonly most: number }): Check<number> => between(least, most);
const files = record<Arrangement>({ open: yesOrNo, width: within(FILES_WIDTH) });
const markdown = word('read', 'text');
const board = record<BoardArrangement>({ open: yesOrNo, folded: listOf(text), order: listOf(text) });
const list = record<ListArrangement>({ width: within(LIST_WIDTH), byWorkflow: orMissing(yesOrNo) });
const begins = listOf(record<Begun>({ workflow: text, stage: text, agent: text, model: orMissing(text), effort: orMissing(text) }));
/** Every setting is there and stands where a person can turn it. */
export const isSettings = record<Settings>({ terminalText: within(DIALS.terminalText), rest: within(DIALS.rest), files, markdown, board: orMissing(board), list: orMissing(list), begins: orMissing(begins), theme: orMissing(themeChoice), font: orMissing(text), inFront: orMissing(address) });
const setting: Check<keyof typeof DIALS> = (value): value is keyof typeof DIALS => text(value) && Object.hasOwn(DIALS, value);

const pageLetter: Check<PageLetter> = oneOf<PageLetter>(
  record<Extract<PageLetter, { kind: 'command' }>>({ kind: word('command'), id: text, deed }),
  record<Extract<PageLetter, { kind: 'room' }>>({ kind: word('room'), size }),
  record<Extract<PageLetter, { kind: 'turn' }>>({ kind: word('turn'), setting, way: word('down', 'up') }),
  record<Extract<PageLetter, { kind: 'arrange' }>>({ kind: word('arrange'), files }),
  record<Extract<PageLetter, { kind: 'arrange-list' }>>({ kind: word('arrange-list'), list }),
  record<Extract<PageLetter, { kind: 'arrange-board' }>>({ kind: word('arrange-board'), board }),
  record<Extract<PageLetter, { kind: 'markdown' }>>({ kind: word('markdown'), opens: markdown }),
  record<Extract<PageLetter, { kind: 'browse' }>>({ kind: word('browse'), id: text, folder: text }),
  record<Extract<PageLetter, { kind: 'look' }>>({ kind: word('look'), theme: orMissing(themeChoice), font: orMissing(orNull(text)) }),
  record<Extract<PageLetter, { kind: 'unbrowse' }>>({ kind: word('unbrowse') }),
  record<Extract<PageLetter, { kind: 'question' }>>({ kind: word('question'), id: text, question: isQuestion }),
  record<Watching>({ kind: word('watch', 'unwatch'), terminal: address }),
  record<Extract<PageLetter, { kind: 'view' }>>({ kind: word('view'), terminal: orNull(address) }),
  record<Extract<PageLetter, { kind: 'hold' }>>({ kind: word('hold'), terminals: listOf(address) }),
  record<Extract<PageLetter, { kind: 'seen' }>>({ kind: word('seen'), terminal: address, chars: count }),
);

const state: Check<TerminalState> = oneOf<TerminalState>(
  record<{ readonly kind: 'background' | 'idle' | 'starting' | 'unclear' | 'working' }>({ kind: word('starting', 'working', 'background', 'idle', 'unclear') }),
  record<Extract<TerminalState, { kind: 'waiting' }>>({ kind: word('waiting'), about: orNull(text) }),
  record<Extract<TerminalState, { kind: 'stopped' }>>({ kind: word('stopped'), code: orNull(whole), why: orNull(text), isRefused: orMissing(yesOrNo) }),
);

const part: Check<ScreenPart> = oneOf<ScreenPart>(
  record<Extract<ScreenPart, { kind: 'whole' }>>({ kind: word('whole'), text, size, links: listOf(record<Link>({ words: text, address: text })) }),
  record<Extract<ScreenPart, { kind: 'more' }>>({ kind: word('more'), text }),
  record<Extract<ScreenPart, { kind: 'size' }>>({ kind: word('size'), size }),
);

const reason: Check<ReasonView> = record<ReasonView>({ kind: word('asks', 'command-cut-off', 'cut-off', 'ready', 'unseen', 'writes-on'), stage: orMissing(text), isUrgent: orMissing(yesOrNo), isEarlier: yesOrNo, forMs: count });

const waitsFor: Check<ComesFirst> = word('asked', 'its-start', 'its-turn', 'not-taken', 'out-of-sight', 'refused', 'stopped', 'your-answer', 'your-line');
const toSend: Check<ToSendView> = record<ToSendView>({ words: text, of: whatTheyAre, waitsFor: orNull(waitsFor), refused: orMissing(text), remarks: orMissing(isSentRemarks) });

const programLetter: Check<ProgramLetter> = oneOf<ProgramLetter>(
  record<DeskLetter>({
    kind: word('desk'),
    version: record<Version>({ number: text, commit: text }),
    system: word('mac', 'windows'),
    machine: record<Machine>({ id: text, name: text }),
    windowsBuild: orNull(count),
    folder: text,
    agents: listOf(record<AgentView>({ kind: text, title: text, mark: orMissing(record<Monogram>({ letters: text, ground: text, ink: text })), found: yesOrNo })),
    terminals: listOf(record<TerminalView>({ address, name: text, agent: text, works: orNull(text), folder: text, state, forMs: count, begun: yesOrNo, reason: orNull(reason), turn: orNull(listOf(isAwaited)), call: orNull(count), note: orNull(text), group: orNull(count), openedBy: orNull(text), opener: orNull(count), isAtWork: orMissing(yesOrNo), waitsForIts: orMissing(yesOrNo), knowsBoard: orMissing(yesOrNo), toSend: orMissing(toSend), unknown: orMissing(record<NonNullable<TerminalView['unknown']>>({ command: text, words: orNull(text), at: count })), canGo: yesOrNo, closes: orNull(word('later', 'now', 'wanted')), owed: listOf(record<Owed>({ from: count, answer: orNull(text) })), mail: listOf(record<WrittenView>({ from: count, words: text })), hears: orNull(word('after-its-turn', 'after-your-word', 'in-its-turn')), brought: orMissing(record<NonNullable<TerminalView['brought']>>({ name: text, words: text })), mayGo: orMissing(yesOrNo), asks: orNull(record<NonNullable<TerminalView['asks']>>({ to: count, name: text, words: text })) })),
    visited: listOf(record<VisitedView>({ folder: text, agoMs: orNull(count) })),
    leaving: listOf(record<LeavingView>({ address, name: text, leftMs: count, together: orMissing(count), by: orMissing(text), isOver: orMissing(yesOrNo), byItself: orMissing(yesOrNo) })),
  }),
  isBoardLetter,
  record<Extract<ProgramLetter, { kind: 'settings' }>>({ kind: word('settings'), settings: isSettings }),
  record<Extract<ProgramLetter, { kind: 'answer' }>>({ kind: word('answer'), id: text, refused: orNull(text), opened: orNull(address), isStep: orMissing((value): value is true => value === true) }),
  record<Extract<ProgramLetter, { kind: 'browsed' }>>({ kind: word('browsed'), id: text, folder: orNull(text), refused: orNull(text) }),
  record<Extract<ProgramLetter, { kind: 'told' }>>({ kind: word('told'), id: text, refused: orNull(text), told: orNull(isTold) }),
  errandsLetter,
  isRemarksLetter,
  isThemesLetter,
  record<Extract<ProgramLetter, { kind: 'words' }>>({ kind: word('words'), words: listOf(record<WordsView>({ terminal: address, words: text })) }),
  record<Extract<ProgramLetter, { kind: 'trouble' }>>({ kind: word('trouble'), words: text }),
  record<Extract<ProgramLetter, { kind: 'stirred' }>>({ kind: word('stirred'), terminal: address }),
  record<Extract<ProgramLetter, { kind: 'screen' }>>({ kind: word('screen'), terminal: address, part }),
);

export const writeLetter = (letter: PageLetter | ProgramLetter): string => JSON.stringify({ v: LETTER_VERSION, ...letter });

function parsed(written: string): unknown {
  try {
    return JSON.parse(written);
  } catch {
    return null;
  }
}

const versioned = record<{ readonly v: number }>({ v: whole });

/** Answers instead of throwing: a broken letter is somebody else's mistake, not a reason to fall. */
function read<Letter extends object>(written: string, check: Check<Letter>): Reading<Letter> {
  const value = parsed(written);
  if (!versioned(value)) return { ok: false, why: 'unreadable' };
  const { v, ...letter } = value;
  if (v !== LETTER_VERSION) return { ok: false, why: 'version' };
  return check(letter) ? { ok: true, letter } : { ok: false, why: 'unreadable' };
}

export const readPageLetter = (written: string): Reading<PageLetter> => read(written, pageLetter);
export const readProgramLetter = (written: string): Reading<ProgramLetter> => read(written, programLetter);

const reasonView = ({ kind, since, isEarlier = false, isUrgent, stage }: Reason, now: number): ReasonView => ({ kind, ...(stage === undefined ? {} : { stage }), ...(isUrgent === undefined ? {} : { isUrgent }), isEarlier, forMs: Math.max(0, now - since) });

/** Enough to see what it is about. */
const MOST_OF_A_MESSAGE = 300;
const beginning = (words: string): string => (words.length > MOST_OF_A_MESSAGE ? `${words.slice(0, MOST_OF_A_MESSAGE)}\u2026` : words);

const isALine = (words: string): boolean => words.length <= LONGEST_LINE && !words.includes('\n');
/** What its agent does not know and would have to. */
const unheardBy = (desk: Desk, terminal: Terminal): Pick<TerminalView, 'knowsBoard' | 'unknown'> => { const { unknown = null } = terminal; return { ...(hasNotHeard(desk, terminal) ? { knowsBoard: false } : {}), ...(unknown === null ? {} : { unknown: { command: commandOf(unknown.words), words: isALine(unknown.words) ? unknown.words : null, at: unknown.at } }) }; };
/** What the person has said to it from somewhere else. */
function sentTo(terminal: Terminal): Pick<TerminalView, 'toSend'> {
  const { toSend: sent = null } = terminal;
  if (sent === null) return {};
  const { text: words, of, isLeaving = false, refused, remarks } = sent;
  return { toSend: { words, of, waitsFor: isLeaving ? null : comesFirst(terminal), ...(refused === undefined ? {} : { refused }), ...(remarks === undefined ? {} : { remarks }) } };
}
/** What others have to do with its work: it may be a part of theirs, or wait for them. Only what is so is said. */
const workIn = (desk: Desk, terminal: Terminal): Pick<TerminalView, 'isAtWork' | 'waitsForIts'> => ({ ...(isUnder(desk.terminals, terminal) && isAtWork(desk.terminals, terminal) ? { isAtWork: true } : {}), ...(waitsForIts(desk, terminal) ? { waitsForIts: true } : {}) });

/** Where it stands among the others, why, and what becomes of it. */
function placeIn(terminals: readonly Terminal[], terminal: Terminal): Pick<TerminalView, 'canGo' | 'closes' | 'group' | 'openedBy' | 'opener'> {
  const { group = null, origin } = terminal;
  const { name: openedBy, number: opener } = origin?.by === 'agent' ? origin : { name: null, number: null };
  return { group, openedBy, opener, canGo: finishedIn(terminals, terminal).includes(terminal), closes: closingOf(terminals, terminal) };
}

/** What its agent is still to hear of others, and what it would say to them. */
function wordsBetween(terminals: readonly Terminal[], terminal: Terminal): Pick<TerminalView, 'asks' | 'brought' | 'hears' | 'mail' | 'mayGo' | 'owed'> {
  const { owed = [], mail = [], stands, brought = null } = terminal;
  const [asks, hears] = [asksToWrite(terminals, terminal), hearsWhen(terminal)];
  return { owed, mail: mail.filter((one) => one.isTold !== true).map(({ from, text: words }) => ({ from, words: beginning(words) })), hears: hears === 'now' ? null : hears, ...(brought === null ? {} : { brought: { name: nameOf(terminals, brought.from), words: beginning(brought.text) } }), ...(stands?.mayGo === true ? { mayGo: true } : {}), asks: asks === null ? null : { to: asks.to, name: nameOf(terminals, asks.to), words: beginning(asks.text) } };
}

function terminalView(desk: Desk, terminal: Terminal, now: number): TerminalView {
  const { terminals } = desk;
  const { address: where, name, agent, works: chosen, folder, state: what, since, begun = false, firstWords = null, note = null } = terminal;
  const [why, turn] = [whyCome(desk, terminal), turnOf(desk, terminal)];
  return { address: where, name, agent, works: chosen === undefined ? null : worksInWords(chosen), folder, state: what, forMs: Math.max(0, now - since), begun: begun || firstWords !== null, reason: why === null ? null : reasonView(why, now), turn: turn === null ? null : turn.map((one) => awaitedView(one, now)), call: callsSince({ ...terminal, reason: why, turn }), note, ...sentTo(terminal), ...unheardBy(desk, terminal), ...workIn(desk, terminal), ...placeIn(terminals, terminal), ...wordsBetween(terminals, terminal) };
}

/** The desk as a page may see it. The conversation stays at home: nobody else can use its number. Whoever wants to know about folders asks. */
export function deskLetter(desk: Desk, { now, ...around }: Pick<DeskLetter, 'agents' | 'folder' | 'system' | 'version' | 'windowsBuild'> & { readonly now: number }): DeskLetter {
  return {
    kind: 'desk',
    machine: desk.machine,
    ...around,
    visited: visitedOn(desk).map(({ folder, at }) => ({ folder, agoMs: at === null ? null : Math.max(0, now - at) })),
    leaving: (desk.leaving ?? []).map(({ terminal, since, together, isOver, byItself }) => ({ address: terminal.address, name: terminal.name, leftMs: Math.max(0, since + LEAVES_AFTER_MS - now), ...(terminal.closedBy === undefined ? {} : { by: terminal.closedBy }), ...(isOver === undefined ? {} : { isOver }), ...(byItself === undefined ? {} : { byItself }), ...(together === undefined ? {} : { together }) })),
    terminals: desk.terminals.map((terminal) => terminalView(desk, terminal, now)),
  };
}
