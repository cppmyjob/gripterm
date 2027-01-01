import { expect, it } from 'vitest';
import type { Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { obey } from '../desk/obey';
import type { Terminal } from '../terminal/terminal';
import { type Standing, laneOf } from './board';
import { onBoard, withBoard } from './cards';

const at = (number: number): Terminal['address'] => ({ machine: 'home', number });
const spot = (stage: string, workflow = 'shop'): NonNullable<Standing['at']> => ({ workflow, stage });
const LANES = [laneOf('blog', '{"stages":["Draft","Review","Facts"]}', undefined), laneOf('shop', '{"stages":["Plan","Code","Review","Fixes","Test","PR"]}', undefined)];
const one = (number: number, stands: Standing | undefined, over: Partial<Terminal> = {}): Terminal => ({ address: at(number), name: `task ${number}`, agent: 'a', folder: '/x', state: { kind: 'idle' }, since: 1, conversation: { id: `c${number}` }, isDone: true, group: 1, ...(stands === undefined ? {} : { stands }), ...over });
const WORKS = { state: { kind: 'working' } } as const;
const part = (number: number, place: Standing['at'], over: Partial<Terminal> = {}, opener = 1): Terminal => one(number, { at: place, leads: true }, { origin: { by: 'agent', number: opener, name: 'x' }, ...over });
const deskOf = (...terminals: readonly Terminal[]): Desk => withBoard({ machine: { id: 'home', name: 'Home' }, nextNumber: 10, terminals }, { lanes: LANES });
const does = (desk: Desk, ...deeds: readonly Deed[]): Desk => deeds.reduce<Desk>((now, deed) => { const outcome = obey(now, { by: { kind: 'person', at: 'here' }, deed }, { now: 50_000, agents: ['a'] }); if (outcome.kind === 'refused') throw new Error(outcome.why); return outcome.desk; }, desk);
const lets = (number: number): Deed => ({ kind: 'let-go', terminal: at(number) });
const brings = (number: number): Deed => ({ kind: 'bring-back', terminal: at(number) });
const where = (desk: Desk, number: number): string => onBoard(desk, number)?.stands.at?.stage ?? 'nowhere';
/** Where they stand, without the times. */
const plain = (desk: Desk): unknown => desk.terminals.map(({ address, stands = { at: null } }) => { const { trail, ...rest } = stands; return [address.number, trail === undefined ? stands : rest]; });
const drop = (stage: string, to: string | null): Deed => ({ kind: 'change-workflow', workflow: 'shop', change: { what: 'drop-stage', stage, to } });

it.each<[string, readonly Terminal[], readonly Deed[]]>([
  ['its card has gone after one that works for the next one', [one(1, { at: spot('code') }), one(2, undefined, { origin: { by: 'person' } }), part(3, spot('review'), WORKS, 2)], [lets(1), { kind: 'undo' }]],
  ['the next one was closed too, and the first one is back before it', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), lets(2), brings(1), brings(2)]],
  ['the person has marked for whom the next one waits', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), { kind: 'wait-for', terminal: at(2), who: 'PM', isOver: false }, brings(1)]],
  ['the person has carried the card of the next one somewhere', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), { kind: 'place', terminal: at(2), at: spot('plan') }, brings(1)]],
  ['the next one was marked and then closed too, and the first one is back before it', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), { kind: 'wait-for', terminal: at(2), who: 'PM', isOver: false }, lets(2), brings(1), brings(2)]],
  ['the next one was carried somewhere and then closed too', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), { kind: 'place', terminal: at(2), at: spot('fixes') }, lets(2), brings(1), brings(2)]],
  ['the next one was put into no workflow', [one(1, { at: spot('pr') }), part(2, spot('review'))], [lets(1), { kind: 'place', terminal: at(2), at: null }, brings(1)]],
  ['the next one was carried somewhere, and another one works for the first', [one(1, { at: spot('code') }), one(2, undefined, { origin: { by: 'person' } }), part(3, spot('review'))], [lets(1), { kind: 'place', terminal: at(2), at: spot('plan') }, brings(1)]],
  ['the next one works in another workflow', [one(1, { at: spot('pr') }), part(2, spot('draft', 'blog'), WORKS)], [lets(1), brings(1)]],
])('a group whose first one was closed and is back is as it was: %s', (_what, terminals, deeds) => {
  expect(plain(does(deskOf(...terminals), ...deeds))).toStrictEqual(plain(deskOf(...terminals)));
});

it('its own stage was taken away meanwhile, and its line is at the one where those go who stood there', () => {
  const back = does(deskOf(one(1, { at: spot('pr') }), part(2, spot('review'))), lets(1), drop('review', 'fixes'), brings(1));
  // When the stage is there again so is the line.
  expect([where(back, 2), where(does(back, { kind: 'undo' }), 2)]).toStrictEqual(['fixes', 'review']);
});

it.each<[string, Deed, string]>([
  ['a stage of the same name was taken away where its card stood', drop('review', 'fixes'), 'blog/review'],
  ['its own stage was taken away', { kind: 'change-workflow', workflow: 'blog', change: { what: 'drop-stage', stage: 'review', to: 'draft' } }, 'blog/draft'],
  ['the workflow where its card stood was taken off', { kind: 'take-workflow-off', workflow: 'shop' }, 'blog/review'],
  ['its own workflow was taken off', { kind: 'take-workflow-off', workflow: 'blog' }, 'undefined/undefined'],
])('a line in another workflow is there again as if nobody had been closed, when %s', (_what, deed, ought) => {
  const desk = deskOf(one(1, { at: spot('pr') }), part(2, spot('review', 'blog')));
  const placeOf = (after: Desk): string => { const { at: place = null } = onBoard(after, 2)?.stands ?? {}; return `${place?.workflow}/${place?.stage}`; };
  expect([does(desk, deed), does(desk, lets(1), deed, brings(1))].map(placeOf)).toStrictEqual([ought, ought]);
});

it('whoever takes the place of a closed one does not stand at a stage that is gone, but where that one stood', () => {
  const desk = does(deskOf(one(1, { at: spot('code') }, WORKS), part(2, spot('review'), WORKS)), drop('review', null), { kind: 'close', terminal: at(1) });
  expect([where(desk, 1), where(desk, 2)]).toStrictEqual(['code', 'code']);
});
