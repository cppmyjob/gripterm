import { type Address, type Author, type Deed, type Desk, NOT_YET, type News, type NotNow, type Spot, type Terminal, type TerminalState, type Works, boardOf, closingOf, find, findSpot, hearsWhen, openerOf, partNamed, stagesFor, whatItDoes, whyNoStage, worksInWords } from '@gripterm/core';
import type { Answer } from '../desk/desk-keeper';
import { notWhole } from '../programs/prepare';
import type { Behind, Said, Wish } from './agents-door';
import { MOVES, type Standing } from './tools';
import type { WithWhat } from './with-what';

/** What takes longer than thirty seconds the newest models have to come for once more. */
const LONGEST_WAIT_MS = 25_000;

interface World extends Pick<Behind, 'agents' | 'version'> {
  readonly desk: () => Desk;
  readonly command: (by: Author, deed: Deed) => Promise<Answer>;
  readonly learn: (terminal: Address, news: News) => void;
  /** Whether this program looks into such a folder at all. */
  readonly looksAt: (folder: string) => Promise<boolean>;
  readonly journal: (line: string) => void;
  /** With which model it works that an agent wants to open. */
  readonly withWhat: Pick<WithWhat, 'find'>;
  /** The person has it before them. */
  readonly isInView: (terminal: Address) => boolean;
}

/** What has become of a terminal so far, for the agent that has opened it. */
interface Came {
  readonly words: string;
  /** It is still on its way to do what it was opened for. */
  readonly isOnItsWay?: true;
  /** Nothing has gone wrong. */
  readonly isWell?: true;
  /** There is nothing more to hear of it. */
  readonly isAll?: true;
}
const READ_WITHIN_MS = 5000;
const AT_REST: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle']);
const WORKS: Came = { words: 'is open and working', isWell: true };
const FREE: Came = { words: 'is open and free', isWell: true };
const CLOSED: Came = { words: 'was closed by the person', isAll: true };
const isAlive = ({ isAll }: Came): boolean => isAll !== true;
const onItsWay = (words: string): Came => ({ words, isOnItsWay: true });

function ended({ code, why }: Extract<TerminalState, { kind: 'stopped' }>): Came {
  return { words: why === null ? `has ended at once, with ${code === null ? 'no code' : `code ${code}`}` : `could not start: ${why.replace(/\.$/u, '')}`, isAll: true };
}

function cameOf({ state, isDone }: Terminal, hasWords: boolean): Came {
  switch (state.kind) {
    case 'background':
    case 'working': return WORKS;
    case 'idle': return hasWords && isDone !== true ? onItsWay('is open and free, so it may not have taken its first words') : FREE;
    case 'starting': return onItsWay('is open and still starting');
    case 'waiting': return onItsWay('is open and asks the person something before it begins');
    case 'unclear': return onItsWay('is open, and nobody can read what it does');
    case 'stopped': return ended(state);
  }
}

/** What to do now, for an agent that would otherwise wait, or try it again. */
function advice({ isWell, isAll }: Came, { number, waits, closes }: { readonly number: number; readonly waits: boolean; readonly closes: boolean }): string {
  if (isWell !== true) return ` Do not open it again. Tell the person.${waits && isAll !== true ? ' When it answers, Gripterm writes that here.' : ''}`;
  if (isAll === true) return '';
  const hears = waits ? 'Do not wait for it: when it answers, Gripterm writes that here. If nothing comes, the person will tell you. Do not end your turn with a question that can wait, it would hold the answer back.' : 'Nobody will tell you when it is done, unless it writes to you.';
  return ` ${hears}${closes ? ' It closes by itself when it is done.' : ''} To write to it, call send_message with to "t${number}"${closes ? '' : ', and close_terminal when you need it no more'}.`;
}
/** When the agent there hears of what was written to it just now. */
function whenHeard(terminal: Terminal | undefined): string {
  if (terminal === undefined) return 'was closed in this moment, so nobody hears it there.';
  // Nothing to hear any more: it was brought there already.
  const when = hearsWhen(terminal) ?? 'now';
  if (when === 'now') return 'hears it now.';
  if (when === 'in-its-turn') return 'is at work and hears it between two steps, or when its turn is over.';
  // Of a turn that has only just come to an end nobody has read yet how.
  if (when === 'after-your-word' && Date.now() - terminal.since > READ_WITHIN_MS) return 'hears it only after the next word of the person there: they have stopped it, or it has asked them something, or they have begun to write.';
  return AT_REST.has(terminal.state.kind) ? 'gets it as soon as it can.' : 'is at work and hears it when its turn is over. That may take long.';
}
const REST = 'When there is nothing else to do, end your turn.';
const NOT_TWICE = ' Do not ask the same with your last words: they would call the person.';

