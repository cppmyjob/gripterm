import { describe, expect, it } from 'vitest';
import type { Author, Deed } from '../command/command';
import { type Desk, find } from '../desk/desk';
import { finishedIn } from '../desk/finished';
import { type News, learn } from '../desk/learn';
import { whyCome } from '../desk/messages';
import { type Outcome, obey } from '../desk/obey';
import { hearsWhen, phraseFor, toTell } from '../desk/telling';
import { needsThePerson, reasonShown } from '../terminal/reason';
import type { Terminal } from '../terminal/terminal';
import { type Lane, type Standing, laneOf } from './board';
import { boardOf, withBoard } from './cards';
import { hasNotHeard, stagesFor, whyNoStage } from './stages';
import { turnOf } from './turn';

const HERE: Author = { kind: 'person', at: 'here' };
const at = (number: number): { machine: string; number: number } => ({ machine: 'home', number });
const AGENT: Author = { kind: 'agent', terminal: at(1) };
const STAGES = ['"Plan"', '"Code"', '{"id":"check","name":"Code review","say":"/review"}', '{"name":"Test","askMe":true}', '{"name":"PR","say":"/pr"}', '"Demo"'];
const shop = (stages = STAGES, more = ''): Lane => laneOf('shop', `{"people":["PM","QA"],${more}"stages":[${stages.join(',')}]}`, undefined);
const spot = (stage: string): { workflow: string; stage: string } => ({ workflow: 'shop', stage });
const terminal = (number: number, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'first', folder: '/work', state: { kind: 'idle' }, since: 100, conversation: { id: `c${number}` }, stands: { at: spot('code') }, ...over });
const deskOf = (one: Terminal, lanes: readonly Lane[] = [shop()], ...others: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals: [one, ...others] }, { lanes });
const command = (desk: Desk, by: Author, deed: Deed, now = 300): Outcome => obey(desk, { by, deed }, { now, agents: ['first'] });
function does(desk: Desk, by: Author, deed: Deed, now?: number): Desk {
  const outcome = command(desk, by, deed, now);
  if (outcome.kind === 'refused') throw new Error(outcome.why);
  return outcome.desk;
}
const says = (stage: string, waitsFor?: string): Deed => ({ kind: 'at-stage', terminal: at(1), stage, ...(waitsFor === undefined ? {} : { waitsFor }) });
const comes = (desk: Desk, stage: string, waitsFor?: string, now?: number): Desk => does(desk, AGENT, says(stage, waitsFor), now);
const lets = (desk: Desk, allowed: boolean, now = 400): Desk => does(desk, HERE, { kind: 'let-on', terminal: at(1), stage: standing(desk).wish?.stage ?? 'pr', allowed }, now);
const puts = (desk: Desk, stage: string, over: Partial<Extract<Deed, { kind: 'place' }>> = {}): Desk => does(desk, HERE, { kind: 'place', terminal: at(1), at: spot(stage), ...over }, 400);
const undoes = (desk: Desk): Desk => does(desk, HERE, { kind: 'undo' }, 500);
const hears = (desk: Desk, ...news: readonly News[]): Desk => news.reduce((before, one) => learn(before, at(1), one, 450), desk);
const standing = (desk: Desk): Standing => find(desk, at(1))?.stands ?? { at: null };
/** "test > pr? QA*": where it stands, the stage it asks for, ! when it may go and has not heard so, whom it waits for, and * when its agent has said that. */
function stands({ at: where, wish, mayGo, awaits = [], offers }: Standing): string {
  return [where?.stage ?? '-', ...(offers === true ? ['offered'] : []), ...(wish === undefined ? [] : [`> ${wish.stage}${wish.isKnown === true ? '' : '?'}${wish.waitsFor === undefined ? '' : ` with ${wish.waitsFor}`}`]), ...(mayGo === true ? ['!'] : []), ...awaits.map(({ who, by }) => `${who}${by === undefined ? '' : '*'}`)].join(' ');
}
const where = (desk: Desk): string => stands(standing(desk));
/** What the list says of it. */
function listed(desk: Desk): string {
  const one = find(desk, at(1)) ?? terminal(1);
  const shown = { ...one, reason: whyCome(desk, one), turn: turnOf(desk, one) };
  if (shown.turn !== null) return `waits for ${shown.turn.map(({ who }) => who).join(' and ')}`;
  return `${needsThePerson(shown) ? 'calls: ' : ''}${reasonShown(shown)?.kind ?? one.state.kind}${reasonShown(shown)?.stage === undefined ? '' : ` for ${reasonShown(shown)?.stage}`}`;
}
/** At the stage where the person is asked first, and ready to go on. */
const READY = comes(deskOf(terminal(1, { stands: { at: spot('test') } })), 'PR', 'QA');
const ENDS: News = { kind: 'turn-over', how: 'question', at: 420 };

