import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import { type Desk, find } from '../desk/desk';
import { type News, learn } from '../desk/learn';
import { type Outcome, obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Lane, type Standing, laneOf } from './board';
import { boardOf, withBoard } from './cards';
import { isAtWork, waitsForIts } from './parts';
import { partNamed } from './stages';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const shop = (more = ''): Lane => laneOf('shop', `{${more}"people":["PM"],"stages":["Plan",{"name":"Code","say":"/code"},{"name":"Review","say":"/review --all"},{"name":"Fixes","say":"/code"},{"name":"Test","askMe":true},"PR"]}`, undefined);
const spot = (stage: string): { workflow: string; stage: string } => ({ workflow: 'shop', stage });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, isDone: true, ...over });
/** Opened by the agent of the first one, which waits for its answer. It works. */
const opened = (number: number, stands: Standing | undefined, over: Partial<Terminal> = {}): Terminal => terminal(number, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, state: { kind: 'working' }, answers: ['passed'], expects: ['passed'], ...(stands === undefined ? {} : { stands }), ...over });
const main = (stage: string, over: Partial<Terminal> = {}): Terminal => terminal(1, { group: 1, stands: { at: spot(stage) }, ...over });
const deskOf = (terminals: readonly Terminal[], lanes: readonly Lane[] = [shop()]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes });
const command = (desk: Desk, by: Author, deed: Deed, now = 300): Outcome => obey(desk, { by, deed }, { now, agents: ['first'], guarded: { first: new Set() } });
function does(desk: Desk, by: Author, deed: Deed, now?: number): Desk {
  const outcome = command(desk, by, deed, now);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const hears = (desk: Desk, number: number, ...news: readonly News[]): Desk => news.reduce((before, one) => learn(before, at(number), one, 400), desk);
/** Something is heard that changes nothing by itself. */
const looks = (desk: Desk): Desk => hears(desk, 1, { kind: 'line', isBegun: true }, { kind: 'line', isBegun: false });
const puts = (number: number, stage: string): Deed => ({ kind: 'place', terminal: at(number), at: spot(stage) });
/** "review>" for one whose card may go after it, "review" for one that has the last word no more. */
const where = (desk: Desk, number = 1): string => { const { at: there = null, leads } = find(desk, at(number))?.stands ?? {}; return `${there?.stage ?? '-'}${leads === true ? '>' : ''}`; };
const review = (over: Partial<Terminal> = {}, number = 2): Terminal => opened(number, { at: spot('review'), leads: true }, over);

describe('at which stage one works that stands below another', () => {
  const OPEN = { kind: 'open', name: 'x', agent: 'first', folder: '/work' } as const;
  const opens = (words: string, over: Partial<Extract<Deed, { kind: 'open' }>> = {}, desk = deskOf([main('code', { state: { kind: 'working' } })])): string => where(does(desk, AGENT, { ...OPEN, words, ...over }), 10);

  it('its agent names, or the words tell that it begins with, when they begin with the command of one stage only', () => {
    expect([opens('look at it', { at: spot('review') }), opens('/review SHOP-1'), opens('  /review'), opens('/code SHOP-1'), opens('/reviews'), opens('please /review'), opens('/review', { at: spot('fixes') }), opens('/review', { at: { workflow: 'blog', stage: 'draft' } }), opens('/review', { at: null })]).toStrictEqual(['review>', 'review>', 'review>', '-', '-', '-', 'fixes>', 'review>', '-']);
  });

  it('nobody asks for where the person moves the cards, or where the work is in no workflow', () => {
    const [theirs, none] = [deskOf([main('code')], [shop('"agentsMove":false,')]), deskOf([terminal(1)])];
    expect([theirs, none].map((desk) => opens('/review', { at: spot('review') }, desk))).toStrictEqual(['-', '-']);
    expect([partNamed(theirs, main('code'), 'Review'), partNamed(deskOf([main('code')]), main('code'), ' review '), partNamed(deskOf([main('code')]), main('code'), 'Ship')]).toStrictEqual([{ why: null }, { at: spot('review') }, { why: 'There is no stage "Ship" here. These are the stages: Plan, Code, Review, Fixes, Test, PR. Name one of them.' }]);
  });

  it('is another one with new work, as soon as the message goes out', () => {
    const writes = (desk: Desk, stage: string): Desk => does(desk, AGENT, { kind: 'write', terminal: at(1), to: 2, text: 'And now this', at: spot(stage) });
    const desk = deskOf([main('code', { state: { kind: 'working' } }), review({ state: { kind: 'idle' } })]);
    expect([where(writes(desk, 'fixes'), 2), where(does(desk, AGENT, { kind: 'write', terminal: at(1), to: 2, text: 'And now this' }), 2)]).toStrictEqual(['fixes>', 'review>']);
    // After many messages the person is asked first, and until then it works where it did.
    const often = deskOf([main('code', { state: { kind: 'working' }, writes: { 2: 10 } }), review({ state: { kind: 'idle' } })]);
    const held = writes(often, 'fixes');
    const lets = (allowed: boolean): Desk => does(held, HERE, { kind: 'let-write', terminal: at(1), to: 2, allowed });
    expect([where(held, 2), where(lets(true), 2), where(lets(false), 2), where(hears(held, 1, { kind: 'answered' }), 2)]).toStrictEqual(['review>', 'fixes>', 'review>', 'fixes>']);
  });

  it('the person may have said, and their word stands until somebody else names one. Said of the stage where it is already it is a word of theirs too', () => {
    const said = (desk: Desk): Standing | undefined => find(desk, at(2))?.stands;
    const [HERS, ITS] = [{ at: spot('review'), leads: true, isSaid: true }, { at: spot('review'), leads: true }];
    const desk = does(deskOf([main('code', { state: { kind: 'working' } }), review({ state: { kind: 'idle' } })]), HERE, puts(2, 'review'));
    expect([said(desk), boardOf(desk).steps.length, boardOf(does(desk, HERE, puts(2, 'review'))).steps.length, said(does(desk, HERE, { kind: 'undo' }))]).toStrictEqual([HERS, 1, 1, ITS]);
    // In the form for a new one they name it too. The command in the first words of an agent is no word of theirs.
    expect(find(does(desk, HERE, { ...OPEN, under: at(1), at: spot('review') }), at(10))?.stands).toStrictEqual(HERS);
    expect(find(does(desk, AGENT, { ...OPEN, words: '/review' }), at(10))?.stands).toStrictEqual(ITS);
    expect(said(does(desk, AGENT, { kind: 'write', terminal: at(1), to: 2, text: 'Once more', at: spot('review') }))).toStrictEqual(ITS);
    // It is there again when the one above was closed and is back, and as long as that is gone nobody forgets it.
    const alone = does(desk, HERE, { kind: 'close', terminal: at(1) });
    expect(said(alone)).toMatchObject({ at: spot('code'), own: spot('review'), leads: true, isSaid: true });
    expect(said(does(does(desk, HERE, { kind: 'let-go', terminal: at(1) }), HERE, { kind: 'bring-back', terminal: at(1) }))).toStrictEqual(HERS);
  });

  it('the person says above its terminal. They can take that back, and it is no part they take in its work', () => {
    const desk = deskOf([main('code'), review({ closes: 'done', hadPerson: false })]);
    const moved = does(desk, HERE, puts(2, 'test'));
    expect([where(moved, 2), find(moved, at(2))?.closes, find(moved, at(2))?.hadPerson, where(does(moved, HERE, { kind: 'undo' }), 2), does(moved, HERE, puts(2, 'test')) === moved]).toStrictEqual(['test>', 'done', false, 'review>', true]);
    expect([where(does(desk, HERE, { ...puts(2, 'x'), at: null } as Deed), 2), command(desk, HERE, puts(2, 'x'))]).toStrictEqual(['-', { kind: 'refused', why: 'This stage is not there any more.' }]);
    // And when they open one below another themselves.
    expect(where(does(desk, HERE, { ...OPEN, under: at(1), at: spot('pr') }), 10)).toBe('pr>');
  });
});

describe('a card goes after the work', () => {
  it('to the earliest stage where one of those works that its agent has opened, as soon as that rests', () => {
    const all = [main('code'), review({}, 3), opened(2, { at: spot('fixes'), leads: true }), opened(4, undefined)];
    const followed = looks(deskOf(all));
    expect([where(followed), find(followed, at(1))?.movedFrom, find(followed, at(1))?.hasFollowed]).toStrictEqual(['review', { at: spot('code') }, true]);
    // The first one has come to an end, and the next one is the earliest. With nobody left it stays where it is.
    const next = hears(followed, 3, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 400 });
    const last = hears(next, 2, { kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 400 });
    expect([where(next), where(last), find(last, at(1))?.movedFrom]).toStrictEqual(['fixes', 'fixes', { at: spot('review'), trail: { since: 400 } }]);
  });

  it('with all that is known of it: whom it waits for, and nothing is offered there', () => {
    const awaits = [{ who: 'PM', since: 5 }];
    const followed = looks(deskOf([main('code', { stands: { at: spot('code'), awaits, passedAt: 5, offers: true } }), review()]));
    expect(find(followed, at(1))?.stands).toStrictEqual({ at: spot('review'), awaits, passedAt: 5, trail: { since: 400 } });
  });

  it.each<[string, Partial<Terminal>, Partial<Terminal>, Lane?]>([
    ['its own agent works', { state: { kind: 'working' } }, {}],
    ['it asks the person', { reason: { kind: 'asks', since: 1 } }, {}],
    ['it asks to go on', { stands: { at: spot('code'), wish: { stage: 'pr', since: 1 } } }, {}],
    ['the person has let it go on, and it has not heard so', { stands: { at: spot('code'), mayGo: true } }, {}],
    ['it is about to hear what came of another one', { owed: [{ from: 3, answer: 'passed' }] }, {}],
    ['it would write on and may not', { held: [{ to: 2, text: 'x', since: 1 }] }, {}],
    ['the other one has come to an end', {}, { state: { kind: 'idle' } }],
    ['the other one has answered, whatever it has left running', {}, { state: { kind: 'background' }, expects: null }],
    ['the person has opened the other one', {}, { origin: { by: 'person' } }],
    ['they have gone on to other conversations', {}, { isApart: true }],
    ['the other one works at the same stage', {}, { stands: { at: spot('code'), leads: true } }],
    ['the other one works at a stage that is gone', {}, { stands: { at: spot('x'), leads: true } }],
    ['the other one works in another workflow', {}, { stands: { at: { workflow: 'blog', stage: 'review' }, leads: true } }],
    ['a stage lies between where the person is asked first', {}, { stands: { at: spot('pr'), leads: true } }],
    ['the person moves the cards there', {}, {}, shop('"agentsMove":false,')],
    ['the program of the other one is only started again, and it was done before', {}, { state: { kind: 'starting' } }],
  ])('and stays when %s', (_why, first, second, lane = shop()) => {
    expect(where(looks(deskOf([main('code', first), review(second)], [lane])))).toBe('code');
  });

  it('back it goes past a stage that asks first, and a command that its own agent has left running does not hold it', () => {
    expect([where(looks(deskOf([main('pr'), review()]))), where(looks(deskOf([main('code', { state: { kind: 'background' } }), review({ state: { kind: 'background' } })])))]).toStrictEqual(['review', 'review']);
  });

  it('only after those that have said something since somebody has put it there: the last word counts', () => {
    const followed = looks(deskOf([main('code'), review()]));
    const back = does(followed, HERE, { kind: 'put-back', terminal: at(1) });
    expect([where(back), where(back, 2), where(looks(back))]).toStrictEqual(['code', 'review', 'code']);
    // It is the same when the person carries it, or when its agent goes on with it. To name the stage where it stands already is no move.
    const [carried, undone] = [does(followed, HERE, puts(1, 'fixes')), does(does(deskOf([main('plan'), review({ state: { kind: 'idle' } })]), HERE, puts(1, 'code')), HERE, { kind: 'undo' })];
    const says = (stage: string): Desk => does(followed, AGENT, { kind: 'at-stage', terminal: at(1), stage });
    expect([carried, says('Fixes'), says('Review')].map((desk) => [where(looks(desk)), where(desk, 2)])).toStrictEqual([['fixes', 'review'], ['fixes', 'review'], ['review', 'review>']]);
    // A step that is taken back has never been.
    expect([where(undone), where(undone, 2)]).toStrictEqual(['plan', 'review>']);
    // With new work that one leads again. Whom the person waits for is no word about that.
    const again = does(carried, AGENT, { kind: 'write', terminal: at(1), to: 2, text: 'Once more', at: spot('review') });
    const waits = does(deskOf([main('code', { state: { kind: 'working' } }), review()]), HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false });
    expect([where(again), where(waits, 2), where(hears(waits, 1, { kind: 'state', state: { kind: 'idle' } }))]).toStrictEqual(['review', 'review>', 'review']);
  });

  it('goes after the same ones again when the person has carried it by mistake, and takes that back', () => {
    const works = deskOf([main('code', { state: { kind: 'working' } }), review(), opened(3, { at: spot('test'), leads: false })]);
    const undone = does(does(works, HERE, puts(1, 'plan')), HERE, { kind: 'undo' });
    expect([where(undone), where(undone, 2), where(undone, 3), where(hears(undone, 1, { kind: 'state', state: { kind: 'idle' } }))]).toStrictEqual(['code', 'review>', 'test', 'review']);
  });

  it('comes back together with the line it has gone after at once, unless its own agent has moved it since', () => {
    const desk = deskOf([main('code'), opened(2, undefined)]);
    const said = does(desk, HERE, puts(2, 'review'));
    const back = does(said, HERE, { kind: 'undo' });
    expect([where(said), where(said, 2), where(back), where(back, 2), find(back, at(1))?.movedFrom]).toStrictEqual(['review', 'review>', 'code', '-', null]);
    const since = does(does(said, AGENT, { kind: 'at-stage', terminal: at(1), stage: 'Fixes' }), HERE, { kind: 'undo' });
    expect([where(since), where(since, 2)]).toStrictEqual(['fixes', '-']);
  });

  it('goes after one again when the person says once more where that works, and back when they take that back', () => {
    const carried = does(looks(deskOf([main('code'), review()])), HERE, puts(1, 'fixes'));
    const again = does(carried, HERE, puts(2, 'review'));
    const back = does(again, HERE, { kind: 'undo' });
    expect([where(carried, 2), where(again, 2), where(again), where(back, 2), where(back)]).toStrictEqual(['review', 'review>', 'review', 'review', 'fixes']);
  });

  it('stays where the person has put it while its terminal was closed for a moment, or while one of the others was', () => {
    const lets = (number: number): Deed => ({ kind: 'let-go', terminal: at(number) });
    const brings = (number: number): Deed => ({ kind: 'bring-back', terminal: at(number) });
    const all = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce((now, deed) => does(now, HERE, deed), desk);
    const first = all(deskOf([main('code'), review()]), lets(1), puts(1, 'plan'), brings(1));
    const second = all(deskOf([main('code'), review({ state: { kind: 'idle' } })]), lets(2), puts(1, 'plan'), brings(2));
    expect([where(looks(first)), where(first, 2), where(second), where(second, 2)]).toStrictEqual(['plan', 'review', 'plan', 'review']);
  });

  it('is one piece of work with one card: a story of a review, the fixes and a test', () => {
    const OPENS = { kind: 'open', agent: 'first', folder: '/work', answers: ['passed', 'failed'] } as const;
    const ends: readonly News[] = [{ kind: 'state', state: { kind: 'idle' } }, { kind: 'turn-over', how: 'words', at: 400 }];
    const works: News = { kind: 'state', state: { kind: 'working' } };
    let desk = deskOf([terminal(1, { stands: { at: spot('code') }, state: { kind: 'working' } })]);
    const seen: string[] = [];
    const see = (): void => { seen.push(where(desk)); };
    desk = does(desk, AGENT, { ...OPENS, name: 'review', words: '/review' });
    desk = hears(hears(desk, 10, { kind: 'words-taken' }, works), 1, ...ends);
    see();
    // It answers, and the first one is told so: until that has begun it stays.
    desk = hears(does(desk, { kind: 'agent', terminal: at(10) }, { kind: 'answer', terminal: at(10), answer: 'failed' }), 10, ...ends);
    see();
    desk = hears(desk, 1, { kind: 'told', what: { news: find(desk, at(1))?.owed?.[0] ?? null, mail: [] }, isSent: true }, works);
    desk = does(does(desk, AGENT, { ...OPENS, name: 'fixes', words: 'mend it', at: spot('fixes') }), AGENT, { ...OPENS, name: 'test', words: 'try it', at: spot('test') });
    see();
    desk = hears(hears(hears(desk, 11, { kind: 'words-taken' }, works), 12, { kind: 'words-taken' }, works), 1, ...ends);
    see();
    desk = hears(desk, 11, { kind: 'ended', code: 0, why: null });
    see();
    expect(seen).toStrictEqual(['review', 'review', 'review', 'fixes', 'test']);
  });
});

