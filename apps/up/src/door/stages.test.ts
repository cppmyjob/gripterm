import { tmpdir } from 'node:os';
import { type Address, type Desk, type Lane, type Terminal, laneOf, obey, withLanes } from '@gripterm/core';
import { describe, expect, it, vi } from 'vitest';
import type { Said } from './agents-door';
import { Requests } from './requests';

const at = (number: number): Address => ({ machine: 'home', number });
const LANE = (more = ''): Lane => laneOf('shop', `{${more}"people":["PM"],"stages":["Plan","Code",{"name":"Test","askMe":true},"PR"]}`, undefined);
const terminalAt = (stage: string | null): Terminal => ({ address: at(1), name: 'SHOP-101', agent: 'first-agent', folder: '/shop', state: { kind: 'working' }, since: 1, conversation: null, stands: { at: stage === null ? null : { workflow: 'shop', stage } } });

/** An agent at this stage that says where it is. */
function working(stage: string | null, lanes: readonly Lane[] = [LANE()]): { readonly moves: (to: string, waitsFor?: string) => Promise<Said>; readonly requests: Requests; readonly desk: () => Desk } {
  let desk = withLanes({ machine: { id: 'home', name: 'Home' }, nextNumber: 12, terminals: [terminalAt(stage)] }, lanes);
  const requests = new Requests({
    version: '1', agents: () => ['first-agent'], desk: () => desk, journal: () => undefined, learn: () => undefined, isInView: () => false, looksAt: async () => await Promise.resolve(true), withWhat: { find: async () => await Promise.resolve({ model: null, effort: null }) },
    command: async (by, deed) => {
      const outcome = obey(desk, { by, deed }, { now: 1, agents: ['first-agent'], guarded: { 'first-agent': new Set() } });
      if (outcome.kind === 'done') ({ desk } = outcome);
      return await Promise.resolve(outcome.kind === 'refused' ? { refused: outcome.why, opened: null } : { refused: outcome.but ?? null, opened: outcome.opened });
    },
  });
  return { moves: async (to, waitsFor) => await requests.moveTo(at(1), to, waitsFor), requests, desk: () => desk };
}

describe('the stage of one that works for an agent', () => {
  const WISH = { agent: 'first-agent', folder: tmpdir(), name: 'the test', words: '', answers: [], closes: false, model: null, effort: null, about: {} };
  const UNKNOWN = 'At which stage it works is not noted: There is no stage "Ship" here. These are the stages: Plan, Code, Test, PR. Name one of them.';
  const at2 = (desk: Desk): string | undefined => desk.terminals.find(({ address }) => address.number === 12)?.stands?.at?.stage;

  it('is noted when it opens that one, and with new work. A wrong name holds nothing up, and the agent hears which ones there are', async () => {
    vi.useFakeTimers();
    const opens = async (stage: string | null, from: string | null = 'plan'): Promise<readonly [string | undefined, boolean, boolean]> => {
      const { requests, desk } = working(from);
      const said = requests.open(at(1), { ...WISH, stage }, () => false);
      await vi.advanceTimersByTimeAsync(30_000);
      const { text, isError } = await said;
      return [at2(desk()), isError, text.includes(UNKNOWN)];
    };
    expect([await opens('test'), await opens('Ship'), await opens(null), await opens('Ship', null)]).toStrictEqual([['test', false, false], [undefined, false, true], [undefined, false, false], [undefined, false, false]]);
    const { requests, desk } = working('plan');
    const open = requests.open(at(1), { ...WISH, stage: 'Code' }, () => false);
    await vi.advanceTimersByTimeAsync(30_000);
    await open;
    const writes = async (stage: string): Promise<readonly [string | undefined, boolean]> => { const { text } = await requests.write(at(1), 12, 'And now this', stage); return [at2(desk()), text.includes(UNKNOWN)]; };
    expect([await writes('Test'), await writes('Ship')]).toStrictEqual([['test', false], ['test', true]]);
    // What it hears is true: after a wrong name nobody guesses by the first words either.
    const guesses = async (stage: string | null): Promise<readonly [string | undefined, boolean]> => {
      const wrong = working('plan', [laneOf('shop', '{"stages":["Plan","Code",{"name":"Test","say":"/test"},"PR"]}', undefined)]);
      const said = wrong.requests.open(at(1), { ...WISH, words: '/test it', stage }, () => false);
      await vi.advanceTimersByTimeAsync(30_000);
      return [at2(wrong.desk()), (await said).text.includes(UNKNOWN)];
    };
    expect([await guesses(null), await guesses('Ship')]).toStrictEqual([['test', false], [undefined, true]]);
    vi.useRealTimers();
  });
});

