import type { Deed } from '../command/command';
import { type Desk, change } from '../desk/desk';
import { type Outcome, done, refused } from '../desk/outcome';
import type { Terminal } from '../terminal/terminal';
import type { Standing } from './board';
import { asTheirs, isSameSpot, isSameStanding, withLastWord, withStanding, withoutWish } from './cards';
import { LATER, type Work, noSuch, stageIn, whyNoStage, workOf } from './stages';
import { namedByAgent, namedIn } from './turn';
import { type Stage, asksOnTheWay } from './workflow';

/** What an agent hears that would pass by a stage where the person is asked first. */
export const NOT_YET = 'Not yet: the person wants to look first. End your turn now. Gripterm tells you when you may go on. After more work here ask again.';

/** It has heard by now that it may be where it is, or has gone on. */
function withoutLeave(stands: Standing): Standing {
  const { mayGo, ...rest } = stands;
  return mayGo === undefined ? stands : rest;
}

/** Which stage an agent has named, whom it waits for there, and when that was. */
interface Named {
  readonly stage: Stage;
  readonly who: string | null;
  readonly now: number;
}

/** The card stays, and the person is asked. What it was allowed before is not what it asks for now. */
function asksToGo(desk: Desk, { address: { number } }: Terminal, { stands }: Work, { stage, who, now }: Named): Outcome {
  const wish = { stage: stage.id, since: now, ...(who === null ? {} : { waitsFor: who }) };
  return { ...done(withStanding(desk, number, { ...withoutWish(stands), wish })), but: NOT_YET };
}

/** What was offered to say there, and for whom it stands there, is as it was when it has only named the same stage again. */
function namedAgain({ offers, isLent }: Standing, after: Standing): Standing {
  return { ...after, ...(offers === undefined || after.awaits !== undefined ? {} : { offers }), ...(isLent === undefined ? {} : { isLent }) };
}

/** When its card moves with that it has the last word about it, and none of those it has opened leads it somewhere else. To name the stage where it stands already is no move. */
function goesThere(desk: Desk, { address, address: { number } }: Terminal, { lane, stands }: Work, { stage, who, now }: Named): Outcome {
  const [before, at] = [withoutLeave(stands), { workflow: lane.id, stage: stage.id }];
  const after = namedByAgent(asTheirs(before, at), who, now);
  if (!isSameSpot(stands, after)) return done(change(withStanding(withLastWord(desk, number), number, after), address, { movedFrom: before, hasFollowed: false }));
  return done(before === stands && isSameStanding(stands, after) ? desk : withStanding(desk, number, namedAgain(stands, after)));
}

/** The agent in this terminal says at which stage it is from now on, and whom it waits for there. Past one that asks first it only asks. */
export function comeTo(desk: Desk, terminal: Terminal, { stage: named, waitsFor }: Omit<Extract<Deed, { kind: 'at-stage' }>, 'kind'>, now: number): Outcome {
  const [why, work] = [whyNoStage(desk, terminal), workOf(desk, terminal)];
  if (why !== null || work === null) return refused(why ?? LATER);
  const { workflow, stands } = work;
  const name = named.trim();
  const stage = stageIn(workflow, name);
  if (stage === undefined) return refused(noSuch(name, workflow));
  const how = { stage, who: waitsFor === undefined ? null : namedIn(waitsFor, workflow.people), now };
  return asksOnTheWay(workflow, stands.at.stage, stage.id) ? asksToGo(desk, terminal, work, how) : goesThere(desk, terminal, work, how);
}
