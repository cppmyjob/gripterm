import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { type Address, type Board, type Desk, NO_BOARD, NO_PLACES, type Origin, type Places, type Reason, type Terminal, type TerminalState, type Visited, type Written, inVain, isOfTheFolder, keyOf, reasonForTomorrow } from '@gripterm/core';
import { shape } from '@gripterm/protocol';
import { boardAsKept, placeAsKept, placesAgain } from './kept-board';
import { type KeptWorks, isWorks, isWritten, worksAgain } from './kept-parts';
import { readKept, unreadable, writeWhole } from './whole-file';

const VERSION = 1;
/** Without its list a machine cannot know which numbers it has given. It counts on from the seconds of the clock, far beyond any of them. */
const SECOND = 1000;

interface KeptTerminal {
  readonly number: number;
  readonly name: string;
  readonly agent: string;
  readonly folder: string;
  readonly conversation: string | null;
  /** Its program was running, so it is started again the next time. */
  readonly running: boolean;
  /** Left out when there are none, and by every program that did not know them. */
  readonly places?: Places | undefined;
  /** What the person has called it; null when nobody has. Left out by every program before 0.1.4. */
  readonly written?: Written | null | undefined;
  /** Since when it was at rest, or had ended. Left out while it did something else, and by every program before 0.1.5. */
  readonly since?: number | undefined;
  /** Why the person should come there the next time. Left out when there is no reason, and by every program before 0.1.5. What the agent has asked is written down nowhere. */
  readonly reason?: KeptReason | undefined;
  /** The own words of the person about it. Left out when there are none. */
  readonly note?: string | undefined;
  /** The group it stands in, and how it has come below another one. Left out for one that stands alone, and by every program before 0.1.6. */
  readonly group?: number | undefined;
  readonly origin?: Origin | undefined;
  /** Its agent has done its work. Left out when it has not, and by every program before 0.1.6. */
  readonly done?: boolean | undefined;
  /** The answers that somebody waits for who has opened it. Left out when nobody does, and by every program before 0.1.6. What it has answered is written down nowhere. */
  readonly expects?: readonly string[] | undefined;
  /** It had stopped without one of them. Then that is no news any more the next time. */
  readonly inVain?: boolean | undefined;
  /** The words it can answer with, whether or not somebody waits. Left out when nobody ever has, and by every program before 0.1.8. */
  readonly answers?: readonly string[] | undefined;
  /** It has nothing to do any more with the one who has opened it. Left out when it has, and by every program before 0.1.8. */
  readonly apart?: boolean | undefined;
  /** Whether the person has done something of their own there. Left out for one that they have opened, and by every program before 0.1.9. */
  readonly person?: boolean | undefined;
  /** The model and the effort that were chosen for it. Left out when nobody has, and by every program before 0.1.9. */
  readonly works?: KeptWorks | undefined;
}
type KeptReason = Pick<Reason, 'kind' | 'since'>;
interface Kept {
  readonly version: number;
  readonly nextNumber: number;
  readonly terminals: readonly KeptTerminal[];
  /** Left out by every program that did not know it. */
  readonly visited?: readonly Visited[] | undefined;
}

const { record, text, count, whole, word, orNull, orMissing, oneOf, yesOrNo, listOf } = shape;
const isPlaces = record<Places>({ added: listOf(text), found: listOf(text), dropped: listOf(text), unseen: orMissing(listOf(text)) });
const isReason = record<KeptReason>({ kind: word('asks', 'command-cut-off', 'cut-off', 'unseen'), since: count });
const isOrigin = oneOf<Origin>(record<Extract<Origin, { by: 'agent' }>>({ by: word('agent'), number: count, name: text }), record<Extract<Origin, { by: 'person' }>>({ by: word('person') }));
const isTerminal = record<KeptTerminal>({
  number: count, name: text, agent: text, folder: text, conversation: orNull(text), running: yesOrNo, places: orMissing(isPlaces), written: orMissing(orNull(isWritten)),
  since: orMissing(count), reason: orMissing(isReason), note: orMissing(text), group: orMissing(count), origin: orMissing(isOrigin), done: orMissing(yesOrNo), expects: orMissing(listOf(text)), answers: orMissing(listOf(text)), apart: orMissing(yesOrNo), person: orMissing(yesOrNo), works: orMissing(isWorks), inVain: orMissing(yesOrNo),
});
const isList = record<Kept>({
  version: whole,
  nextNumber: count,
  terminals: listOf(isTerminal),
  visited: orMissing(listOf(record<Visited>({ folder: text, at: orNull(count) }))),
});
const isKept = (value: unknown): value is Kept => isList(value) && value.version === VERSION;

