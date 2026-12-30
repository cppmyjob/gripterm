import type { Reason } from '../terminal/reason';
import type { TerminalState } from '../terminal/state';
import type { Terminal } from '../terminal/terminal';

/** What becomes known of the turns of an agent by its screen and by the keys of the person. */
export type NewsOfTurns =
  /** The person has said something to the agent, and it has taken that up. What it has asked before is answered. */
  | { readonly kind: 'answered' }
  /** A question with answers to choose from has left the screen of an agent at rest. */
  | { readonly kind: 'question-gone' }
  /**
   * A turn is over, and this is how: with a question, with other words or with nothing so far. The
   * person may have stopped it. Or there was no turn at all, and the conversation was only made
   * shorter. It is told once more, with the same time, when more of its words are drawn than there
   * were before, or when it is certain that there are none.
   */
  | { readonly kind: 'turn-over'; readonly how: 'nothing' | 'question' | 'shortened' | 'silent' | 'stopped' | 'words'; readonly at: number }
  /** The person has this terminal before them. */
  | { readonly kind: 'looked' };

type Turned = Pick<Terminal, 'answered' | 'ended' | 'reason'>;

/** A question holds until it is answered, and so does what was cut off. Whoever has only not looked yet has something newer to look at now. */
const holds = ({ answered, reason }: Pick<Terminal, 'answered' | 'reason'>): boolean => !answered && !!reason && reason.kind !== 'unseen';

/** Whatever the agent says unasked after an answer, there is still one until it is seen. */
const unseen = ({ answered, reason }: Pick<Terminal, 'answered' | 'reason'>, at: number): Reason => ({ kind: 'unseen', since: at, ...(answered || reason?.isAnswer === true ? { isAnswer: true } : {}) });

function reasonAfter(terminal: Pick<Terminal, 'answered' | 'reason'>, { how, at }: Extract<NewsOfTurns, { kind: 'turn-over' }>): Reason | null {
  const { answered, reason = null } = terminal;
  switch (how) {
    case 'question': return { kind: 'asks', since: at };
    case 'shortened': return answered ? answered.before : reason;
    case 'stopped': return reason;
    case 'words':
    case 'silent':
    case 'nothing': return holds(terminal) ? reason : unseen(terminal, at);
  }
}

/** An end that the person has seen is not one that nobody has seen, however much more of it is drawn. */
const unlessSeen = ({ isSeen = false }: { readonly isSeen?: boolean }, reason: Reason | null): Reason | null => (isSeen && reason?.kind === 'unseen' ? null : reason);

/** What was told of this end first counts for nothing when more is known. */
function learnTheEnd({ answered = null, ended = null, reason: now = null }: Turned, news: Extract<NewsOfTurns, { kind: 'turn-over' }>): Turned | null {
  const before = ended?.at === news.at ? ended : { at: news.at, answered, reason: now };
  const reason = unlessSeen(before, reasonAfter(before, news));
  return reason === now && answered === null ? null : { reason, answered: null, ended: before };
}

const without = (kind: Reason['kind'], { reason }: Turned): Turned | null => (reason?.kind === kind ? { reason: null } : null);

/** It is seen for good, also when more of its words are drawn later. Of a question the person has only seen that it is there. */
const seen = ({ reason, ended = null }: Turned): Turned | null => (reason?.kind === 'unseen' ? { reason: null, ...(ended === null ? {} : { ended: { ...ended, isSeen: true } }) } : null);

/** What changes at a terminal with this news; null when nothing does. */
export function learnTurn(terminal: Turned, news: NewsOfTurns): Turned | null {
  const { answered, reason = null } = terminal;
  switch (news.kind) {
    case 'answered': return answered ? null : { reason: null, answered: { before: reason } };
    case 'question-gone': return without('asks', terminal);
    case 'looked': return seen(terminal);
    // That there are no words is only certain now. The person may have looked at it meanwhile.
    case 'turn-over': return news.how === 'silent' && terminal.ended?.at === news.at ? null : learnTheEnd(terminal, news);
  }
}

/** Its turn has come to an end without a word about it: its program has gone, or is started again. */
export const withoutTurn = ({ isInTurn = false, answered = null }: Pick<Terminal, 'answered' | 'isInTurn'>): Partial<Terminal> => ({ ...(isInTurn ? { isInTurn: false } : {}), ...(answered === null ? {} : { answered: null }) });

/** What is cut off when everything ends now. A question in the middle of a turn is one the person has not answered. */
const CUT_OFF: Readonly<Partial<Record<TerminalState['kind'], Reason['kind']>>> = { waiting: 'asks', working: 'cut-off', background: 'command-cut-off' };
/** The first of them counts most. */
const FIRST: readonly Reason['kind'][] = ['asks', 'cut-off', 'command-cut-off', 'unseen'];

/** Why the person should come to it the next time, when everything ends now. */
export function reasonForTomorrow({ state, since, reason = null, isInTurn = false }: Pick<Terminal, 'isInTurn' | 'reason' | 'since' | 'state'>): Reason | null {
  const kind = isInTurn || state.kind === 'background' ? CUT_OFF[state.kind] : undefined;
  if (kind === undefined) return reason;
  return reason !== null && FIRST.indexOf(reason.kind) <= FIRST.indexOf(kind) ? reason : { kind, since };
}
