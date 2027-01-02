import type { IncomingMessage, ServerResponse } from 'node:http';
import { type Address, type Terminal, find, findLeaving } from '@gripterm/core';
import { Carriers } from '../desk/carriers';
import type { DeskKeeper } from '../desk/desk-keeper';
import { CARRIER } from '../link/local-link';
import type { Doorway } from '../programs/prepare';
import { AgentsDoor } from './agents-door';
import { CarrierDoor } from './carrier-door';
import { Keys } from './keys';
import { Requests } from './requests';

interface World extends Pick<ConstructorParameters<typeof Requests>[0], 'agents' | 'journal' | 'looksAt' | 'version' | 'withWhat'> {
  readonly keeper: Pick<DeskKeeper, 'called' | 'command' | 'desk' | 'isInView' | 'learn'>;
  /** Where it is, as soon as it is open. */
  readonly url: () => string;
  /** Whether the program of an agent of this kind is given the addition that brings messages. */
  readonly brings: (agent: string) => boolean;
}

/** The door for the agents of this computer, and everything behind it. */
export class Door {
  private readonly _keys = new Keys();
  private readonly _url: () => string;
  private readonly _requests: Requests;
  private readonly _door: AgentsDoor;
  private readonly _carriers: Carriers;
  private readonly _carrierDoor: CarrierDoor;

  constructor({ keeper, url, brings, ...world }: World) {
    this._url = url;
    this._requests = new Requests({ ...world, desk: () => keeper.desk, command: async (by, deed) => await keeper.command(by, deed), learn: (terminal, news) => { keeper.learn(terminal, news); }, isInView: (terminal) => keeper.isInView(terminal) });
    // Whoever has ended or was closed has no business here, although a program of theirs may still hold the key.
    const runs = (terminal: Terminal | undefined): boolean => (terminal?.state.kind ?? 'stopped') !== 'stopped';
    const isThere = (terminal: Address): boolean => runs(find(keeper.desk, terminal));
    // Somebody who was closed a moment ago may come back, and the addition asks on meanwhile: once it is sent away it does not come again.
    const mayBring = (address: Address): boolean => { const terminal = find(keeper.desk, address) ?? findLeaving(keeper.desk, address)?.terminal; return runs(terminal) && brings(terminal?.agent ?? ''); };
    const whoseOf = (may: (terminal: Address) => boolean) => (key: string): Address | null => { const terminal = this._keys.whose(key); return terminal !== null && may(terminal) ? terminal : null; };
    this._door = new AgentsDoor(whoseOf(isThere), this._requests, isThere);
    this._carriers = new Carriers({ desk: () => keeper.desk, learn: (terminal, news) => { keeper.learn(terminal, news); }, called: (terminal) => { keeper.called(terminal); }, journal: world.journal });
    this._carrierDoor = new CarrierDoor(whoseOf(mayBring), this._carriers);
  }

  /** For the program that is started there now, or null when it may not hear of the door. The key of the one before opens nothing any more, whoever has kept it. */
  public wayFor(terminal: Address, mayHear: boolean): Doorway | null {
    const key = this._keys.give(terminal);
    this._door.leaves(terminal);
    this._carriers.starts(terminal);
    return mayHear ? { url: this._url(), key } : null;
  }

  /** The desk is another one now. */
  public changed(): void {
    this._requests.changed();
    this._door.changed();
    this._carriers.look();
  }

  public hear(request: IncomingMessage, response: ServerResponse): void {
    void (request.url === CARRIER ? this._carrierDoor : this._door).hear(request, response);
  }

  /** Nobody brings anything any more. */
  public close(): void {
    this._carriers.stop();
  }
}
