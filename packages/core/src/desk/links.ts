import type { Held, Message, Terminal } from '../terminal/terminal';

/** The agent in the first has opened the second, and neither has gone on to another conversation since. */
export const hasOpened = (one: Terminal, other: Terminal): boolean => other.origin?.by === 'agent' && other.origin.number === one.address.number && other.isApart !== true;
/** This one has gone on to another conversation. */
export const apart = ({ origin }: Terminal): Partial<Terminal> => (origin?.by === 'agent' ? { isApart: true } : {});
export const openerOf = (terminals: readonly Terminal[], terminal: Terminal): Terminal | undefined => terminals.find((one) => hasOpened(one, terminal));
/** The terminal with this number, as long as an agent runs there. */
export const withAnAgent = (terminals: readonly Terminal[], number: number): Terminal | undefined => terminals.find(({ address, state }) => address.number === number && state.kind !== 'stopped');

/** How the person knows the terminal with this number. */
export const nameOf = (terminals: readonly Terminal[], number: number): string => terminals.find(({ address }) => address.number === number)?.name ?? `t${number}`;

/** Its agent is to be told that these have come. */
export const isDue = ({ isTold }: Message): boolean => isTold !== true;
const hasMailFrom = ({ mail = [] }: Terminal, number: number): boolean => mail.some(({ from }) => from === number);

/** The first message that waits for the person, as long as there is somebody to write and somebody to read it. */
export const asksToWrite = (terminals: readonly Terminal[], { held = [], state }: Terminal): Held | null => (state.kind === 'stopped' ? null : held.find(({ to }) => withAnAgent(terminals, to) !== undefined) ?? null);

/** It has come to an end with all it has read, so nothing more comes of that. What it has left running may still find out what it was asked. */
function isSettled({ state: { kind }, isDone, isRefused, reason, answered = null }: Terminal, wasAsked: boolean): boolean {
  return (kind === 'idle' || (kind === 'background' && !wasAsked)) && isDone === true && isRefused !== true && reason?.kind !== 'asks' && answered === null;
}
/** Whoever has opened this one would say something to it, and that waits for the person. */
export const isWrittenTo = (terminals: readonly Terminal[], terminal: Terminal): boolean => (openerOf(terminals, terminal)?.held ?? []).some(({ to }) => to === terminal.address.number);

/** A reply is there, and nobody has told it so yet. */
const isToHear = ({ mail = [] }: Terminal, from: Terminal): boolean => mail.some((one) => isDue(one) && one.from === from.address.number);

/** It has written to the one who has opened it. That one has not read it yet, or may still write back, or has done so. */
export function waitsForAReply(terminals: readonly Terminal[], terminal: Terminal): boolean {
  const { wrote = null, address } = terminal;
  const opener = wrote === null ? undefined : openerOf(terminals, terminal);
  return opener !== undefined && (hasMailFrom(opener, address.number) || !isSettled(opener, wrote === 'asked') || isWrittenTo(terminals, terminal) || isToHear(terminal, opener));
}

/** Who has read a message and has come to an end with it writes back no more. What it does later has nothing to do with that. */
export function withoutOldQuestions<Around extends { readonly terminals: readonly Terminal[] }>(desk: Around): Around {
  const over = desk.terminals.filter((one) => (one.wrote ?? null) !== null && openerOf(desk.terminals, one) !== undefined && !waitsForAReply(desk.terminals, one));
  return over.length === 0 ? desk : { ...desk, terminals: desk.terminals.map((one) => (over.includes(one) ? { ...one, wrote: null } : one)) };
}
