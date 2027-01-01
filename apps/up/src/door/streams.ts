import type { ServerResponse } from 'node:http';
import { type Address, keyOf } from '@gripterm/core';

/** Whoever hears nothing for longer may take the line for a dead one. */
const KEEPS_EVERY_MS = 15_000;
const OK = 200;
const SUBSCRIPTION = 'io.modelcontextprotocol/subscriptionId';

/** The line to the program of an agent, and the number that has asked for it. */
interface Line {
  readonly id: number | string;
  readonly response: ServerResponse;
}

interface World {
  /** The names of all it can ask for now; null when no agent runs there any more. */
  readonly toolsOf: (terminal: Address) => readonly string[] | null;
  /** The list that it was given the last, and whether it will ask for the next one by itself. */
  readonly knows: (terminal: Address, tools: readonly string[], listens: boolean) => void;
}

const isSame = (one: readonly string[], other: readonly string[]): boolean => one.length === other.length && one.every((name, at) => name === other[at]);

/**
 * What the program of each agent knows of what it can ask for. It looks once, at its start, and may
 * listen from then on. It hears only when there is another tool, or one less: with every new list its
 * model has to read the whole conversation once more.
 */
export class Streams {
  private readonly _world: World;
  private readonly _lines = new Map<string, { readonly terminal: Address; readonly line: Line; readonly end: () => void }>();
  /** The list that each was given, or was told of. */
  private readonly _known = new Map<string, readonly string[]>();

  constructor(world: World) {
    this._world = world;
  }

  /** It has asked for the list and has it now. */
  public gives(terminal: Address, tools: readonly string[]): void {
    this._known.set(keyOf(terminal), tools);
    this._world.knows(terminal, tools, this._lines.has(keyOf(terminal)));
  }

  /** From now on it hears of another list, as long as it holds this line. There is one for each: the newer one takes the place of the one before. */
  public opens(terminal: Address, { id, response }: Line): void {
    const key = keyOf(terminal);
    const known = this._known.get(key) ?? this._world.toolsOf(terminal) ?? [];
    this._known.set(key, known);
    this._lines.get(key)?.end();
    const keeps = setInterval(() => { response.write(': keepalive\n\n'); }, KEEPS_EVERY_MS).unref();
    const end = (): void => {
      clearInterval(keeps);
      response.end();
      if (this._lines.get(key)?.line.response !== response) return;
      this._lines.delete(key);
      this._world.knows(terminal, this._known.get(key) ?? [], false);
    };
    this._lines.set(key, { terminal, line: { id, response }, end });
    response.on('close', end);
    response.writeHead(OK, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    this._says({ id, response }, 'notifications/subscriptions/acknowledged', { notifications: { toolsListChanged: true } });
    this._world.knows(terminal, known, true);
    this.changed();
  }

  /** The desk is another one now. */
  public changed(): void {
    for (const [key, { terminal, line, end }] of this._lines) {
      const tools = this._world.toolsOf(terminal);
      if (tools === null) end();
      else if (!isSame(tools, this._known.get(key) ?? [])) {
        this._known.set(key, tools);
        this._says(line, 'notifications/tools/list_changed');
      }
    }
  }

  /** Another program begins there, or none. */
  public leaves(terminal: Address): void {
    this._known.delete(keyOf(terminal));
    this._lines.get(keyOf(terminal))?.end();
  }

  private _says({ id, response }: Line, method: string, params: object = {}): void {
    response.write(`data: ${JSON.stringify({ jsonrpc: '2.0', method, params: { _meta: { [SUBSCRIPTION]: id }, ...params } })}\n\n`);
  }
}
