import { type Address, type Terminal, mainsOf, sameAddress } from '@gripterm/core';

/** In this order agents are started again: the one the person goes on with, then whoever stands alone or first in a group, and the others at last. */
export function startOrder(running: readonly Address[], terminals: readonly Pick<Terminal, 'address' | 'group'>[], inFront: Address | undefined): readonly Address[] {
  const mains = mainsOf(terminals);
  const waits = (address: Address): number => {
    if (inFront !== undefined && sameAddress(address, inFront)) return 0;
    return mains.some((one) => sameAddress(one.address, address)) ? 1 : 2;
  };
  return running.toSorted((one, other) => waits(one) - waits(other));
}