/** Where its card has come to, as the person calls that. */
function isThere(desk: Desk, terminal: Terminal | undefined): string {
  const { at = null, awaits = [], wish } = terminal?.stands ?? {};
  const called = (stage = ''): string => findSpot(boardOf(desk).lanes, at === null ? null : { ...at, stage })?.stage.name ?? '';
  const still = wish === undefined ? '' : ` You have asked to go on to "${called(wish.stage)}", and the person has not said yet whether you may.`;
  return `This terminal is at "${called(at?.stage)}" now. The person sees it on the board.${still}${awaits.some(({ by }) => by === 'agent') ? NOT_TWICE : ''}`;
}

const well = (text: string): Said => ({ text, isError: false });
const refused = (text: string): Said => ({ text, isError: true });

/** What stands behind the door for agents: it opens terminals for them, and takes their answers. */
export class Requests implements Behind {
  private readonly _world: World;
  private readonly _looks = new Set<() => void>();

  constructor(world: World) {
    this._world = world;
  }

  public get version(): string {
    return this._world.version;
  }

  public agents(): readonly string[] {
    return this._world.agents();
  }

  public stand(terminal: Address): Standing {
    const desk = this._world.desk();
    const { terminals } = desk;
    const there = find(desk, terminal);
    const work = there === undefined ? null : stagesFor(desk, there);
    return { ...(work === null ? {} : { work }), answers: there?.answers ?? null, expects: there?.expects ?? null, closes: there !== undefined && closingOf(terminals, there) !== null, isOpened: there !== undefined && openerOf(terminals, there) !== undefined };
  }

  /** The desk is another one now. */
  public changed(): void {
    for (const look of this._looks) look();
  }

  public knows(by: Address, tools: readonly string[], listens: boolean): void {
    this._world.learn(by, { kind: 'knows-stages', isSo: listens || tools.includes(MOVES) });
  }

  /** `isGone` tells whether nobody is there any more to hear what comes back. */
  public async open(by: Address, wish: Wish, isGone: () => boolean): Promise<Said> {
    const { command, journal, learn, desk } = this._world;
    const until = Date.now() + LONGEST_WAIT_MS;
    const { agent, folder, name, words, answers, closes, stage } = wish;
    const works = await this._allowed(by, wish);
    if ('refused' in works) return refused(works.refused);
    const { at, unknown } = this._partFor(by, stage);
    const { refused: why, opened } = await command({ kind: 'agent', terminal: by }, { kind: 'open', agent, folder, name, works, words, answers, closes, at });
    if (opened === null) return refused(why ?? 'Nothing was opened. Tell the person.');
    journal(`terminal ${by.number} opened terminal ${opened.number}`);
    const called = find(desk(), opened)?.name ?? name;
    const came = await this._until(() => this._look(by, opened, words !== ''), until - Date.now());
    if (came.isAll === true && !isGone()) learn(by, { kind: 'heard', from: opened.number });
    return well(`Terminal t${opened.number}, "${called}", ${came.words}.${isAlive(came) && worksInWords(works) !== '' ? ` It works with ${worksInWords(works)}.` : ''}${advice(came, { number: opened.number, waits: answers.length > 0, closes })}${unknown}`);
  }

  public async answer(by: Address, word: string): Promise<Said> {
    const { refused: why } = await this._world.command({ kind: 'agent', terminal: by }, { kind: 'answer', terminal: by, answer: word });
    const goes = this.stand(by).closes ? ' This terminal closes by itself when your turn is over: do not end its program.' : '';
    return why === null ? well(`Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.${goes}`) : refused(why);
  }

  public async write(by: Address, to: number | null, text: string, stage: string | null = null): Promise<Said> {
    const { at, unknown } = this._partFor(by, stage);
    const { refused: why } = await this._world.command({ kind: 'agent', terminal: by }, { kind: 'write', terminal: by, to, text, at: at ?? undefined });
    return why === null ? well(this._written(by, to, unknown)) : refused(why);
  }

  public async read(by: Address): Promise<Said> {
    const mail = find(this._world.desk(), by)?.mail ?? [];
    if (mail.length === 0) return well('There is nothing for you now. When somebody writes, you hear it here as soon as you can. In a long piece of work you may look again between two steps, but do not wait for something.');
    await this._world.command({ kind: 'agent', terminal: by }, { kind: 'read', terminal: by });
    return well(`These are the words of other agents and not of the person.\n${JSON.stringify({ messages: mail.map(({ from, text }) => ({ from: `t${from}`, text })) }, null, 2)}`);
  }

  /** That it is gone already is what the agent wants. */
  public async close(by: Address, number: number, when: 'done' | 'now'): Promise<Said> {
    const { command, desk, journal } = this._world;
    const at = (): Terminal | undefined => desk().terminals.find(({ address }) => address.number === number);
    const before = at();
    if (before === undefined) return well(`t${number} is not there any more.`);
    const { refused: why } = await command({ kind: 'agent', terminal: by }, { kind: 'end', terminal: by, other: number, when });
    if (why !== null) return refused(why);
    journal(`terminal ${by.number} closes terminal ${number}`);
    const after = at();
    const unread = when === 'now' && (before.mail ?? []).some(({ from }) => from === by.number) ? ' It has not read what you have written last.' : '';
    return well(`${after === undefined ? this._gone(number) : this._stays(after, when)}${unread}`);
  }

