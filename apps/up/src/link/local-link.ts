import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { type IncomingMessage, type ServerResponse, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { type PageLetter, type ProgramLetter, readPageLetter, writeLetter } from '@gripterm/protocol';
import { type WebSocket, WebSocketServer } from 'ws';
import { BEGINNING, type Page } from './page-files';

const THIS_COMPUTER = '127.0.0.1';
const LETTERS = '/letters';
/** Another door, on the same address: for the agents that run here. */
const AGENTS = '/agents';
/** And behind it, for the addition to the program of an agent that brings messages. */
export const CARRIER = `${AGENTS}/carrier`;
const FOR_AGENTS: ReadonlySet<string | undefined> = new Set([AGENTS, CARRIER]);
/** The first word of the page, before its key. */
const GREETING = 'gripterm';
/** The largest text that is opened fits, also in letters that take more room here than on the disk. */
const LONGEST_LETTER = 16_777_216;

const OK = 200;
const NOT_YOU = 403;
const NOT_HERE = 404;
const ONLY_READING = 405;

/** A page that is open somewhere. */
export interface Visitor {
  readonly id: string;
  readonly send: (letter: ProgramLetter) => void;
  readonly onLetter: (listener: (letter: PageLetter) => void) => void;
  readonly onLeave: (listener: () => void) => void;
}

/** Whoever answers at the door of the agents. The name this computer is called by has been looked at. */
type ForAgents = (request: IncomingMessage, response: ServerResponse) => void;

const hash = (text: string): Buffer => createHash('sha256').update(text).digest();

function visitorBehind(socket: WebSocket): Visitor {
  // A letter that is too long or not text ends this talk, and that is heard of as its end.
  socket.on('error', () => { socket.terminate(); });
  return {
    id: randomUUID(),
    send: (letter) => { if (socket.readyState === socket.OPEN) socket.send(writeLetter(letter)); },
    onLetter: (listener) => {
      socket.on('message', (data) => {
        const reading = readPageLetter((data as Buffer).toString());
        if (reading.ok) listener(reading.letter);
      });
    },
    onLeave: (listener) => { socket.on('close', listener); },
  };
}

/**
 * The door for pages on this computer.
 *
 * Whoever gets in can type into terminals, so it opens only to the page that has
 * the key, that came from here, and that calls this computer by its own number.
 */
export class LocalLink {
  private readonly _page: Page;
  private readonly _key: Buffer;
  private readonly _agents: ForAgents | null;
  private readonly _server = createServer((request, response) => { this._hear(request, response); });
  private readonly _sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST_LETTER, handleProtocols: () => GREETING });

  constructor(page: Page, key: string, come: (visitor: Visitor) => void, agents: ForAgents | null = null) {
    this._page = page;
    this._key = hash(key);
    this._agents = agents;
    this._sockets.on('connection', (socket) => { come(visitorBehind(socket)); });
    this._server.on('upgrade', (request, socket, head) => { this._letIn(request, socket, head); });
  }

  public get address(): string {
    return `http://${this._host}`;
  }

  /** Where the agents of this computer knock. */
  public get agents(): string {
    return `${this.address}${AGENTS}`;
  }

  private get _port(): number {
    return (this._server.address() as AddressInfo).port;
  }

  private get _host(): string {
    return `${THIS_COMPUTER}:${this._port}`;
  }

  /** Opens at a number the system chooses, and tells it. */
  public async open(): Promise<number> {
    await new Promise<void>((resolve, reject) => {
      this._server.once('error', reject);
      this._server.listen(0, THIS_COMPUTER, resolve);
    });
    return this._port;
  }

  public async close(): Promise<void> {
    for (const socket of this._sockets.clients) socket.terminate();
    this._server.closeAllConnections();
    await new Promise<void>((resolve) => { this._server.close(() => { resolve(); }); });
  }

  private _hear(request: IncomingMessage, response: ServerResponse): void {
    if (FOR_AGENTS.has(request.url) && request.headers.host === this._host && this._agents !== null) this._agents(request, response);
    else this._give(request, response);
  }

  private _give({ method, url = '', headers }: IncomingMessage, response: ServerResponse): void {
    const address = url.split('?')[0] ?? '';
    const file = this._page.files.get(address);
    const status = this._refusal(headers.host, method, file !== undefined);
    if (status !== OK || file === undefined) {
      response.writeHead(status).end();
      return;
    }
    response.writeHead(OK, {
      'Content-Type': file.type,
      'Content-Security-Policy': this._page.policy,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    }).end(address === BEGINNING ? this._page.dressed?.(file.body.toString()) ?? file.body : file.body);
  }

  /** A page of somebody else can point a name of its own at this computer, and then it calls us by that name. */
  private _refusal(host: string | undefined, method: string | undefined, found: boolean): number {
    if (host !== this._host) return NOT_YOU;
    if (method !== 'GET') return ONLY_READING;
    return found ? OK : NOT_HERE;
  }

  private _letIn(request: IncomingMessage, socket: Duplex, head: Buffer): void {
    const { host, origin } = request.headers;
    const [greeting, key = ''] = (request.headers['sec-websocket-protocol'] ?? '').split(',').map((word) => word.trim());
    const known = greeting === GREETING && timingSafeEqual(hash(key), this._key);
    if (request.url === LETTERS && host === this._host && origin === this.address && known) {
      this._sockets.handleUpgrade(request, socket, head, (open) => { this._sockets.emit('connection', open, request); });
      return;
    }
    // From here on nobody else listens to this socket. A caller that slams the door would
    // bring the program down, and one that stays in it would keep the program from ending.
    const leave = (): void => { socket.destroy(); };
    socket.on('error', leave).end(`HTTP/1.1 ${NOT_YOU} Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`, leave);
  }
}
