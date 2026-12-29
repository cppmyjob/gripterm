import path from 'node:path';
import { type Agent, type Desk, asName, holderOf } from '@gripterm/core';
import type { Knows } from '../files/knows';
import { type Around, askerOf, lookFor } from './prepare';

/** Nobody looks through more of them. The agent itself finds what was before. */
const MOST = 200;

interface Here {
  readonly agents: readonly Agent[];
  readonly around: Around;
  readonly desk: () => Desk;
}

/** Tells which conversations an agent has had in a folder. It is asked anew each time, and nothing of that is written down. */
export const earlier = ({ agents, around, desk }: Here): Pick<Knows, 'earlier'> => ({
  earlier: async ({ agent: kind, folder }) => {
    const agent = agents.find((one) => one.kind === kind);
    if (agent?.earlier === undefined) return { conversations: [] };
    const found = await lookFor(agent, folder, around);
    if ('refused' in found) return { conversations: [] };
    // The person may have written a slash at its end, and the agent has not.
    const place = path.resolve(folder);
    const all = await agent.earlier({ folder: place, env: around.env, ask: askerOf(found, place, around.env) }, MOST) ?? [];
    const [now, { terminals }] = [Date.now(), desk()];
    const isOpen = (id: string): boolean => (holderOf({ terminals }, kind, id)?.state.kind ?? 'stopped') !== 'stopped';
    return { conversations: all.map(({ id, called, isNamed, at }) => ({ id, called: asName(called), isNamed, agoMs: Math.max(0, now - at), isOpen: isOpen(id) })).filter(({ called }) => called !== '') };
  },
});