it('an agent may have asked what it can do before there was a board. That is known where it would move its card, until its program is started again', () => {
  const unheard = (...[desk, ...news]: Parameters<typeof hears>): boolean => { const one = find(hears(desk, ...news), at(1)); return one !== undefined && hasNotHeard(desk, one); };
  const asked = (isSo: boolean): News => ({ kind: 'knows-stages', isSo });
  const [there, theirs, nowhere] = [deskOf(terminal(1)), deskOf(terminal(1), [shop(STAGES, '"agentsMove":false,')]), deskOf(terminal(1, { stands: { at: null } }))];
  expect([unheard(there), unheard(there, asked(false)), unheard(there, asked(false), asked(true)), unheard(theirs, asked(false)), unheard(nowhere, asked(false))]).toStrictEqual([false, true, false, false, false]);
  const ends: News = { kind: 'ended', code: 0, why: null };
  expect([find(hears(there, asked(false), ends), at(1))?.knowsStages, 'knowsStages' in (find(hears(there, ends), at(1)) ?? {})]).toStrictEqual([null, false]);
  const knows = hears(there, asked(true));
  expect(hears(knows, asked(true))).toBe(knows);
});

it('words that its agent has thrown away, because it knows no such command, are kept until the person says something else there, or does not want to say them any more', () => {
  const thrown: News = { kind: 'unknown-command', words: '/review SHOP-1' };
  const left = (...news: readonly News[]): unknown => find(hears(deskOf(terminal(1)), thrown, ...news), at(1))?.unknown?.words ?? null;
  const again: News = { kind: 'unknown-command', words: '/reviews' };
  const works: News = { kind: 'state', state: { kind: 'working' } };
  expect([left(), left(again), left(works), left(works, { kind: 'answered' }), left({ kind: 'ended', code: 0, why: null })]).toStrictEqual(['/review SHOP-1', '/reviews', '/review SHOP-1', null, null]);
  const dropped = (desk: Desk): Desk => does(desk, HERE, { kind: 'drop-offer', terminal: at(1) });
  expect(find(dropped(hears(deskOf(terminal(1)), thrown)), at(1))?.unknown).toBeNull();
  // Where there is nothing of that nothing changes.
  const desk = deskOf(terminal(1));
  expect(dropped(desk)).toBe(desk);
});

