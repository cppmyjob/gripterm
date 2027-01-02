import { type Agent, type Deed, type Desk, boardOf, sameAddress } from '@gripterm/core';

/** Somebody wants to go on with a closed terminal, and its agent has thrown the conversation away. One would begin another one then without a word about it. */
export function isLost(desk: Desk, deed: Deed, { agents, env }: { readonly agents: readonly Agent[]; readonly env: Readonly<Record<string, string | undefined>> }): boolean {
  if (deed.kind !== 'go-on' && deed.kind !== 'open-again') return false;
  const { closed, done } = boardOf(desk);
  const card = [...closed, ...done.map((one) => one.card)].find(({ address }) => sameAddress(address, deed.terminal));
  const id = card?.conversation?.id;
  return id !== undefined && agents.find(({ kind }) => kind === card?.agent)?.hasConversation?.(id, env) === false;
}
