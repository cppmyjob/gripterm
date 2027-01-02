import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const START = 'index.html';
const WRITTEN_IN = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gu;

interface PageFile {
  readonly type: string;
  readonly body: Buffer;
}

/** The address where the page begins. */
export const BEGINNING = '/';
export interface Page {
  /** By their address. What is not here is not given to anybody. */
  readonly files: ReadonlyMap<string, PageFile>;
  /** What the browser lets the page do. */
  readonly policy: string;
  /** What becomes of its beginning before somebody gets it: it has the colours of the window as they are at that moment. */
  readonly dressed?: (html: string) => string;
}

/** The builder writes a small script into the page. It is known by its hash, and any other one is not run. */
function policyFor(html: string): string {
  const hashes = [...html.matchAll(WRITTEN_IN)].map(([, script = '']) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`);
  return [
    "default-src 'none'",
    `script-src ${["'self'", ...hashes].join(' ')}`,
    // Angular and the terminal write their styles while they run.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Reads the whole page once: from then on nothing on the disk is looked at for anybody. */
export function readPage(folder: string): Page {
  if (!existsSync(path.join(folder, START))) throw new Error('The page of Gripterm is not there. Build it first: pnpm build.');
  const files = new Map<string, PageFile>();
  for (const entry of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    const type = TYPES[path.extname(entry.name)];
    if (!entry.isFile() || type === undefined) continue;
    const file = path.join(entry.parentPath, entry.name);
    const address = `/${path.relative(folder, file).split(path.sep).join('/')}`;
    files.set(address === `/${START}` ? BEGINNING : address, { type, body: readFileSync(file) });
  }
  return { files, policy: policyFor(files.get(BEGINNING)?.body.toString() ?? '') };
}
