import { describe, expect, it } from 'vitest';
import { type WorkflowChange, edited } from './edit';
import { type Workflow, workflowIn } from './workflow';

function workflowOf(text: string): Workflow {
  const read = workflowIn(text, 'shop');
  if ('wrong' in read) throw new Error(read.wrong.why);
  return read.workflow;
}
const SHOP = workflowOf('{"name":"Shop","people":["PM","QA"],"widths":{"stages":200,"PM":150},"team":7,"stages":[{"id":"a","name":"Plan","say":"/propose","with":{"PM":"answers"}},{"id":"b","name":"Fixes","optional":true,"backTo":"a","colour":"red"},"Test"]}');

/** "a Plan (/propose) PM=answers; b Fixes? <a; test Test": the stages in one line. */
const inShort = ({ stages }: Workflow): string => stages.map(({ id, name, say, optional, backTo, tooOften, askMe, with: whom }) => [
  id, `${name}${optional ? '?' : ''}`, say === '' ? '' : `(${say})`, backTo === null ? '' : `<${backTo}`, tooOften === null ? '' : `from ${tooOften}`, askMe ? 'asks' : '', ...Object.entries(whom).map(([who, does]) => `${who}=${does}`),
].filter((part) => part !== '').join(' ')).join('; ');
function after(...changes: readonly WorkflowChange[]): Workflow {
  return changes.reduce((now, change) => {
    const next = edited(now, change);
    if ('refused' in next) throw new Error(next.refused);
    return next.workflow;
  }, SHOP);
}
const why = (change: WorkflowChange): string | null => { const next = edited(SHOP, change); return 'refused' in next ? next.refused : null; };

describe('what a person changes of a workflow', () => {
  it.each<[string, WorkflowChange, string]>([
    ['another name of a stage leaves its id', { what: 'stage', stage: 'a', now: { name: 'Design' } }, 'a Design (/propose) PM=answers; b Fixes? <a; test Test'],
    ['words for the agent, and all that is seldom set', { what: 'stage', stage: 'test', now: { say: '/test', optional: true, backTo: 'b', tooOften: 3, askMe: true } }, 'a Plan (/propose) PM=answers; b Fixes? <a; test Test? (/test) <b from 3 asks'],
    ['nothing of that any more', { what: 'stage', stage: 'b', now: { optional: false, backTo: null } }, 'a Plan (/propose) PM=answers; b Fixes; test Test'],
    ['nothing else than what is known of it', { what: 'stage', stage: 'a', now: { say: '/plan', id: 'z', with: {} } as object }, 'a Plan (/plan) PM=answers; b Fixes? <a; test Test'],
    ['one more stage between two others', { what: 'add-stage', name: 'Code', before: 'b' }, 'a Plan (/propose) PM=answers; code Code; b Fixes? <a; test Test'],
    ['and at the end. Its id is a free one', { what: 'add-stage', name: 'B', before: null }, 'a Plan (/propose) PM=answers; b Fixes? <a; test Test; b 2 B'],
    ['a stage goes up', { what: 'move-stage', stage: 'test', before: 'a' }, 'test Test; a Plan (/propose) PM=answers; b Fixes? <a'],
    ['a stage goes to the end, and nobody goes back to it any more', { what: 'move-stage', stage: 'a', before: null }, 'b Fixes?; test Test; a Plan (/propose) PM=answers'],
    ['a stage goes up over the one it goes back to', { what: 'move-stage', stage: 'b', before: 'a' }, 'b Fixes?; a Plan (/propose) PM=answers; test Test'],
    ['before itself it stays', { what: 'move-stage', stage: 'b', before: 'b' }, 'a Plan (/propose) PM=answers; b Fixes? <a; test Test'],
    ['a stage goes, and nothing goes back to it any more', { what: 'drop-stage', stage: 'a', to: null }, 'b Fixes?; test Test'],
    ['what somebody does at a stage', { what: 'does', stage: 'test', who: 'QA', does: 'tries it out' }, 'a Plan (/propose) PM=answers; b Fixes? <a; test Test QA=tries it out'],
    ['only that they take part', { what: 'does', stage: 'a', who: 'PM', does: '' }, 'a Plan (/propose) PM=; b Fixes? <a; test Test'],
    ['they take no part there any more', { what: 'does', stage: 'a', who: 'PM', does: null }, 'a Plan (/propose); b Fixes? <a; test Test'],
    ['another name of somebody', { what: 'rename-person', who: 'PM', name: 'Ann' }, 'a Plan (/propose) Ann=answers; b Fixes? <a; test Test'],
    ['somebody takes no part at all any more', { what: 'drop-person', who: 'PM' }, 'a Plan (/propose); b Fixes? <a; test Test'],
  ])('%s', (_what, change, stages) => {
    expect(inShort(after(change))).toBe(stages);
  });

  it('is the name, whether agents may move, and who takes part, with the width of their column', () => {
    const { name, agentsMove, people, widths } = after({ what: 'name', name: '  Our shop ' }, { what: 'agents-move', isOn: false }, { what: 'add-person', who: 'DevOps' }, { what: 'rename-person', who: 'PM', name: 'Ann' });
    expect([name, agentsMove, people, widths]).toStrictEqual(['Our shop', false, ['Ann', 'QA', 'DevOps'], { stages: 200, Ann: 150 }]);
    expect(after({ what: 'drop-person', who: 'PM' })).toMatchObject({ people: ['QA'], widths: { stages: 200 } });
  });

  it('leaves everything as it is that another program has written there', () => {
    const { more, stages } = after({ what: 'name', name: 'Our shop' }, { what: 'move-stage', stage: 'b', before: 'a' });
    expect([more, stages[0]?.more]).toStrictEqual([{ team: 7 }, { colour: 'red' }]);
  });

  it.each<[string, WorkflowChange, string]>([
    ['a name that is taken, large letters or not', { what: 'stage', stage: 'a', now: { name: 'fixes' } }, 'Two stages are called "Fixes".'],
    ['a new stage with such a name', { what: 'add-stage', name: 'Plan', before: null }, 'Two stages are called "Plan".'],
    ['none at all', { what: 'stage', stage: 'a', now: { name: ' ' } }, 'The name of a stage is missing.'],
    ['a name that is too long', { what: 'name', name: 'x'.repeat(49) }, 'The name of the workflow has at most 48 signs.'],
    ['two lines for an agent', { what: 'stage', stage: 'a', now: { say: 'a\nb' } }, 'What an agent is told has to be one line.'],
    ['somebody who is there already', { what: 'add-person', who: 'pm' }, '"pm" is there twice.'],
    ['the name of somebody else', { what: 'rename-person', who: 'PM', name: 'QA' }, '"QA" is there twice.'],
    ['a stage that is gone', { what: 'stage', stage: 'x', now: { say: 'a' } }, 'This stage is not there any more.'],
    ['a stage to go to that is gone', { what: 'drop-stage', stage: 'a', to: 'x' }, 'This stage is not there any more.'],
    ['somebody who is gone', { what: 'does', stage: 'a', who: 'Ann', does: 'x' }, '"Ann" does not take part any more.'],
  ])('cannot be %s', (_what, change, said) => {
    expect(why(change)).toBe(said);
  });

  it('the last stage stays: there is no workflow without one', () => {
    expect(edited(workflowOf('["Plan"]'.replace(/^/u, '{"stages":').concat('}')), { what: 'drop-stage', stage: 'plan', to: null })).toStrictEqual({ refused: 'There is no stage in "stages".' });
  });
});
