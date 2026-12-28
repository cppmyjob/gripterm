import { type Address, sameAddress } from '../terminal/address';

/** Where somebody in the list comes to stand after a step up or down, by who is after them then; null when there is no such step. */
export function stepFrom(listed: readonly { readonly address: Address }[], from: Address, way: 'down' | 'up'): { readonly before: Address | null } | null {
  const place = listed.findIndex(({ address }) => sameAddress(address, from));
  if (place === -1 || place === (way === 'up' ? 0 : listed.length - 1)) return null;
  return { before: listed[way === 'up' ? place - 1 : place + 2]?.address ?? null };
}
