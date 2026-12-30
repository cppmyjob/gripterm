import { type Address, type Author, type Deed, type Desk, type News, type Terminal, type TerminalState, find } from '@gripterm/core';
import type { Answer } from '../desk/desk-keeper';
import { notWhole } from '../programs/prepare';
import type { Behind, Said, Wish } from './agents-door';

/** What takes longer than thirty seconds the newest models have to come for once more. */
const LONGEST_WAIT_MS = 25_000;

interface World extends Pick<Behind, 'agents' | 'version'> {
  readonly desk: () => Desk;
  readonly command: (by: Author, deed: Deed) => Promise<Answer>;
  readonly learn: (terminal: Address, news: News) => void;
  /** Whether this program looks into such a folder at all. */
  readonly looksAt: (folder: string) => Promise<boolean>;
  readonly journal: (line: string) => void;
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
const WORKS: Came = { words: 'is open and working', isWell: true };
const FREE: Came = { words: 'is open and free', isWell: true };
const CLOSED: Came = { words: 'was closed by the person', isAll: true };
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
function advice({ isWell, isAll }: Came, waits: boolean): string {
  if (isWell !== true) return ` Do not open it again. Tell the person.${waits && isAll !== true ? ' When it answers, Gripterm writes that here.' : ''}`;
  if (isAll === true) return '';
  return waits ? ' Do not wait for it: when it answers, Gripterm writes that here. If nothing comes, the person will tell you. Do not end your turn with a question that can wait, it would hold the answer back.' : ' Nobody will tell you when it is done.';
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

  public expects(terminal: Address): readonly string[] | null {
    return find(this._world.desk(), terminal)?.expects ?? null;
  }

  /** The desk is another one now. */
  public changed(): void {
    for (const look of this._looks) look();
  }

  /** `isGone` tells whether nobody is there any more to hear what comes back. */
  public async open(by: Address, { agent, folder, name, words, answers }: Wish, isGone: () => boolean): Promise<Said> {
    const { looksAt, command, journal, learn, desk } = this._world;
    const whyNot = notWhole(folder) ?? (await looksAt(folder) ? null : `Gripterm opens nothing in "${folder}": it does not look at folders of other computers where the person has opened no terminal, nor at drives that do not answer. Ask the person to open it.`);
    if (whyNot !== null) return refused(whyNot);
    const { refused: why, opened } = await command({ kind: 'agent', terminal: by }, { kind: 'open', agent, folder, name, words, answers });
    if (opened === null) return refused(why ?? 'Nothing was opened. Tell the person.');
    journal(`terminal ${by.number} opened terminal ${opened.number}`);
    const called = find(desk(), opened)?.name ?? name;
    const came = await this._until(() => this._look(by, opened, words !== ''));
    if (came.isAll === true && !isGone()) learn(by, { kind: 'told', from: opened.number });
    return well(`Terminal t${opened.number}, "${called}", ${came.words}.${advice(came, answers.length > 0)}`);
  }

  public async answer(by: Address, word: string): Promise<Said> {
    const { refused: why } = await this._world.command({ kind: 'agent', terminal: by }, { kind: 'answer', terminal: by, answer: word });
    return why === null ? well('Whoever has opened this terminal hears it. Do not end your turn with a question that can wait.') : refused(why);
  }

  private _look(by: Address, opened: Address, hasWords: boolean): Came {
    const desk = this._world.desk();
    const answered = find(desk, by)?.owed?.find(({ from }) => from === opened.number)?.answer ?? null;
    const terminal = find(desk, opened);
    if (answered !== null) return { words: `has answered already: ${answered}`, isWell: true, isAll: true };
    return terminal === undefined ? CLOSED : cameOf(terminal, hasWords);
  }

  private async _until(look: () => Came): Promise<Came> {
    const { promise, resolve } = Promise.withResolvers<Came>();
    const again = (): void => { const now = look(); if (now.isOnItsWay !== true) resolve(now); };
    const late = setTimeout(() => { resolve(look()); }, LONGEST_WAIT_MS).unref();
    this._looks.add(again);
    again();
    const came = await promise;
    clearTimeout(late);
    this._looks.delete(again);
    return came;
  }
}
