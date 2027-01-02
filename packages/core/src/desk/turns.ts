import type { Reason } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';

/** What becomes known of the turns of an agent by its screen and by the keys of the person. */
export type NewsOfTurns =
  /** The person has said something to the agent, and it has taken that up. What it has asked before is answered. */
  | { readonly kind: 'answered' }
  /** The person has pressed a key at something the agent itself has asked. */
  | { readonly kind: 'took-part' }
  /** Another question stands on the screen of an agent that waits than the one it has waited with. */
  | { readonly kind: 'asks-anew' }
  /** A question with answers to choose from has left the screen of an agent at rest. */
  | { readonly kind: 'question-gone' }
  /**
   * A turn is over, and this is how: with a question, with other words or with nothing so far. The
   * person may have stopped it. Or there was no turn at all, and the conversation was only made
   * shorter. It is told once more, with the same time, when more of its words are drawn than there
   * were before, or when it is certain that there are none.
   */
  | { readonly kind: 'turn-over'; readonly how: 'nothing' | 'question' | 'shortened' | 'silent' | 'stopped' | 'words'; readonly at: number;
    /** The screen is scrolled up, so nobody can see its end, and neither can we. */
    readonly isHidden?: true;
    /** Something of its own program has lain over it all the time since. */
    readonly isCovered?: true;
    /** The service of the agent has refused, and there is nothing else to come. */
    readonly isRefused?: true;
  }
  /** The person has this terminal before them, or comes to it just now. */
  | { readonly kind: 'looked'; readonly isComing?: true }
  /** And now they have it before them no more. */
  | { readonly kind: 'left' };

type Turned = Pick<Terminal, 'answered' | 'ended' | 'expects' | 'reason'>;
type Over = Extract<NewsOfTurns, { kind: 'turn-over' }>;

/** A question holds until it is answered, and so does what was cut off. Whoever has only not looked yet has something newer to look at now. */
const holds = ({ answered, reason }: Pick<Terminal, 'answered' | 'reason'>): boolean => !answered && !!reason && reason.kind !== 'unseen';

/** Whatever the agent says unasked after an answer, there is still one until it is seen. And when somebody waits for its answer nobody else would tell that it has stopped. */
function unseen({ answered, reason, expects = null }: Turned, { at, isRefused }: Over): Reason {
  const isUrgent = !!answered || reason?.isUrgent === true || isRefused === true || expects !== null;
  return { kind: 'unseen', since: at, ...(isUrgent ? { isUrgent } : {}) };
}

/** Nobody has asked for it, it has left no words, and what stands there already nobody has seen either. */
const addsNothing = ({ answered, reason }: Turned, { how, isRefused }: Over): boolean => how !== 'words' && !answered && isRefused !== true && reason?.kind === 'unseen';
const stays = (terminal: Turned, news: Over): boolean => holds(terminal) || addsNothing(terminal, news);

function reasonAfter(terminal: Turned, news: Over): Reason | null {
  const { how, at } = news;
  const { answered, reason = null } = terminal;
  switch (how) {
    case 'question': return { kind: 'asks', since: at };
    case 'shortened': return answered ? answered.before : reason;
    case 'stopped': return reason;
    case 'words':
    case 'silent':
    case 'nothing': return stays(terminal, news) ? reason : unseen(terminal, news);
  }
}

/** An end that the person has seen is not one that nobody has seen, however much more of it is drawn. */
const unlessSeen = ({ isSeen = false }: { readonly isSeen?: boolean }, reason: Reason | null): Reason | null => (isSeen && reason?.kind === 'unseen' ? null : reason);

type Ended = NonNullable<Terminal['ended']>;
const sameReason = (one: Reason | null, other: Reason | null): boolean => one === other || (one !== null && one.kind === other?.kind && one.since === other.since && one.isUrgent === other.isUrgent);
/** The very same when nothing is new. */
const withHidden = (ended: Ended, isHidden: boolean): Ended => ((ended.isHidden ?? false) === isHidden ? ended : { ...ended, isHidden });

/** What was told of this end first counts for nothing when more is known. */
function learnTheEnd(terminal: Turned, news: Over): Turned | null {
  const { answered = null, ended = null, expects = null, reason: now = null } = terminal;
  const before: Ended = ended?.at === news.at ? ended : { at: news.at, answered, reason: now };
  const after = withHidden(before, news.isHidden === true);
  const reason = unlessSeen(before, reasonAfter({ ...before, expects }, news));
  return sameReason(reason, now) && answered === null && after === before ? null : { reason, answered: null, ended: after };
}

const without = (kind: Reason['kind'], { reason }: Turned): Turned | null => (reason?.kind === kind ? { reason: null } : null);

/** It is seen for good, also when more of its words are drawn later. Of a question the person has only seen that it is there. Whoever comes for it knows of it, also when it is scrolled up. */
function seen({ reason, ended = null }: Turned, isComing: boolean): Turned | null {
  if (reason?.kind !== 'unseen') return null;
  return { reason: null, ...(ended === null ? {} : { ended: { ...ended, isSeen: true, ...(isComing ? { isHidden: false } : {}) } }) };
}

/** Whoever was there and goes has seen everything but an end that nobody could see. */
function left({ reason = null, ended = null }: Turned): Turned | null {
  if (reason !== null || ended?.isSeen !== true || ended.isHidden !== true) return null;
  return { reason: unseen(ended, { kind: 'turn-over', how: 'nothing', at: ended.at }), ended: { ...ended, isSeen: false } };
}

const answer = ({ answered, reason = null }: Turned): Turned | null => (answered ? null : { reason: null, answered: { before: reason } });

/** What changes at a terminal with this news; null when nothing does. */
export function learnTurn(terminal: Turned, news: NewsOfTurns): Turned | null {
  switch (news.kind) {
    case 'answered': return answer(terminal);
    case 'asks-anew':
    case 'took-part': return null;
    case 'question-gone': return without('asks', terminal);
    case 'looked': return seen(terminal, news.isComing === true);
    case 'left': return left(terminal);
    case 'turn-over': return learnTheEnd(terminal, news);
  }
}

/** Its turn has come to an end without a word about it: its program has gone, or is started again. */
export const withoutTurn = ({ isInTurn = false, answered = null }: Pick<Terminal, 'answered' | 'isInTurn'>): Partial<Terminal> => ({ ...(isInTurn ? { isInTurn: false } : {}), ...(answered === null ? {} : { answered: null }) });

/** What is cut off when everything ends now. A question in the middle of a turn is one the person has not answered. */
const CUT_OFF: Readonly<Partial<Record<TerminalState['kind'], Reason['kind']>>> = { waiting: 'asks', working: 'cut-off', background: 'command-cut-off' };
/** The first of them counts most. */
const FIRST: readonly Reason['kind'][] = ['asks', 'cut-off', 'command-cut-off', 'unseen'];

/** Why the person should come to it the next time, when everything ends now. */
export function reasonForTomorrow({ state, since, asked, reason = null, isInTurn = false }: Pick<Terminal, 'asked' | 'isInTurn' | 'reason' | 'since' | 'state'>): Reason | null {
  const kind = isInTurn || state.kind === 'background' ? CUT_OFF[state.kind] : undefined;
  if (kind === undefined) return reason;
  // What it asks now is newer than all it has asked before, and nobody can have passed it on with that.
  if (kind === 'asks') return { kind, since: asked ?? since };
  return reason !== null && FIRST.indexOf(reason.kind) <= FIRST.indexOf(kind) ? reason : { kind, since };
}
