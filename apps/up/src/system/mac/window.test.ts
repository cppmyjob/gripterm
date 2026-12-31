import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { startBrowser } from './window';

const PAGE = 'http://127.0.0.1:1/#key';
const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-browser-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
/** A browser that says these lines when it is asked, and ends when somebody ends it or the line to this program is gone. */
const SPEAKS = (then: string): string => `const fs = require('fs'); const into = fs.createReadStream(null, { fd: 3 }); const from = fs.createWriteStream(null, { fd: 4 });
const page = { targetId: 'p', type: 'page', url: 'http://127.0.0.1:1/' };
const say = (method, params) => from.write(JSON.stringify({ method, params }) + '\\0');
into.once('data', (words) => { if (!String(words).includes('Target.setDiscoverTargets')) process.exit(9); say('Target.targetCreated', { targetInfo: { targetId: 'w', type: 'service_worker', url: 'x' } }); say('Target.targetCreated', { targetInfo: page }); ${then} });
into.on('end', () => process.exit(0)); setInterval(() => {}, 1000);`;
const browser = (script: string): Parameters<typeof startBrowser>[0] => ({ browser: process.execPath, args: ['-e', script, '--'], env: undefined, folder, address: PAGE });
const endOf = async (script: string): Promise<number | null> => await new Promise((resolve) => { startBrowser(browser(script)).onEnd(resolve); });

describe('the window on a Mac', () => {
  it('was closed by the person when the browser says that our page is gone. It would live on, so it is ended', async () => {
    expect(await endOf(SPEAKS("say('Target.targetDestroyed', { targetId: 'w' }); say('Target.targetCreated', { targetInfo: { ...page, targetId: 'q' } }); say('Target.targetDestroyed', { targetId: 'p' });"))).toBe(0);
  });

  it('was closed by nobody when the browser goes without that word, whatever its code says', async () => {
    expect([await endOf(SPEAKS('process.exit(0);')), await endOf('process.exit(3)')]).toStrictEqual([null, null]);
  });

  it('did not open when there is no browser, and can be closed from here', async () => {
    expect(await new Promise((resolve) => { startBrowser({ ...browser(''), browser: '/no/such/browser' }).onEnd(resolve); })).toBeNull();
    const window = startBrowser(browser(SPEAKS('')));
    const end = new Promise((resolve) => { window.onEnd(resolve); });
    window.close();
    expect(await end).toBeNull();
  });

  it('goes with a short press of its keys, and what the browser has written of itself stays', async () => {
    const file = path.join(folder, 'Local State');
    const after = async (before: string): Promise<string> => { writeFileSync(file, before); await endOf('process.exit(0)'); return readFileSync(file, 'utf8'); };
    expect(JSON.parse(await after('{"browser":{"width":1},"legacy":{}}'))).toStrictEqual({ browser: { width: 1, confirm_to_quit: false }, legacy: {} });
    expect(await after('half a fi')).toBe('half a fi');
  });
});
