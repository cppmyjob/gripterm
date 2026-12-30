import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Agent, Desk, Earlier, Terminal } from '@gripterm/core';
import { describe, expect, it } from 'vitest';
import { FORGETS, SILENT } from '../testing/silent';
import { earlier } from './earlier';

const FOLDER = tmpdir();
const MINUTE = 60_000;
const terminal = (number: number, id: string, over: Partial<Terminal> = {}): Terminal => ({ address: { machine: 'home', number }, name: `task ${number}`, agent: 'first', folder: FOLDER, state: { kind: 'idle' }, since: 0, conversation: { id }, ...over });
const desk = (...terminals: readonly Terminal[]): Desk => ({ machine: { id: 'home', name: 'Home' }, nextNumber: 9, terminals });

/** An agent that has had these, and what it was asked. */
function agentWith(all: readonly Earlier[] | null): { readonly agent: Agent; readonly asked: unknown[] } {
  const asked: unknown[] = [];
  return {
    asked,
    agent: {
      kind: 'first', title: 'First Agent', command: 'first', ...SILENT, launch: async () => await Promise.resolve({ refused: 'not here' }),
      earlier: async ({ folder, env, ask }, most) => { asked.push(folder, env, most, await ask(['x'], { NEW: 'two' })); return all; },
    },
  };
}
const found = async (): Promise<{ file: string; before: string[] }> => await Promise.resolve({ file: process.execPath, before: ['-e', 'process.stdout.write(process.env.NEW + process.argv.at(-1))'] });
const tell = async (agent: Agent, over: { readonly kind?: string; readonly folder?: string; readonly on?: Desk; readonly notesOf?: typeof FORGETS.notesOf } = {}): Promise<unknown> => await earlier({ agents: [agent], notesOf: over.notesOf ?? FORGETS.notesOf, around: { env: { HOME: '/me' }, find: found }, desk: () => over.on ?? desk() }).earlier({ agent: over.kind ?? 'first', folder: over.folder ?? FOLDER });

describe('the conversations an agent has had in a folder', () => {
  it('are told as they would stand in the list, with how long ago, and which of them runs in a terminal now', async () => {
    const now = Date.now();
    const { agent, asked } = agentWith([{ id: 'whole-1', called: 'main talk', isNamed: true, at: now + MINUTE }, { id: 'b', called: ' look\n at the  prices', isNamed: false, at: now - MINUTE }, { id: 'c', called: '\u0007', isNamed: false, at: now }, { id: 'd', called: 'mails', isNamed: true, at: 0 }]);
    const { leaving, ...on } = desk(terminal(1, 'whole'), terminal(2, 'b', { state: { kind: 'stopped', code: 0, why: null } }), terminal(3, 'd', { agent: 'second' }));
    const told = await tell(agent, { on: { ...on, leaving: leaving ?? [{ terminal: terminal(4, 'd'), below: [], since: now }] } });
    expect(told).toMatchObject({ conversations: [
      { id: 'whole-1', called: 'main talk', isNamed: true, agoMs: 0, isOpen: true }, { id: 'b', called: 'look at the prices', isNamed: false, isOpen: false }, { id: 'd', called: 'mails', isNamed: true, isOpen: false },
    ] });
    const [, second] = (told as { readonly conversations: readonly { readonly agoMs: number }[] }).conversations;
    expect((second?.agoMs ?? 0) - MINUTE).toBeLessThan(30_000);
    expect(asked).toStrictEqual([FOLDER, { HOME: '/me' }, 200, 'twox']);
  });

  it('are told with what the person has noted: on the terminal that has one, or when that was left', async () => {
    const { agent } = agentWith(['a', 'b', 'c', 'd'].map((id) => ({ id, called: `talk ${id}`, isNamed: true, at: 0 })));
    const told = await tell(agent, { on: desk(terminal(1, 'b', { note: 'new' }), terminal(2, 'c')), notesOf: (kind) => (id) => (id === 'd' ? null : `${kind} ${id}`) });
    expect((told as { readonly conversations: readonly { readonly note: string | null }[] }).conversations.map(({ note }) => note)).toStrictEqual(['first a', 'new', null, null]);
  });

  it('are asked for by the folder itself: a slash at its end is no other one', async () => {
    const { agent, asked } = agentWith([]);
    await tell(agent, { folder: `${FOLDER}${path.sep}` });
    expect(asked[0]).toBe(FOLDER);
  });

  it('are none when the agent cannot say, is not known, or the folder is only half written', async () => {
    const { agent, asked } = agentWith(null);
    const silent = { ...agent };
    Reflect.deleteProperty(silent, 'earlier');
    expect([await tell(agent), await tell(silent), await tell(agent, { kind: 'second' }), await tell(agent, { folder: '/no/such/fol' })]).toStrictEqual(Array.from({ length: 4 }, () => ({ conversations: [] })));
    expect(asked).toHaveLength(4);
  });
});