describe('an agent that says at which stage it is', () => {
  it('moves its card there. It names the stage as the person has written it, or as the file calls it', () => {
    expect(['Code review', ' code REVIEW ', 'check', 'Plan', 'Test'].map((stage) => where(comes(deskOf(terminal(1)), stage)))).toStrictEqual(['check', 'check', 'check', 'plan', 'test']);
    // The name counts first: somebody may have given it to another stage since.
    expect(where(comes(deskOf(terminal(1), [shop(['"Code"', '{"id":"plan","name":"Draft"}', '{"id":"draft","name":"Plan"}'])]), 'plan'))).toBe('draft');
    // Nobody is set to work by that, and it is no step of the person.
    const outcome = command(deskOf(terminal(1)), AGENT, says('Code review'));
    expect(outcome.kind === 'done' && [outcome.effects, boardOf(outcome.desk).steps]).toStrictEqual([[], []]);
    const there = deskOf(terminal(1));
    expect(comes(there, 'Code')).toBe(there);
  });

  it('hears which stages there are when it names another one', () => {
    expect([command(deskOf(terminal(1)), AGENT, says('Reviews')), command(deskOf(terminal(1)), AGENT, says('x'.repeat(70)))]).toStrictEqual([
      { kind: 'refused', why: 'There is no stage "Reviews" here. These are the stages: Plan, Code, Code review, Test, PR, Demo. Name one of them.' },
      { kind: 'refused', why: `There is no stage "${'x'.repeat(60)}\u2026" here. These are the stages: Plan, Code, Code review, Test, PR, Demo. Name one of them.` },
    ]);
  });

  it('has no say where the person moves the cards, in no workflow, and below another terminal. That is no mistake, and it goes on with its work', () => {
    const LATER = 'Go on with your work, and do not call this again before your next stage.';
    const all = [deskOf(terminal(1, { stands: { at: null } })), deskOf(terminal(1, { stands: { at: { workflow: 'gone', stage: 'x' } } })), deskOf(terminal(1), [laneOf('shop', '{', undefined)]), deskOf(terminal(1), [shop(STAGES, '"agentsMove":false,')]), deskOf(terminal(2, { group: 2 }), [shop()], terminal(1, { group: 2 }))];
    const whys = all.map((desk) => { const outcome = command(desk, AGENT, says('Plan')); return outcome.kind === 'refused' ? outcome.why : 'moved'; });
    expect(whys).toStrictEqual([
      ...Array.from({ length: 3 }, () => `The person has not put this terminal into a workflow. ${LATER}`), `The person moves the terminals of this workflow. ${LATER}`,
      'This terminal stands below another one, and its work is part of the work there. Go on with it, and do not call this again.',
    ]);
    expect(all.map((desk) => { const one = find(desk, at(1)); return one === undefined ? null : whyNoStage(desk, one); })).toStrictEqual(whys);
    expect(whyNoStage(deskOf(terminal(1)), terminal(1))).toBeNull();
  });

  it('is asked only where that leads somewhere: a main terminal, as soon as agents may move in one workflow. It is told the names of its own', () => {
    const [own, none, below] = [deskOf(terminal(1)), deskOf(terminal(1, { stands: { at: null } })), deskOf(terminal(2, { group: 2 }), [shop()], terminal(1, { group: 2 }))];
    const all = [own, none, below, deskOf(terminal(1), [shop(STAGES, '"agentsMove":false,')]), deskOf(terminal(1), [])];
    expect(all.map((desk) => stagesFor(desk, find(desk, at(1)) ?? terminal(1)))).toStrictEqual([{ stages: ['Plan', 'Code', 'Code review', 'Test', 'PR', 'Demo'], people: ['PM', 'QA'] }, { stages: [], people: [] }, null, null, null]);
  });

  it('is in its workflow still when only its stage is gone from the file, and nobody is asked then', () => {
    expect(where(comes(deskOf(terminal(1, { stands: { at: spot('old') } })), 'Demo'))).toBe('demo');
  });
});

