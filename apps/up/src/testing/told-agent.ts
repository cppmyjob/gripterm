import { type Address, type Agent, type Desk, type News, type Terminal, learn, phraseFor } from '@gripterm/core';
import { Teller } from '../desk/teller';
import { SILENT } from './silent';
import { STAND_IN } from './started';

const HOME: Address = { machine: 'home', number: 1 };
const LATER = 5;
/** What came of a terminal that this one has opened, and how its agent is told. */
export const FAILED = { from: 12, answer: 'failed' };
export const PHRASE = phraseFor({ mail: [], news: FAILED });
const SHOP: Terminal = { address: HOME, name: 'shop', agent: 'first-agent', folder: '/work', state: { kind: 'idle' }, since: 1, conversation: null, isDone: true, owed: [FAILED] };

interface World {
  readonly screen: { line: string | null; isEndSeen: boolean; isInUse: boolean; inViewMs: number | null; quietMs: number; shows: (pasted: string) => string };
  readonly did: string[];
  readonly teller: Teller;
  readonly hear: (news: News) => void;
  readonly owed: () => readonly unknown[];
  readonly words: () => string | null | undefined;
  readonly become: (more: Partial<Terminal>) => void;
  readonly desk: () => Desk;
}

/** One terminal whose line is drawn by the test. `takes` tells what stands in it after Enter. */
export function toldAgent(over: Partial<Terminal> = {}, { agent = {}, takes = (): string | null => '' }: { readonly agent?: Partial<Agent>; readonly takes?: (line: string) => string | null } = {}): World {
  let desk: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 20, terminals: [{ ...SHOP, ...over }] };
  const screen: World['screen'] = { line: '', isEndSeen: true, isInUse: false, inViewMs: null, quietMs: Infinity, shows: (pasted) => pasted };
  const did: string[] = [];
  const teller = new Teller({
    desk: () => desk,
    agent: () => ({ ...STAND_IN, kind: 'first-agent', ...SILENT, line: () => screen.line, said: () => (screen.isEndSeen ? { kind: 'nothing' } : null), ...agent }),
    stage: () => ({
      get isInUse() { return screen.isInUse; },
      get quietMs() { return screen.quietMs; },
      look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }),
      paste: (text, by) => { did.push(`${by}: ${text}`); screen.line = screen.shows(text); },
      type: (text, by) => { did.push(`${by}: ${JSON.stringify(text)}`); screen.line = takes(screen.line ?? ''); },
    }),
    inViewMs: () => screen.inViewMs,
    learn: (address, news) => { hear(news, address); },
    send: async (address, text) => { did.push(`person: ${text}`); hear({ kind: 'words-sent', text }, address); await Promise.resolve(); },
  });
  function hear(news: News, address = HOME): void { desk = learn(desk, address, news, LATER); teller.look(); }
  return { screen, did, teller, hear, desk: () => desk, owed: () => desk.terminals[0]?.owed ?? [], words: () => desk.terminals[0]?.firstWords, become: (more: Partial<Terminal>) => { desk = { ...desk, terminals: desk.terminals.map((one) => ({ ...one, ...more })) }; teller.look(); } };
}