describe('the stage of the work of an agent', () => {
  it('is told to the person, and the agent hears that they see it', async () => {
    const { moves, desk } = working('plan');
    expect(await moves('code')).toStrictEqual({ text: 'This terminal is at "Code" now. The person sees it on the board.', isError: false });
    expect(await moves('Code', 'PM')).toStrictEqual({ text: 'This terminal is at "Code" now. The person sees it on the board. Do not ask the same with your last words: they would call the person.', isError: false });
    expect(desk().terminals[0]?.stands).toMatchObject({ at: { workflow: 'shop', stage: 'code' }, awaits: [{ who: 'PM', by: 'agent' }] });
  });

  it('that there is no such one is a mistake. That it has to wait, or has no say in it, is none', async () => {
    expect(await working('plan').moves('Ship')).toStrictEqual({ text: 'There is no stage "Ship" here. These are the stages: Plan, Code, Test, PR. Name one of them.', isError: true });
    expect(await working('test').moves('PR')).toStrictEqual({ text: 'Not yet: the person wants to look first. End your turn now. Gripterm tells you when you may go on. After more work here ask again.', isError: false });
    expect(await working(null).moves('PR')).toStrictEqual({ text: 'The person has not put this terminal into a workflow. Go on with your work, and do not call this again before your next stage.', isError: false });
    expect(await working('plan', [LANE('"agentsMove":false,')]).moves('Code')).toMatchObject({ isError: false, text: expect.stringContaining('The person moves the terminals of this workflow.') as unknown });
  });

  it('may be named again while the person has not said yet whether it may go on, and the agent hears that they have not', async () => {
    const { moves, desk } = working('test');
    await moves('PR');
    expect(await moves('Test')).toStrictEqual({ text: 'This terminal is at "Test" now. The person sees it on the board. You have asked to go on to "PR", and the person has not said yet whether you may.', isError: false });
    expect(desk().terminals[0]?.stands?.wish?.stage).toBe('pr');
  });

  it('is asked for as soon as there is a workflow where agents may move. A terminal that is gone has none', () => {
    const { requests } = working('plan');
    expect(requests.stand(at(1))).toMatchObject({ work: { stages: ['Plan', 'Code', 'Test', 'PR'], people: ['PM'] } });
    expect(['work' in working('plan', [LANE('"agentsMove":false,')]).requests.stand(at(1)), 'work' in requests.stand(at(7)), 'work' in working('plan', []).requests.stand(at(1))]).toStrictEqual([false, false, false]);
  });
});

it('whether an agent knows that it can move its card: it has the tool for it, or hears by itself when it has', () => {
  const learned: unknown[] = [];
  const requests = new Requests({
    version: '1', agents: () => [], desk: () => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 2, terminals: [] }), journal: () => undefined, learn: ({ number }, news) => { learned.push([number, news]); }, isInView: () => false, looksAt: async () => await Promise.resolve(true),
    withWhat: { find: async () => await Promise.resolve({ refused: '' }) }, command: async () => await Promise.resolve({ refused: null, opened: null }),
  });
  requests.knows(at(1), ['send_message'], false);
  requests.knows(at(1), ['send_message'], true);
  requests.knows(at(2), ['send_message', 'move_to_stage'], false);
  expect(learned).toStrictEqual([[1, { kind: 'knows-stages', isSo: false }], [1, { kind: 'knows-stages', isSo: true }], [2, { kind: 'knows-stages', isSo: true }]]);
});
