import { type Said, reasonShown } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENTER, ESC } from '../testing/watched-agent';
import { ONE, PERSON, wholeDesk } from '../testing/whole-desk';

const seconds = async (count: number): Promise<void> => { await vi.advanceTimersByTimeAsync(count * 1000); };
const answer = (text: string): Said => ({ kind: 'answer', paragraphs: [text], isWhole: true });
/** The same words of the service, and what stands above them. */
const refused = (below: string): Said => ({ kind: 'refused', words: 'API Error: 529 Overloaded', below });
const [NOTHING, SCROLLED]: readonly [Said, Said] = [{ kind: 'nothing' }, { kind: 'scrolled' }];
const ERROR = 'unseen: API Error: 529 Overloaded';

type World = Awaited<ReturnType<typeof wholeDesk>>;
interface Turn {
  /** The person has said something. */
  readonly isAsked?: boolean;
  readonly ends?: 'background' | 'idle';
  /** What stands there while it works. */
  readonly meanwhile?: Said;
}
/** One turn of the first agent, and what stands there at its end. */
async function turn({ agent }: World, said: Said | null, { isAsked = true, ends = 'idle', meanwhile = NOTHING }: Turn = {}): Promise<void> {
  if (isAsked) agent(1).typed(ENTER);
  agent(1).is('working');
  await seconds(3);
  agent(1).shows(meanwhile);
  await seconds(1);
  agent(1).is(ends);
  // A screen may be drawn more than once.
  for (const time of [1, 1, 18]) { agent(1).shows(said); await seconds(time); }
}
const comes = ({ keeper }: World): void => { keeper.view('page', ONE); };
const goes = ({ keeper }: World): void => { keeper.view('page', null); };

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); });
afterEach(() => { vi.useRealTimers(); });

it('the same words as the last time are an answer when somebody has said something since, also by the way of its own program. When it has begun by itself they are only the old ones', async () => {
  const lines = [];
  for (const isCalled of [true, false]) {
    const world = await wholeDesk();
    await turn(world, answer('It is done.'));
    comes(world);
    goes(world);
    const seen = world.list(1);
    if (isCalled) world.keeper.called(ONE);
    await turn(world, answer('It is done.'), { isAsked: false });
    lines.push([seen, world.list(1)]);
  }
  expect(lines).toStrictEqual([['idle', 'unseen: It is done.'], ['idle', 'unseen']]);
});

describe('an end that came while the screen was scrolled up', () => {
  it.each<[string, Said, number]>([
    ['an error, after ten seconds', refused('go on'), 10], ['nothing, after ten seconds', NOTHING, 10], ['an error, after two seconds', refused('go on'), 2], ['nothing, after two seconds', NOTHING, 2],
  ])('is seen when the person has scrolled down to it, and not when they have gone before: %s. The next morning too', async (_what, said, after) => {
    const lines = [];
    for (const isRead of [true, false]) {
      const world = await wholeDesk();
      comes(world);
      world.agent(1).typed(ENTER);
      world.agent(1).is('working');
      await seconds(3);
      world.agent(1).shows(SCROLLED);
      await seconds(3);
      world.agent(1).is('idle');
      await seconds(after);
      if (isRead) world.agent(1).shows(said);
      await seconds(20);
      const there = world.list(1);
      goes(world);
      world.keeper.close();
      lines.push([there, world.list(1), world.saved.at(-1)?.terminals[0]?.reason?.kind ?? null]);
    }
    expect(lines).toStrictEqual([['idle', 'idle', null], ['idle', 'unseen', 'unseen']]);
  });

  it('calls the person once: when they were there and go, or when they were not. Whoever comes for it knows of it', async () => {
    const [there, away] = [await wholeDesk(), await wholeDesk()];
    comes(there);
    for (const world of [there, away]) await turn(world, SCROLLED);
    const before = [there.list(1), away.list(1)];
    goes(there);
    const after = [there.list(1)];
    for (const world of [there, away]) { comes(world); goes(world); after.push(world.list(1)); }
    expect([before, after]).toStrictEqual([['idle', 'unseen'], ['unseen', 'idle', 'idle']]);
  });

  it('is no news when the person has stopped it, when something else only lies over it, and after the program was started again', async () => {
    const [stopped, covered, again] = [await wholeDesk(), await wholeDesk(), await wholeDesk()];
    for (const world of [stopped, covered, again]) comes(world);
    stopped.agent(1).typed(ENTER);
    stopped.agent(1).is('working');
    stopped.agent(1).shows(SCROLLED);
    await seconds(3);
    stopped.agent(1).typed(ESC);
    stopped.agent(1).is('idle');
    await seconds(8);
    await turn(covered, null);
    await turn(again, SCROLLED);
    again.agent(1).news({ kind: 'ended', code: 0, why: null });
    await seconds(1);
    await again.keeper.command(PERSON, { kind: 'restart', terminal: ONE, fresh: false });
    await seconds(1);
    again.agent(1).is('idle');
    again.agent(1).shows(answer('It is done.'));
    await seconds(20);
    for (const world of [stopped, covered, again]) goes(world);
    expect([stopped, covered, again].map((world) => world.list(1))).toStrictEqual(['idle', 'idle', 'idle']);
  });
});

