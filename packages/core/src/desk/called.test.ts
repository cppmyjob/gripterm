import { describe, expect, it } from 'vitest';
import type { AgentNews } from '../agent/agent';
import type { Deed } from '../command/command';
import type { Terminal } from '../terminal/terminal';
import type { Desk } from './desk';
import { learn } from './learn';
import { nameToTell } from './names';
import { obey } from './obey';

const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const HERE = at(1);
type Step = AgentNews | Deed;
const DEEDS: ReadonlySet<string> = new Set(['close', 'open', 'rename', 'restart']);
const isDeed = (step: Step): step is Deed => DEEDS.has(step.kind);

/** One thing after the other happens to the first terminal, each a second after the one before. */
function after(steps: readonly Step[], from: Desk = { machine: { id: 'home', name: 'Home' }, nextNumber: 1, terminals: [] }): Desk {
  return steps.reduce<Desk>((desk, step, place) => {
    const now = (place + 1) * 1000;
    if (!isDeed(step)) return learn(desk, HERE, step, now);
    const outcome = obey(desk, { by: { kind: 'person', at: 'here' }, deed: step }, { now, agents: ['first'] });
    if (outcome.kind === 'refused') throw new Error(outcome.why);
    return outcome.desk;
  }, from);
}
const first = (desk: Desk): Terminal => { const [terminal] = desk.terminals; if (terminal === undefined) throw new Error('nobody is there'); return terminal; };
/** What stands in the list after each of the last steps. */
const names = (before: readonly Step[], ...steps: readonly Step[]): readonly string[] => steps.map((_, place) => first(after([...before, ...steps.slice(0, place + 1)])).name);

const open = (name: string): Deed => ({ kind: 'open', name, agent: 'first', folder: 'C:\\work\\shop-web' });
const goes = (id: string): AgentNews => ({ kind: 'conversation', id });
const called = (name: string | null, saidAt: number | null = null): AgentNews => ({ kind: 'name', name, saidAt });
const KNOWS: AgentNews = { kind: 'knows-name' };

describe('a terminal the person has called something', () => {
  const REVIEW = [open('review'), goes('a'), KNOWS];

  it('is called so whatever the agent makes of the conversation: its first words, a title, one that was branched off or begun anew', () => {
    expect(names(REVIEW, called('look at the prices'), called('Check the prices'), goes('b'), called('look at the prices (Branch)'), goes('c'), called(null))).toStrictEqual(Array.from({ length: 6 }, () => 'review'));
  });

  it('until they say something else: here, or there after that, or by going to a conversation that is called something. Then it goes with the conversation', () => {
    expect(names(REVIEW, called('my talk', 500), called('my talk', 4500), called('my talk (Branch)'))).toStrictEqual(['review', 'my talk', 'my talk (Branch)']);
    expect(names(REVIEW, called('my talk', 9000), { kind: 'rename', terminal: HERE, name: ' prices ' }, called('Something else'), called('my talk', 4000))).toStrictEqual(['my talk', 'prices', 'prices', 'prices']);
  });

  it('the same words again are a word of the person too, and so is that name in another terminal: there it gets a number, and the agent hears it as it was written', () => {
    const again = after([...REVIEW, called('plans', 9000), { kind: 'rename', terminal: HERE, name: 'plans' }, called('Another title')]);
    expect(first(again)).toMatchObject({ name: 'plans', written: { name: 'plans', at: 5000, conversation: 'a', isKnown: false } });
    const two = after([...REVIEW, open('Review')]);
    expect(two.terminals.map(({ name, written }) => [name, written?.name])).toStrictEqual([['review', 'review'], ['Review 2', 'Review']]);
  });

  it('starts over with that name', () => {
    expect(names([...REVIEW, { kind: 'ended', code: 0, why: null } as unknown as AgentNews], { kind: 'restart', terminal: HERE, fresh: true }, goes('b'))).toStrictEqual(['review', 'review']);
  });
});

describe('a terminal nobody has called anything', () => {
  const NAMELESS = [open('  '), goes('a')];

  it('has the name of a file where its first words name a whole path. What the person has called it stays as it is', () => {
    expect(names(NAMELESS, called('C:\\work\\shop\\plan.md check this'), called('C:\\work\\shop\\plan.md', 9000))).toStrictEqual(['plan.md check this', 'C:\\work\\shop\\plan.md']);
  });

  it('is called as its agent calls the conversation, and by the folder while that is not called anything', () => {
    expect(names(NAMELESS.slice(0, 1), goes('a'), called(null), called('look at the prices'), called('Check the prices'), called('my talk', 6000), goes('b'), called(null))).toStrictEqual([
      'shop-web', 'shop-web', 'look at the prices', 'Check the prices', 'my talk', 'my talk', 'shop-web',
    ]);
  });

  it('gets a number when somebody has that name, and the desk stays as it was when nothing is new', () => {
    const two = after([...NAMELESS, called('Task'), open('task')]);
    expect(two.terminals.map(({ name }) => name)).toStrictEqual(['Task', 'task 2']);
    expect(learn(two, HERE, called('Task'), 9000)).toBe(two);
    expect(learn(two, at(2), called('Task'), 9000)).toBe(two);
  });

  it('starts over by the name of the folder', () => {
    const ended = after([...NAMELESS, called('Check the prices')]);
    const stopped: Desk = { ...ended, terminals: [{ ...first(ended), state: { kind: 'stopped', code: 0, why: null } }] };
    expect(first(after([{ kind: 'restart', terminal: HERE, fresh: true }], stopped)).name).toBe('shop-web');
    expect(first(after([{ kind: 'restart', terminal: HERE, fresh: false }], stopped)).name).toBe('Check the prices');
  });

  it('a name of many lines is one line in the list', () => {
    expect(names(NAMELESS, called('look at\n  the prices\u0007\tplease'))).toStrictEqual(['look at the prices please']);
  });
});

describe('what an agent has to be told of the name when it is started', () => {
  const told = (...steps: readonly Step[]): unknown => nameToTell(first(after(steps)));

  it('nothing when nobody has written one. Otherwise that, and whether its conversation is called so already', () => {
    expect(told(open(''), goes('a'), called('my talk', 5000))).toBeNull();
    expect(told(open('review'))).toStrictEqual({ words: 'review', isKnown: false });
    expect(told(open('review'), goes('a'))).toStrictEqual({ words: 'review', isKnown: false });
    expect(told(open('review'), goes('a'), KNOWS)).toStrictEqual({ words: 'review', isKnown: true });
  });

  it('one that was written later is for the conversation that was open, and for the one that goes on with it. Another one is left as it is called', () => {
    const LATER: readonly Step[] = [open('review'), goes('a'), KNOWS, { kind: 'rename', terminal: HERE, name: 'prices' }];
    expect(told(...LATER)).toStrictEqual({ words: 'prices', isKnown: false });
    expect(told(...LATER, { kind: 'conversation', id: 'b', continues: true })).toStrictEqual({ words: 'prices', isKnown: false });
    expect(told(...LATER, goes('b'))).toStrictEqual({ words: 'prices', isKnown: true });
    expect(told(...LATER, goes('b'), { kind: 'conversation', id: 'c', continues: true })).toStrictEqual({ words: 'prices', isKnown: true });
  });

  it('an agent that says it has heard a name nobody has written has said nothing', () => {
    const nameless = after([open(''), goes('a')]);
    expect(learn(nameless, HERE, KNOWS, 9000)).toBe(nameless);
  });
});
