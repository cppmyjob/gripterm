import { createHash, randomBytes } from 'node:crypto';
import { type Address, keyOf } from '@gripterm/core';

const BYTES = 32;
const hash = (key: string): string => createHash('sha256').update(key).digest('hex');

/** Tells the terminals apart that knock at the door: each has a key of its own, and a new one with every start. */
export class Keys {
  private readonly _owners = new Map<string, Address>();
  private readonly _given = new Map<string, string>();

  public give(terminal: Address): string {
    this._owners.delete(this._given.get(keyOf(terminal)) ?? '');
    const key = randomBytes(BYTES).toString('hex');
    this._owners.set(hash(key), terminal);
    this._given.set(keyOf(terminal), hash(key));
    return key;
  }

  public whose(key: string): Address | null {
    return this._owners.get(hash(key)) ?? null;
  }
}