describe('an error of the service', () => {
  it('that comes again is told again with its words, whoever has begun the turn and whatever came between', async () => {
    const [byItself, later] = [await wholeDesk(), await wholeDesk()];
    await turn(byItself, refused('go on'));
    const lines = [byItself.list(1)];
    await turn(byItself, refused('Build it has ended'), { isAsked: false });
    lines.push(byItself.list(1));
    await turn(later, refused('go on'));
    await turn(later, answer('It is done. The server runs.'), { ends: 'background' });
    comes(later);
    goes(later);
    lines.push(later.list(1));
    await turn(later, refused('It is done. The server runs.'), { isAsked: false, ends: 'background' });
    lines.push(later.list(1));
    expect(lines).toStrictEqual([ERROR, ERROR, 'background', ERROR]);
  });

  it('is told each time when the person says the same again and again, and nothing on the screen tells one from the next', async () => {
    const world = await wholeDesk();
    const lines: string[] = [];
    for (let time = 0; time < 4; time += 1) {
      await turn(world, refused('go on'));
      lines.push(world.list(1));
      comes(world);
      goes(world);
    }
    expect(lines).toStrictEqual([ERROR, ERROR, ERROR, ERROR]);
  });

  it('is told also when the person has only closed something with Esc in that turn, or has stopped the one before and asked again at once', async () => {
    const [closed, again] = [await wholeDesk(), await wholeDesk()];
    closed.agent(1).typed(ENTER);
    closed.agent(1).is('working');
    await seconds(3);
    closed.agent(1).typed(ESC);
    await seconds(60);
    again.agent(1).typed(ENTER);
    again.agent(1).is('working');
    await seconds(3);
    again.agent(1).typed(ESC);
    await seconds(0.2);
    again.agent(1).shows(NOTHING, 'go on');
    again.agent(1).typed(ENTER);
    await seconds(2);
    for (const { agent } of [closed, again]) { agent(1).is('idle'); agent(1).shows(refused('go on')); }
    await seconds(20);
    expect([closed.list(1), again.list(1)]).toStrictEqual([ERROR, ERROR]);
  });

  it('is there while a command still runs, also when it is drawn late in a turn nobody has asked for', async () => {
    const world = await wholeDesk();
    await turn(world, NOTHING, { isAsked: false, ends: 'background' });
    const before = world.list(1);
    world.agent(1).shows(refused('Build it has ended'));
    await seconds(20);
    expect([before, world.list(1)]).toStrictEqual(['background', ERROR]);
  });
});

it('the list goes from the work to what came of it, and says in between neither that the agent is free nor anything else', async () => {
  const world = await wholeDesk();
  const before = world.saved.length;
  await turn(world, answer('It is done.'));
  await turn(world, answer('Shall I go on?'), { isAsked: false, ends: 'background' });
  const words = world.saved.slice(before).flatMap(({ terminals }) => terminals.map((one) => reasonShown(one)?.kind ?? one.state.kind));
  expect(words.filter((word, place) => word !== words[place - 1])).toStrictEqual(['idle', 'working', 'unseen', 'working', 'asks']);
});

it('whoever says No to a question of the agent sees at once that nothing waits any more', async () => {
  const world = await wholeDesk();
  world.agent(1).is('working', 'waiting');
  world.agent(1).typed('n');
  world.agent(1).is('idle');
  expect(world.list(1)).toBe('idle');
});