describe('whom it waits for', () => {
  it('is one of those who take part, something else, or nobody when it means the person. Too long a name is cut', () => {
    const all = ['qa', 'release  2\nof March', 'the person', 'You', ' ', 'y'.repeat(60), `${'z'.repeat(47)}\u{1F600}`];
    expect(all.map((who) => standing(comes(deskOf(terminal(1)), 'Code review', who)).awaits ?? [])).toStrictEqual([
      [{ who: 'QA', since: 300, by: 'agent' }], [{ who: 'release 2 of March', since: 300, by: 'agent' }], [], [], [], [{ who: 'y'.repeat(48), since: 300, by: 'agent' }], [{ who: 'z'.repeat(47), since: 300, by: 'agent' }],
    ]);
  });

  it('stands behind those the person waits for, and only its own word changes with the next one', () => {
    const theirs = does(deskOf(terminal(1)), HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }, 200);
    const both = comes(theirs, 'Code', 'QA');
    expect([both, comes(both, 'Code', 'release 2'), comes(both, 'Code review'), comes(both, 'Code', 'pm'), comes(both, 'Code', 'QA', 900)].map(where)).toStrictEqual(['code PM QA*', 'code PM release 2*', 'check PM', 'code PM', 'code PM QA*']);
    expect(standing(comes(both, 'Code', 'QA', 900)).awaits?.at(-1)?.since).toBe(300);
    // The person says so too, or takes it away.
    const waits = (who: string, isOver: boolean): Desk => does(both, HERE, { kind: 'wait-for', terminal: at(1), who, isOver }, 400);
    expect([waits('QA', false), waits('QA', true), waits('PM', true), waits('Lead', false)].map(where)).toStrictEqual(['code PM QA', 'code PM', 'code QA*', 'code PM Lead QA*']);
    // To another place among the others is no word about anybody.
    expect([puts(waits('PM', true), 'code', { who: 'QA' }), puts(both, 'check', { who: 'QA' }), puts(both, 'check'), puts(both, 'check', { who: null })].map(where)).toStrictEqual(['code QA*', 'check QA', 'check PM QA*', 'check offered']);
  });

  it('is no word of the person: what the agent has said still waits for them, and only a free one is with somebody else', () => {
    const named = comes(deskOf(terminal(1)), 'Code', 'QA');
    const asks = hears(named, { kind: 'state', state: { kind: 'working' } }, { kind: 'state', state: { kind: 'idle' } }, ENDS);
    expect([listed(named), listed(asks)]).toStrictEqual(['waits for QA', 'calls: asks']);
    // They have passed it on to the PM, who has come back to them: then it is theirs again, whomever the agent waits for.
    const passed = does(asks, HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }, 500);
    expect([listed(passed), listed(does(passed, HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: true }, 600))]).toStrictEqual(['waits for PM and QA', 'calls: asks']);
  });
});

