import type { Author, Deed } from '../command/command';
import type { Desk } from '../desk/desk';
import { mayStart } from '../desk/open';
import { type Outcome, done, refused } from '../desk/outcome';
import { boardOf, withWorkflow } from './cards';
import { withWorkflowStep } from './steps';
import { type Workflow, asWidth } from './workflow';

/** What a person changes of a workflow: how wide these columns are from now on. Null is as wide as usual. */
export interface WorkflowChange {
  readonly what: 'widths';
  readonly widths: Readonly<Record<string, number | null>>;
}

function withWidths(workflow: Workflow, widths: Readonly<Record<string, number | null>>): Workflow {
  const all = Object.entries<number | null>({ ...workflow.widths, ...widths }).flatMap(([column, width]) => (width === null ? [] : [[column, asWidth(width)]] as const));
  return { ...workflow, widths: Object.fromEntries(all) };
}

/** Only a person at this computer changes what lies on its disk. */
export function changeWorkflow(desk: Desk, by: Author, { workflow: id, change }: Pick<Extract<Deed, { kind: 'change-workflow' }>, 'change' | 'workflow'>): Outcome {
  if (!mayStart(by)) return refused('Only a person at this computer can change a workflow.');
  const lane = boardOf(desk).lanes.find((one) => one.id === id);
  if (lane === undefined) return refused('This workflow is not here any more.');
  if (lane.workflow === null || lane.wrong !== null) return refused('Its file cannot be read now. Mend that first.');
  const after = withWidths(lane.workflow, change.widths);
  return done(withWorkflowStep(withWorkflow(desk, id, after), { id, before: lane.workflow, after }));
}