describe('a program that ends before its agent is there', () => {
  const ends = async (...keys: readonly (Said | string)[]): Promise<unknown> => {
    const world = await wholeDesk();
    await world.keeper.command(PERSON, { kind: 'open', name: '', agent: 'first', folder: '/' });
    await seconds(0);
    for (const one of keys) {
      if (typeof one === 'string') world.agent(2).typed(one);
      else world.agent(2).shows(one);
      await seconds(1);
    }
    world.agent(2).news({ kind: 'ended', code: 1, why: null });
    await seconds(0);
    return world.keeper.desk.terminals[1]?.state;
  };
  const TRUST: Said = { kind: 'choice', words: 'Trust this folder?' };

  /** For so long this stands on the screen, and a picture moves above it. */
  const moves = async ({ agent }: World, said: Said, forSeconds: number): Promise<void> => {
    for (let gone = 0; gone < forSeconds; gone += 0.05) { agent(2).shows(said); await seconds(0.05); }
  };
  const opened = async (): Promise<World> => {
    const world = await wholeDesk();
    await world.keeper.command(PERSON, { kind: 'open', name: '', agent: 'first', folder: '/' });
    await seconds(0);
    return world;
  };

  it('waits for the person as soon as its question stands there, whatever moves above it, and only starts when that is gone. What looks like one only while an old conversation is drawn calls nobody, and the agent may speak for itself', async () => {
    const [world, silent] = [await opened(), await opened()];
    const lines = [world.list(2)];
    for (const said of [TRUST, NOTHING]) { await moves(world, said, 1); lines.push(world.list(2)); }
    world.agent(2).is('idle');
    expect([...lines, world.list(2)]).toStrictEqual(['starting', 'waiting: Trust this folder?', 'starting', 'idle']);
    // Somebody else may have found that out by the silence of the program.
    await moves(silent, TRUST, 1);
    silent.agent(2).is('waiting');
    await moves(silent, NOTHING, 1);
    expect(silent.list(2)).toBe('starting');
    const [drawn, speaks] = [await opened(), await opened()];
    await moves(drawn, TRUST, 0.4);
    await moves(drawn, NOTHING, 2);
    await moves(speaks, TRUST, 0.4);
    speaks.agent(2).news({ kind: 'state', state: { kind: 'waiting', about: 'dialog open' } });
    await moves(speaks, TRUST, 2);
    expect([drawn, speaks].map(({ saved }) => saved.flatMap(({ terminals }) => terminals.flatMap(({ state }) => (state.kind === 'waiting' ? [state.about] : []))).at(-1))).toStrictEqual([undefined, 'dialog open']);
  });

  it('was refused however quickly the No has come, and when Enter has followed it', async () => {
    const quickly = async (...keys: readonly string[]): Promise<unknown> => {
      const world = await opened();
      await moves(world, TRUST, 0.1);
      for (const key of keys) { world.agent(2).typed(key); await seconds(0.03); await moves(world, NOTHING, 0.1); }
      world.agent(2).news({ kind: 'ended', code: 1, why: null });
      await seconds(0);
      return world.keeper.desk.terminals[1]?.state;
    };
    const [no, end] = [{ kind: 'stopped', code: 1, why: null, isRefused: true }, { kind: 'stopped', code: 1, why: null }];
    expect([await quickly(ESC), await quickly('2', ENTER), await quickly('2', 'x')]).toStrictEqual([no, no, end]);
  });

  it('was refused by the person when they have answered what it has asked, and not when they have only typed', async () => {
    const [REFUSED, ENDED] = [{ kind: 'stopped', code: 1, why: null, isRefused: true }, { kind: 'stopped', code: 1, why: null }];
    expect([await ends(TRUST, ENTER), await ends(TRUST, ENTER, NOTHING, 'fix the login'), await ends('fix the login', ENTER), await ends(TRUST)]).toStrictEqual([REFUSED, ENDED, ENDED, ENDED]);
  });
});

it('what nobody has seen stays with its words when the agent begins by itself and has nothing to say', async () => {
  const world = await wholeDesk();
  await turn(world, answer('It is done.'));
  await turn(world, NOTHING, { isAsked: false });
  expect(world.list(1)).toBe('unseen: It is done.');
});

it('the first words of an agent are none of the person, so what comes of them does not keep "working" away. Only when somebody still waits for the answer does the person hear of it', async () => {
  const opened = async (answers?: readonly string[]): Promise<string> => {
    const world = await wholeDesk();
    await world.keeper.command({ kind: 'agent', terminal: ONE }, { kind: 'open', name: 'worker', agent: 'first', folder: '/', words: 'run the tests', ...(answers === undefined ? {} : { answers }) });
    await seconds(0);
    world.agent(2).is('working');
    await seconds(5);
    world.agent(2).is('background');
    world.agent(2).shows(answer('The server runs.'));
    await seconds(20);
    return world.list(2);
  };
  expect([await opened(), await opened(['passed', 'failed'])]).toStrictEqual(['background', 'unseen: The server runs.']);
});