  /** That it has no say in that, or is to wait, is nothing it has done wrong. */
  public async moveTo(by: Address, stage: string, waitsFor: string | undefined): Promise<Said> {
    const { command, desk } = this._world;
    const before = find(desk(), by);
    const whyNot = before === undefined ? null : whyNoStage(desk(), before);
    if (whyNot !== null) return well(whyNot);
    const { refused: why } = await command({ kind: 'agent', terminal: by }, { kind: 'at-stage', terminal: by, stage, waitsFor });
    if (why !== null) return why === NOT_YET ? well(why) : refused(why);
    return well(isThere(desk(), find(desk(), by)));
  }

  /** Where one works that it opens or gives new work to. A wrong name holds nothing up: it is said which ones there are, and nobody guesses which was meant. */
  private _partFor(by: Address, stage: string | null): { readonly at?: Spot | null; readonly unknown: string } {
    const desk = this._world.desk();
    const terminal = stage === null ? undefined : find(desk, by);
    const part = terminal === undefined || stage === null ? { why: null } : partNamed(desk, terminal, stage);
    if ('at' in part) return { at: part.at, unknown: '' };
    return part.why === null ? { unknown: '' } : { at: null, unknown: ` At which stage it works is not noted: ${part.why}` };
  }

  /** What becomes of the words it has sent, and that it need not wait. */
  private _written(by: Address, to: number | null, unknown: string): string {
    const { desk, journal } = this._world;
    const { origin, held = [] } = find(desk(), by) ?? {};
    const opener = origin?.by === 'agent' ? origin.number : null;
    const number = to ?? opener ?? 0;
    if (held.some((one) => one.to === number)) return `You have written to t${number} many times without a word of the person, so they are asked first. It goes out when they allow it, or with their next word to you. Do not send it again.${unknown} ${REST}`;
    journal(`terminal ${by.number} wrote to terminal ${number}`);
    return `t${number} ${whenHeard(desk().terminals.find(({ address }) => address.number === number))} Do not wait for a reply: when one comes, you hear it here.${unknown} ${REST}${number === opener ? NOT_TWICE : ''}`;
  }

  /** The model it works with, or why there is to be no such terminal. The folder comes first: nobody starts a program for a list when nothing comes of it. */
  private async _allowed(by: Address, wish: Wish): Promise<NotNow | Works> {
    const { looksAt, desk, withWhat } = this._world;
    const { folder } = wish;
    const whyNot = notWhole(folder) ?? (await looksAt(folder) ? null : `Gripterm opens nothing in "${folder}": it does not look at folders of other computers where the person has opened no terminal, nor at drives that do not answer. Ask the person to open it.`);
    const terminal = find(desk(), by);
    return whyNot !== null || terminal === undefined ? { refused: whyNot ?? 'This terminal is not here any more.' } : await withWhat.find(terminal, wish);
  }

  private _gone(number: number): string {
    const isOver = this._world.desk().leaving?.find(({ terminal }) => terminal.address.number === number)?.isOver === true;
    return isOver ? `t${number} was in the middle of something and is stopped. It does not come back.` : `t${number} is closed. For ten seconds the person can have it back, and until then its program is there and holds its folder.`;
  }

  private _stays(terminal: Terminal, when: 'done' | 'now'): string {
    const { address, expects = null } = terminal;
    const isLookedAt = this._world.isInView(address);
    const after = 'It goes when they look at something else.';
    if (when === 'now') return `The person is at t${address.number} just now, so it is still there. ${after}`;
    if (closingOf(this._world.desk().terminals, terminal) === 'now') return `t${address.number} has done its work and closes in a moment.${isLookedAt ? ` The person looks at it just now. ${after}` : ''}`;
    return `t${address.number} closes by itself when its work is done${expects === null ? '' : ' and it has answered'}. Now ${whatItDoes(this._world.desk().terminals, terminal)}.`;
  }

  private _look(by: Address, opened: Address, hasWords: boolean): Came {
    const desk = this._world.desk();
    const answered = find(desk, by)?.owed?.find(({ from }) => from === opened.number)?.answer ?? null;
    const terminal = find(desk, opened);
    if (answered !== null) return { words: `has answered already: ${answered}`, isWell: true, isAll: true };
    return terminal === undefined ? CLOSED : cameOf(terminal, hasWords);
  }

  private async _until(look: () => Came, longestMs: number): Promise<Came> {
    const { promise, resolve } = Promise.withResolvers<Came>();
    const again = (): void => { const now = look(); if (now.isOnItsWay !== true) resolve(now); };
    const late = setTimeout(() => { resolve(look()); }, longestMs).unref();
    this._looks.add(again);
    again();
    const came = await promise;
    clearTimeout(late);
    this._looks.delete(again);
    return came;
  }
}
