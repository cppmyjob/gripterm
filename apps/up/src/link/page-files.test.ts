import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readPage } from './page-files';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'gripterm-page-'));
  mkdirSync(path.join(folder, 'media'));
  writeFileSync(path.join(folder, 'index.html'), '<html><script src="main.js"></script><script>start()</script><script type="module">more()</script></html>');
  writeFileSync(path.join(folder, 'main.js'), 'x');
  writeFileSync(path.join(folder, 'media/font.woff2'), 'x');
  writeFileSync(path.join(folder, 'notes.txt'), 'x');
});
afterEach(() => { rmSync(folder, { recursive: true, force: true }); });

const hash = (text: string): string => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

describe('the files of the page', () => {
  it('are known by their address, with what they are', () => {
    const page = readPage(folder);
    expect(new Map([...page.files].map(([address, { type }]) => [address, type]))).toStrictEqual(new Map([
      ['/', 'text/html; charset=utf-8'], ['/main.js', 'text/javascript; charset=utf-8'], ['/media/font.woff2', 'font/woff2'],
    ]));
    expect(page.files.get('/main.js')?.body.toString()).toBe('x');
  });

  it('a page that was not built is said plainly', () => {
    expect(() => readPage(path.join(folder, 'nowhere'))).toThrow('The page of Gripterm is not there. Build it first: pnpm build.');
  });
});

describe('what the page is allowed to do', () => {
  it('runs its own scripts and those written into it, and no others', () => {
    const { policy } = readPage(folder);
    expect(policy).toContain(`script-src 'self' ${hash('start()')} ${hash('more()')};`);
    expect(policy).toContain("default-src 'none';");
    expect(policy).not.toContain('unsafe-eval');
  });

  it('talks to its own program only, and nobody may put it into a frame', () => {
    const { policy } = readPage(folder);
    expect(policy).toContain("connect-src 'self';");
    expect(policy).toContain("frame-ancestors 'none'");
  });
});