describe('whoever is at work', () => {
  it.each<[string, Partial<Terminal>, boolean]>([
    ['one that works', {}, true], ['one that asks for a yes', { state: { kind: 'waiting', about: null }, isDone: false }, true], ['one that starts with its first words', { state: { kind: 'starting' }, firstWords: 'x' }, true], ['one nobody can read', { state: { kind: 'unclear' }, isDone: false }, true],
    ['one that was done and only starts again', { state: { kind: 'starting' } }, false], ['one whose program asks something then', { state: { kind: 'waiting', about: null } }, false], ['one that nobody can read then', { state: { kind: 'unclear' } }, false],
    ['one that has asked something', { state: { kind: 'idle' }, reason: { kind: 'asks', since: 1 } }, true], ['one that waits for a reply', { state: { kind: 'idle' }, wrote: 'asked' }, true], ['one with first words', { state: { kind: 'idle' }, firstWords: 'x' }, true],
    ['one that is to read something', { state: { kind: 'idle' }, mail: [{ from: 1, text: 'x' }] }, true], ['a command that runs before its answer', { state: { kind: 'background' } }, true],
    ['one that rests', { state: { kind: 'idle' } }, false], ['a command that runs after its answer', { state: { kind: 'background' }, expects: null }, false], ['one that has ended', { state: { kind: 'stopped', code: 0, why: null }, reason: { kind: 'asks', since: 1 } }, false], ['one that the person has stopped', { state: { kind: 'idle' }, isDone: false }, false],
  ])('is %s: %#', (_what, over, isIt) => {
    const one = review(over);
    // The opener works, so a reply may still come.
    expect(isAtWork([main('code', { state: { kind: 'working' } }), one], one)).toBe(isIt);
  });

  it('is also one whose command runs on when nobody has asked for an answer of it', () => {
    const one = terminal(2, { group: 1, origin: { by: 'agent', number: 1, name: 'task 1' }, state: { kind: 'background' } });
    expect(isAtWork([main('code'), one], one)).toBe(true);
  });

  it('is waited for by the one that has opened it, as long as that is free itself', () => {
    const waits = (first: Partial<Terminal>, second: Partial<Terminal> = {}): boolean => { const one = main('code', first); return waitsForIts(deskOf([one, opened(2, undefined, second)]), one); };
    expect([waits({}), waits({}, { stands: { at: spot('review'), leads: false } }), waits({ state: { kind: 'working' } }), waits({ reason: { kind: 'unseen', since: 1 } }), waits({}, { state: { kind: 'idle' } }), waits({}, { origin: { by: 'person' } })]).toStrictEqual([true, true, false, false, false, false]);
  });
});