describe('a stage that asks first', () => {
  it('keeps the card, also when the agent would pass it by. Back nobody is asked', () => {
    const from = (stage: string, to: string): string => where(comes(deskOf(terminal(1, { stands: { at: spot(stage) } })), to));
    expect([from('test', 'PR'), from('test', 'Demo'), from('code', 'Demo'), from('code', 'Test'), from('test', 'Code'), from('pr', 'Demo'), from('demo', 'Test')]).toStrictEqual(['test > pr?', 'test > demo?', 'code > demo?', 'test', 'code', 'demo', 'test']);
  });

  it('calls the person as soon as the turn is over, until they have passed that on', () => {
    const works = hears(READY, { kind: 'state', state: { kind: 'working' } });
    const over = hears(works, { kind: 'state', state: { kind: 'idle' } }, ENDS);
    expect([listed(works), listed(over), where(over)]).toStrictEqual(['working', 'calls: ready for PR', 'test > pr? with QA']);
    const passed = does(over, HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false }, 500);
    expect([listed(passed), where(passed)]).toStrictEqual(['waits for PM', 'test > pr? with QA PM']);
    // It has asked anew since.
    expect(listed(comes(passed, 'PR', undefined, 600))).toBe('calls: ready for PR');
  });

  it('lets it go on when the person does, and its agent is told so. Whom it waits for there comes with that, and the words of the stage are not offered', () => {
    const there = lets(READY, true);
    const told = toTell(find(there, at(1)) ?? terminal(1));
    expect([where(there), listed(there), told === null ? null : phraseFor(told)]).toStrictEqual(['pr ! QA*', 'waits for QA', 'Gripterm, not the person: the person lets you go on to the stage you have asked for.']);
    const after = hears(there, { kind: 'told', what: told ?? { news: null, mail: [] }, isSent: true });
    expect([where(after), find(after, at(1))?.isCalled]).toStrictEqual(['pr QA*', true]);
    // Carried there by hand it may go on too, and anywhere else it was not meant.
    expect([puts(READY, 'pr'), puts(READY, 'pr', { who: 'PM' }), puts(READY, 'pr', { who: null }), puts(READY, 'check'), puts(READY, 'test', { before: null })].map(where)).toStrictEqual(['pr ! QA*', 'pr ! PM QA*', 'pr !', 'check offered', 'test > pr? with QA']);
  });

  it('is told at the next rest, also after a question, after a turn that was stopped, and before all other news. Only the words of the person keep it back', () => {
    const there = find(lets(READY, true), at(1)) ?? terminal(1);
    const all: readonly Partial<Terminal>[] = [{}, { reason: { kind: 'asks', since: 1 } }, { isDone: false }, { mail: [{ from: 2, text: 'x' }], owed: [{ from: 3, answer: null }] }, { state: { kind: 'background' } }, { begun: true }, { state: { kind: 'working' } }, { state: { kind: 'waiting', about: null } }, { state: { kind: 'stopped', code: 0, why: null } }];
    expect(all.map((over) => { const one = { ...there, ...over }; return [toTell(one) === null ? '' : 'told', hearsWhen(one)]; })).toStrictEqual([
      ...Array.from({ length: 5 }, () => ['told', 'after-its-turn']), ['', 'after-your-word'], ['', 'after-its-turn'], ['', 'after-its-turn'], ['', 'after-its-turn'],
    ]);
  });

  it('is no matter any more when the agent has heard from its own question that it is there, or asks for another one', () => {
    const there = lets(READY, true);
    expect([comes(there, 'PR', 'QA'), comes(there, 'PR'), comes(there, 'Demo')].map(where)).toStrictEqual(['pr QA*', 'pr', 'demo']);
    const two = shop(['{"name":"Test","askMe":true}', '{"name":"PR","askMe":true}', '"Demo"']);
    expect(where(comes(lets(comes(deskOf(terminal(1, { stands: { at: spot('test') } }), [two]), 'PR'), true), 'Demo'))).toBe('pr > demo?');
  });

  it('keeps it when the person says not yet. Both can be taken back, as long as its agent has not heard of it', () => {
    const [no, yes] = [lets(READY, false), lets(READY, true)];
    expect([where(no), listed(no), where(undoes(no)), where(undoes(yes))]).toStrictEqual(['test', 'idle', 'test > pr? with QA', 'test > pr? with QA']);
    // Said once more it is about nothing.
    expect(command(no, HERE, { kind: 'let-on', terminal: at(1), stage: 'pr', allowed: false }).kind).toBe('refused');
    const heard = hears(yes, { kind: 'told', what: { news: null, mail: [], mayGo: true }, isSent: true });
    expect(command(heard, HERE, { kind: 'undo' })).toMatchObject({ kind: 'done', but: 'The agent of "task 1" knows already that it may go on, so that stays as it is.' });
  });

  it('calls no more when the person has answered in their own words. Whether it may go they have not said with that', () => {
    const answered = hears(READY, { kind: 'answered' });
    expect([listed(answered), where(answered), where(lets(answered, true)), listed(comes(answered, 'PR', undefined, 600))]).toStrictEqual(['idle', 'test > pr with QA', 'pr ! QA*', 'calls: ready for PR']);
  });

  it('has nothing to ask for when the other stage is gone, and asks again when that is back', () => {
    const without = withBoard(READY, { lanes: [shop(STAGES.slice(0, 4))] });
    expect(command(without, HERE, { kind: 'let-on', terminal: at(1), stage: 'demo', allowed: false }).kind).toBe('refused');
    expect([listed(without), command(without, HERE, { kind: 'let-on', terminal: at(1), stage: 'pr', allowed: true }), listed(withBoard(without, { lanes: [shop()] }))]).toStrictEqual(['idle', { kind: 'refused', why: 'This stage is not there any more.' }, 'calls: ready for PR']);
  });

  it('is a matter of this conversation and of this terminal: the card of a closed one asks for nothing, and it is there again when that is back', () => {
    const next: News = { kind: 'conversation', id: 'other', byThePerson: true };
    const stopped = hears(lets(READY, true), { kind: 'ended', code: 0, why: null });
    expect([hears(READY, next), hears(lets(READY, true), next), does(stopped, HERE, { kind: 'restart', terminal: at(1), fresh: true }), does(stopped, HERE, { kind: 'restart', terminal: at(1), fresh: false }), hears(READY, { ...next, byThePerson: undefined } as never)].map(where)).toStrictEqual(['test', 'pr QA*', 'pr QA*', 'pr ! QA*', 'test > pr? with QA']);
    const closed = does(READY, HERE, { kind: 'let-go', terminal: at(1) });
    expect([boardOf(closed).closed.map((one) => stands(one.stands)), where(does(closed, HERE, { kind: 'bring-back', terminal: at(1) }))]).toStrictEqual([['test'], 'test > pr? with QA']);
  });

  it('is for the person to say, and only of a card that is there', () => {
    expect([AGENT, HERE].map((by) => command(READY, by, { kind: 'let-on', terminal: at(1), stage: by === HERE ? 'demo' : 'pr', allowed: true }).kind)).toStrictEqual(['refused', 'refused']);
    expect(command(READY, HERE, says('PR')).kind).toBe('refused');
    expect([{ kind: 'let-on', terminal: at(7), stage: 'pr', allowed: true }, { kind: 'put-back', terminal: at(7) }].map((deed) => command(READY, HERE, deed as Deed))).toStrictEqual(Array.from({ length: 2 }, () => ({ kind: 'refused', why: 'This terminal is not here any more.' })));
  });
});