const isEmpty = ({ added, found, dropped }: Places = NO_PLACES): boolean => added.length + found.length + dropped.length === 0;

/** Before 0.1.4 nobody has written down who has given a name. The name of the folder nobody has written; any other one the person has, and it may be of another conversation than the one that is open now. */
const guessed = ({ name, folder }: KeptTerminal, now: number): Written | null => (isOfTheFolder(name, folder) ? null : { name, at: now, conversation: null, isKnown: true });

const RESTS: ReadonlySet<TerminalState['kind']> = new Set(['background', 'idle', 'stopped']);

/** Since when it is at rest. One that is only being started was so before. */
const restOf = ({ state, since, restedSince = null }: Terminal): number | null => (RESTS.has(state.kind) ? since : restedSince);

const chosenFor = ({ works }: Terminal): Partial<KeptTerminal> => (works === undefined ? {} : { works });
/** What the person has noted, and where it stands among the others. */
const ownPlace = ({ note = null, group, origin, hadPerson, isDone }: Terminal): Partial<KeptTerminal> => ({
  ...(note === null ? {} : { note }), ...(group === undefined ? {} : { group }), ...(origin === undefined ? {} : { origin }), ...(hadPerson === undefined ? {} : { person: hadPerson }), ...(isDone === true ? { done: true } : {}),
});

/** That it has stopped is no news the next time. Whoever has written has said something at least. */
const isKnown = ({ saidStop = false, wrote = null }: Terminal, isInVain: boolean): boolean => isInVain || saidStop || wrote !== null;
/** What somebody waits for who has opened it. That it was to close by itself is written down nowhere: what the person has left there in the evening they find in the morning. */
function waitedFor(terminal: Terminal, isInVain: boolean): Partial<KeptTerminal> {
  const { answers, expects = null, isApart = false } = terminal;
  return { ...(answers === undefined ? {} : { answers }), ...(isApart ? { apart: true } : {}), ...(expects === null ? {} : { expects, ...(isKnown(terminal, isInVain) ? { inVain: true } : {}) }) };
}

function terminalAsKept(terminal: Terminal, isInVain: boolean): KeptTerminal {
  const { address, name, agent, folder, places, conversation, state, written = null } = terminal;
  const [since, reason] = [restOf(terminal), reasonForTomorrow(terminal)];
  return {
    number: address.number, name, agent, folder, conversation: conversation?.id ?? null, running: state.kind !== 'stopped', ...(isEmpty(places) ? {} : { places }), written,
    ...(since === null ? {} : { since }), ...(reason === null ? {} : { reason: { kind: reason.kind, since: reason.since } }), ...ownPlace(terminal), ...chosenFor(terminal), ...waitedFor(terminal, isInVain), ...placeAsKept(terminal),
  };
}

const asKept = (desk: Desk): string => {
  const { nextNumber, terminals, visited } = desk;
  const lost = new Set(inVain(desk).map(keyOf));
  const kept = {
    version: VERSION,
    nextNumber,
    terminals: terminals.map((terminal) => terminalAsKept(terminal, lost.has(keyOf(terminal.address)))),
    ...(visited === undefined ? {} : { visited }), ...boardAsKept(desk),
  };
  return `${JSON.stringify(kept, null, 2)}\n`;
};