it('whoever takes the place of a closed one stands where it works itself, and is a part of that work again when that is back', () => {
  const desk = deskOf([main('code'), review(), opened(3, undefined, { state: { kind: 'idle' } })]);
  const closed = does(desk, HERE, { kind: 'let-go', terminal: at(1) });
  const back = does(closed, HERE, { kind: 'bring-back', terminal: at(1) });
  expect([find(closed, at(2))?.stands, find(back, at(2))?.stands]).toStrictEqual([{ at: spot('review'), leads: true, isLent: true, trail: { since: 300 } }, { at: spot('review'), leads: true }]);
  // Also one whose card stood somewhere else meanwhile.
  const done = deskOf([main('pr'), review({ state: { kind: 'idle' } })]);
  const away = does(done, HERE, { kind: 'let-go', terminal: at(1) });
  expect([where(away, 2), where(does(away, HERE, { kind: 'bring-back', terminal: at(1) }), 2)]).toStrictEqual(['pr>', 'review>']);
  // Its line was in the card when it was done, when nobody knew its stage, and when the card had gone to another workflow.
  const heir = (first: Terminal, second: Terminal): Standing['at'] | undefined => find(does(deskOf([first, second]), HERE, { kind: 'let-go', terminal: at(1) }), at(2))?.stands?.at;
  expect([heir(main('pr'), review({ state: { kind: 'idle' } })), heir(main('pr'), opened(2, undefined)), heir(main('code', { stands: { at: { workflow: 'blog', stage: 'facts' } } }), review()), heir(main('code', { stands: { at: null } }), review())]).toStrictEqual([spot('pr'), spot('pr'), { workflow: 'blog', stage: 'facts' }, null]);
  // The person has not said that it is a work of its own, so nothing is left of it.
  expect(boardOf(does(closed, HERE, { kind: 'close', terminal: at(2) })).closed.map(({ address }) => address.number)).toStrictEqual([1]);
});