describe('what has changed meanwhile', () => {
  const changes = (desk: Desk, change: Extract<Deed, { kind: 'change-workflow' }>['change']): Desk => does(desk, HERE, { kind: 'change-workflow', workflow: 'shop', change }, 500);
  const told = (desk: Desk): Desk => hears(desk, { kind: 'told', what: { news: null, mail: [], mayGo: true }, isSent: true });
  const waits = (desk: Desk, who: string): Desk => does(desk, HERE, { kind: 'wait-for', terminal: at(1), who, isOver: false }, 500);
  const AWAY: News = { kind: 'conversation', id: 'other', byThePerson: true };

  it('the person lets it go on only to the stage they have read of: when it asks for another one, or for nothing any more, they are to look again', () => {
    const why = 'Its agent does not ask for that any more. Have a look at its card.';
    const other = comes(READY, 'Demo');
    expect([command(other, HERE, { kind: 'let-on', terminal: at(1), stage: 'pr', allowed: true }), command(comes(READY, 'Code'), HERE, { kind: 'let-on', terminal: at(1), stage: 'pr', allowed: false })]).toStrictEqual([{ kind: 'refused', why }, { kind: 'refused', why }]);
    expect(where(lets(other, true))).toBe('demo !');
  });

  it('a stage that is taken away sends its card on: where its agent has asked to go it may go with that, and elsewhere it goes on asking', () => {
    const to = (stage: string, desk = READY): Desk => changes(desk, { what: 'drop-stage', stage: 'test', to: stage });
    expect([to('pr'), to('code'), undoes(to('pr')), undoes(to('code'))].map(where)).toStrictEqual(['pr ! QA*', 'code > pr? with QA', 'test > pr? with QA', 'test > pr? with QA']);
    // It has heard that it may be there, so it is not taken away from there again.
    expect([where(undoes(told(to('pr')))), where(changes(lets(READY, true), { what: 'drop-stage', stage: 'pr', to: 'demo' }))]).toStrictEqual(['pr QA*', 'demo QA*']);
  });

  it('somebody who takes part may have another name: then that one is waited for', () => {
    const named = changes(READY, { what: 'rename-person', who: 'QA', name: 'Testers' });
    expect([where(named), where(lets(named, true)), where(undoes(named))]).toStrictEqual(['test > pr? with Testers', 'pr ! Testers*', 'test > pr? with QA']);
    expect(standing(changes(READY, { what: 'rename-person', who: 'PM', name: 'Ann' }))).toBe(standing(READY));
  });

  it('a step that is taken back leaves alone what its agent has heard or has asked since', () => {
    const allowed = lets(READY, true);
    // Each of these is a step beside that: whom the person waits for, and how somebody is called.
    expect([where(undoes(told(waits(allowed, 'PM')))), where(undoes(waits(allowed, 'PM')))]).toStrictEqual(['pr QA*', 'pr ! QA*']);
    const renamed = changes(allowed, { what: 'rename-person', who: 'QA', name: 'Testers' });
    expect([where(undoes(told(renamed))), where(undoes(renamed))]).toStrictEqual(['pr QA*', 'pr ! QA*']);
    expect([where(undoes(hears(waits(READY, 'PM'), { kind: 'answered' }))), where(undoes(comes(lets(READY, false), 'Demo', undefined, 600)))]).toStrictEqual(['test > pr with QA', 'test > demo?']);
  });

  it('nothing brings back what was asked in another conversation', () => {
    const gone = hears(comes(READY, 'Code'), AWAY);
    const back = does(gone, HERE, { kind: 'put-back', terminal: at(1) }, 500);
    const renamed = changes(READY, { what: 'rename-person', who: 'QA', name: 'Testers' });
    expect([where(back), where(undoes(hears(lets(READY, false), AWAY))), where(undoes(hears(renamed, AWAY)))]).toStrictEqual(['test', 'test', 'test']);
    // And nobody is put where there is no stage any more.
    const without = withBoard(comes(READY, 'Code'), { lanes: [shop(['"Code"', '"PR"'])] });
    expect(command(without, HERE, { kind: 'put-back', terminal: at(1) })).toStrictEqual({ kind: 'refused', why: 'This stage is not there any more.' });
  });

  it('work that was broken off is said before what was asked for, and nobody takes the terminal for finished', () => {
    const cut = { ...READY, terminals: READY.terminals.map((one) => ({ ...one, reason: { kind: 'cut-off', since: 1 } as const })) };
    expect([listed(cut), listed(does(cut, HERE, { kind: 'dismiss', terminal: at(1) }))]).toStrictEqual(['cut-off', 'calls: ready for PR']);
    const opened = (there: Standing): readonly string[] => { const one = terminal(1, { group: 1, origin: { by: 'agent', number: 9, name: 'x' }, isDone: true, stands: there }); return finishedIn([one], one).map(({ name }) => name); };
    expect([opened({ at: spot('test') }), opened(standing(READY)), opened(standing(lets(READY, true)))]).toStrictEqual([['task 1'], [], []]);
  });

  it.each(['none', 'nobody', 'no one', 'No-one', 'N/A', 'nothing', '-', 'null'])('an agent that waits for "%s" waits for nobody', (who) => {
    expect(where(comes(deskOf(terminal(1)), 'Code review', who))).toBe('check');
  });
});