const chosenBefore = ({ works }: KeptTerminal): Pick<Terminal, 'works'> => (works === undefined ? {} : { works: worksAgain(works) });
/** Why the person should come, what they have noted, where it stands among the others, and since when the agent is at rest that is started again now. */
const left = ({ running, since, reason, note, group, origin, person, done = false }: KeptTerminal): Partial<Terminal> => ({
  ...(running && since !== undefined ? { restedSince: since } : {}), ...(reason === undefined ? {} : { reason: { ...reason, isEarlier: true } }), ...(note === undefined ? {} : { note }),
  ...(group === undefined ? {} : { group }), ...(origin === undefined ? {} : { origin }), ...(person === undefined ? {} : { hadPerson: person }), ...(done ? { isDone: true } : {}),
});
const stillWaitedFor = ({ expects, answers = expects, apart: isApart = false, inVain: isInVain = false }: KeptTerminal): Partial<Terminal> => ({
  ...(answers === undefined ? {} : { answers }), ...(isApart ? { isApart } : {}), ...(expects === undefined ? {} : { expects, ...(isInVain ? { saidStop: true } : {}) }),
});

/** A terminal as it was, without its program. */
function again(kept: KeptTerminal, address: Address, now: number): Terminal {
  const { name, agent, folder, places, conversation, running, since = now } = kept;
  const written = kept.written === undefined ? guessed(kept, now) : kept.written;
  return {
    address, name, agent, folder, state: { kind: 'stopped', code: null, why: null }, since: running ? now : since, conversation: conversation === null ? null : { id: conversation },
    ...(places === undefined ? {} : { places }), ...(written === null ? {} : { written }), ...left(kept), ...chosenBefore(kept), ...stillWaitedFor(kept),
  };
}

/** A desk without a board says nothing of one. */
const withBoard = (board: Board): Partial<Desk> => (board.closed.length + board.order.length === 0 ? {} : { board: { ...NO_BOARD, ...board } });

export interface Remembered {
  readonly desk: Desk;
  /** Those whose programs were running when the list was written. */
  readonly running: readonly Address[];
  /** Where a list that could not be read lies now; null when there was none. */
  readonly putAside: string | null;
  /** Something about the board could not be read, and this is where a copy of the whole list lies, or why there is none. Null when nothing was wrong with that. */
  readonly copied: { readonly to: string } | { readonly refused: string } | null;
}

/** The list of terminals on the disk. */
export class DeskFile {
  private readonly _file: string;
  private readonly _machineFile: string;
  private readonly _machineName: string;
  private _last = '';

  constructor(folder: string, machineName: string) {
    this._file = path.join(folder, 'desk.json');
    // Apart from the list, so that a broken list does not make another machine of this one.
    this._machineFile = path.join(folder, 'machine');
    this._machineName = machineName;
  }

  public read(now: number): Remembered {
    const { id: machine, fresh } = this._machine();
    const { kept, putAside } = readKept(this._file, isKept, now);
    const { nextNumber, terminals, visited }: Omit<Kept, 'version'> = kept ?? { nextNumber: fresh ? 1 : Math.ceil(now / SECOND), terminals: [] };
    const at = (number: number): Address => ({ machine, number });
    const { of, board, isBroken } = placesAgain(kept ?? { terminals: [] }, at);
    return {
      desk: {
        machine: { id: machine, name: this._machineName },
        nextNumber,
        terminals: terminals.map((terminal) => ({ ...again(terminal, at(terminal.number), now), ...of(terminal.number) })),
        ...(visited === undefined ? {} : { visited }), ...withBoard(board),
      },
      running: terminals.filter(({ running }) => running).map(({ number }) => at(number)),
      putAside, copied: isBroken ? this._copy() : null,
    };
  }

  /** Writes only what is worth remembering: a state that comes and goes is not. */
  public write(desk: Desk): void {
    const next = asKept(desk);
    if (next === this._last) return;
    writeWhole(this._file, next);
    this._last = next;
  }

  /** What nobody could read is gone from the list with the next word that is written, so the whole of it stays beside. It is called by the time it was written: until then every start would leave another one. */
  private _copy(): Remembered['copied'] {
    try {
      const beside = unreadable(this._file, Math.round(statSync(this._file).mtimeMs));
      copyFileSync(this._file, beside);
      return { to: beside };
    } catch (error) {
      return { refused: String(error) };
    }
  }

  private _machine(): { readonly id: string; readonly fresh: boolean } {
    if (existsSync(this._machineFile)) return { id: readFileSync(this._machineFile, 'utf8').trim(), fresh: false };
    const id = randomUUID();
    writeWhole(this._machineFile, `${id}\n`);
    return { id, fresh: true };
  }
}
