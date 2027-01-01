import type { IncomingMessage, ServerResponse } from 'node:http';
import { type Address, find } from '@gripterm/core';
import type { DeskKeeper } from '../desk/desk-keeper';
import type { Doorway } from '../programs/prepare';
import { AgentsDoor } from './agents-door';
import { Keys } from './keys';
import { Requests } from './requests';

interface World extends Pick<ConstructorParameters<typeof Requests>[0], 'agents' | 'journal' | 'looksAt' | 'version' | 'withWhat'> {
  readonly keeper: Pick<DeskKeeper, 'command' | 'desk' | 'isInView' | 'learn'>;
  /** Where it is, as soon as it is open. */
  readonly url: () => string;
}

/** The door for the agents of this computer, and everything behind it. */
export class Door {
  private readonly _keys = new Keys();
  private readonly _url: () => string;
  private readonly _requests: Requests;
  private readonly _door: AgentsDoor;

  constructor({ keeper, url, ...world }: World) {
    this._url = url;
    this._requests = new Requests({ ...world, desk: () => keeper.desk, command: async (by, deed) => await keeper.command(by, deed), learn: (terminal, news) => { keeper.learn(terminal, news); }, isInView: (terminal) => keeper.isInView(terminal) });
    // Whoever has ended or was closed has no business here, although a program of theirs may still hold the key.
    const isThere = (terminal: Address): boolean => (find(keeper.desk, terminal)?.state.kind ?? 'stopped') !== 'stopped';
    this._door = new AgentsDoor((key) => { const terminal = this._keys.whose(key); return terminal !== null && isThere(terminal) ? terminal : null; }, this._requests, isThere);
  }

  /** For the program that is started there now, or null when it may not hear of the door. The key of the one before opens nothing any more, whoever has kept it. */
  public wayFor(terminal: Address, mayHear: boolean): Doorway | null {
    const key = this._keys.give(terminal);
    this._door.leaves(terminal);
    return mayHear ? { url: this._url(), key } : null;
  }

  /** The desk is another one now. */
  public changed(): void {
    this._requests.changed();
    this._door.changed();
  }

  public hear(request: IncomingMessage, response: ServerResponse): void {
    void this._door.hear(request, response);
  }
}
