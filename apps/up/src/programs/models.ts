import type { Agent, Model } from '@gripterm/core';
import type { Knows } from '../files/knows';
import { type Around, askerOf, lookFor } from './prepare';

/** Its program may be asking its service just then, or renewing how the person is signed in there. So it is left alone for long, and nobody has to wait that long for it. */
const LONGEST_MS = 120_000;

interface Here {
  readonly agents: readonly Agent[];
  readonly around: Around;
  /** Where its program is started for that. No project of the person is there. */
  readonly folder: string;
}

/** Which models the agents of this computer offer, by their own word. That is there as long as the window, and is written down nowhere. */
export class Models implements Pick<Knows, 'models'> {
  private readonly _here: Here;
  private readonly _known = new Map<string, readonly Model[]>();
  private readonly _asked = new Map<string, Promise<readonly Model[] | null>>();

  constructor(here: Here) {
    this._here = here;
  }

  /** What it has said the last time; nothing when it was never asked. */
  public known(kind: string): readonly Model[] {
    return this._known.get(kind) ?? [];
  }

  /** What it says now; null when it cannot say. Whoever asks meanwhile hears the same. */
  public async ask(kind: string): Promise<readonly Model[] | null> {
    const asked = this._asked.get(kind) ?? this._ask(kind).catch(() => null).finally(() => { this._asked.delete(kind); });
    this._asked.set(kind, asked);
    return await asked;
  }

  /** For the page. What was known before is better than nothing. */
  public async models({ agent }: { readonly agent: string }): Promise<{ readonly models: readonly Model[] }> {
    return { models: await this.ask(agent) ?? this.known(agent) };
  }

  private async _ask(kind: string): Promise<readonly Model[] | null> {
    const { agents, around, folder } = this._here;
    const agent = agents.find((one) => one.kind === kind);
    if (agent?.models === undefined) return null;
    const found = await lookFor(agent, folder, around);
    if ('refused' in found) return null;
    const all = await agent.models.all({ env: around.env, ask: askerOf(found, folder, around.env, LONGEST_MS) });
    if (all !== null) this._known.set(kind, all);
    return all;
  }
}
