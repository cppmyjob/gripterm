import { type Agent, type Model, type ModelName, type NotNow, type Terminal, type Worked, type Works, asWorks, choose } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import type { Models } from '../programs/models';

/** An agent hears of its new terminal in twenty-five seconds, and that has to start in this time too. */
const LIST_WITHIN_MS = 15_000;
const NOTHING: Works = { model: null, effort: null };

interface World {
  readonly agents: readonly Agent[];
  readonly env: FullEnv;
  readonly models: Pick<Models, 'ask' | 'known'>;
}

/** What an agent has said about the model of the terminal it wants to open. */
export interface Named extends Worked {
  readonly agent: string;
  /** What its program has sent along with that. */
  readonly about: Readonly<Record<string, unknown>>;
}

async function inTime(answer: Promise<readonly Model[] | null>): Promise<readonly Model[] | null> {
  const { promise, resolve } = Promise.withResolvers<null>();
  const late = setTimeout(() => { resolve(null); }, LIST_WITHIN_MS);
  const first = await Promise.race([answer, promise]);
  clearTimeout(late);
  return first;
}

/** Finds with which model and effort the terminal opens that an agent wants. What it does not name is as it works itself, when the new one is of its own kind. */
export class WithWhat {
  private readonly _world: World;

  constructor(world: World) {
    this._world = world;
  }

  /** `by` is the terminal of the agent that opens the other one. */
  public async find(by: Terminal, { agent: kind, about, ...named }: Named): Promise<NotNow | Works> {
    const agent = this._world.agents.find((one) => one.kind === kind);
    const isNamed = named.model !== null || named.effort !== null;
    if (agent?.models === undefined) return isNamed ? { refused: `Nobody can choose a model or an effort for "${kind}" here. Open it without them.` } : NOTHING;
    const own = by.agent === kind && named.model === null ? await this._ownOf(agent.models, by, about) : NOTHING;
    return isNamed ? await this._chosen(agent, named, own.model) : own;
  }

  /** It may have a shorter name for its model than its program writes down, and one that says more. */
  private async _ownOf({ caller }: NonNullable<Agent['models']>, { agent, conversation, works }: Terminal, about: Named['about']): Promise<Works> {
    const { env, models } = this._world;
    const own = asWorks(await caller(about, conversation?.id ?? null, env), models.known(agent));
    const chosen = works?.model ?? null;
    return chosen !== null && chosen.full === own.model?.full ? { ...own, model: chosen } : own;
  }

  /** By the list that is there. It may be old, so nobody is refused before the agent was asked anew. */
  private async _chosen({ kind, title }: Agent, named: Worked, own: ModelName | null): Promise<NotNow | Works> {
    const { models } = this._world;
    const [before, found] = [models.known(kind), (all: readonly Model[]): NotNow | Works => choose(all, named, own)];
    const chosen = before.length === 0 ? { refused: '' } : found(before);
    if (!('refused' in chosen)) return chosen;
    const all = await inTime(models.ask(kind));
    return all === null ? { refused: `${title} does not say just now which models it has. Open the terminal without model and reasoning_effort: then it works as it does for the person.` } : found(all);
  }
}
