import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { type Server, createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';

const PACKAGE = path.join(import.meta.dirname, '../apps/up/dist/package/package.json');
const NOT_HERE = 404;

/** Stands in the place of npm's registry. It knows one package and allows everybody to remember its answer for five minutes, as the real one does. */
export class Registry {
  /** The version somebody gets who names none. */
  public newest = '';
  private readonly _files = new Map<string, Buffer>();
  private readonly _spoiled = new Set<string>();
  private readonly _server: Server;

  private constructor() {
    this._server = createServer((request, response) => {
      const version = /\/gripterm-([\d.]+)\.tgz$/u.exec(request.url ?? '')?.[1];
      if (version !== undefined) response.end(this._fileOf(version));
      else if (request.url?.startsWith('/gripterm') === true) response.setHeader('content-type', 'application/json').setHeader('cache-control', 'public, max-age=300').end(JSON.stringify(this._all()));
      else response.writeHead(NOT_HERE).end('{}');
    });
  }

  public get address(): string {
    return `http://127.0.0.1:${(this._server.address() as AddressInfo).port}`;
  }

  public static async open(): Promise<Registry> {
    const registry = new Registry();
    await new Promise<void>((resolve) => { registry._server.listen(0, '127.0.0.1', resolve); });
    return registry;
  }

  /** From now on this version is there, and it is the newest. Half of a spoiled one is lost on its way. */
  public publish(version: string, file: string, { spoiled = false } = {}): void {
    this._files.set(version, readFileSync(file));
    if (spoiled) this._spoiled.add(version);
    this.newest = version;
  }

  /** Nobody answers any more. */
  public async close(): Promise<void> {
    this._server.closeAllConnections();
    await new Promise<void>((resolve) => { this._server.close(() => { resolve(); }); });
  }

  private _fileOf(version: string): Buffer {
    const file = this._files.get(version) ?? Buffer.alloc(0);
    return this._spoiled.has(version) ? file.subarray(0, file.length / 2) : file;
  }

  private _all(): unknown {
    const manifest = JSON.parse(readFileSync(PACKAGE, 'utf8')) as object;
    const versions = [...this._files].map(([version, file]) => [version, {
      ...manifest, version,
      dist: { tarball: `${this.address}/gripterm/-/gripterm-${version}.tgz`, integrity: `sha512-${createHash('sha512').update(file).digest('base64')}` },
    }] as const);
    return { name: 'gripterm', 'dist-tags': { latest: this.newest }, versions: Object.fromEntries(versions) };
  }
}