describe('a card that its agent has moved', () => {
  const back = (desk: Desk): Desk => does(desk, HERE, { kind: 'put-back', terminal: at(1) }, 500);

  it('goes back to where it was with one press, with all there was. That is a step of the person', () => {
    const moved = comes(comes(deskOf(terminal(1)), 'Code review', 'QA'), 'Test');
    expect([where(moved), where(back(moved)), where(back(comes(READY, 'Code'))), where(undoes(back(moved)))]).toStrictEqual(['test', 'check QA*', 'test > pr? with QA', 'test']);
    // It is back already, and nobody has moved that one.
    expect([back(back(moved)) === back(moved), back(deskOf(terminal(1))) === deskOf(terminal(1))]).toStrictEqual([false, false]);
    expect([find(back(moved), at(1))?.movedFrom, where(back(back(moved)))]).toStrictEqual([null, 'check QA*']);
  });

  it('is where the person knows it to be when they have written to it, or have done something with it themselves', () => {
    const moved = comes(deskOf(terminal(1)), 'Code review');
    const from = (desk: Desk): string | undefined => find(desk, at(1))?.movedFrom?.at?.stage;
    expect([from(moved), from(comes(moved, 'Code review', 'QA')), from(hears(moved, { kind: 'answered' })), from(puts(moved, 'plan')), from(does(moved, HERE, { kind: 'wait-for', terminal: at(1), who: 'PM', isOver: false })), from(comes(deskOf(terminal(1)), 'Code', 'QA'))]).toStrictEqual(['code', 'code', undefined, undefined, undefined, undefined]);
  });
});
