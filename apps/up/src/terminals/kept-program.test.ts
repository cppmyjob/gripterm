import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { KeptProgram } from './kept-program';
import { clear } from '../testing/patience';
import { ON_WINDOWS } from '../testing/this-system';

const KEEPER = fileURLToPath(new URL('../testing/raw-keeper.mjs', import.meta.url));
const SIZE = { cols: 90, rows: 25 };

/** A program that ends by itself is heard of about a second later, and beside other checks it may take much longer. */
const SOON = { timeout: 40_000 };

const running: KeptProgram[] = [];
afterEach(() => { for (const program of running.splice(0)) program.stop(); });

interface Heard { text: string; pid: number | null; end: { readonly code: number | null; readonly why: string | null } | null }

function start(script: string, over: { file?: string; folder?: string } = {}, keeper = KEEPER): { readonly kept: KeptProgram; readonly heard: Heard } {
  const heard: Heard = { text: '', pid: null, end: null };
  const kept = new KeptProgram(keeper, { file: process.execPath, args: ['-e', script], folder: tmpdir(), env: process.env as Record<string, string>, ...over }, SIZE, {
    started: (pid) => { heard.pid = pid; }, text: (text) => { heard.text += text; }, ended: (code, why) => { heard.end = { code, why }; },
  });
  running.push(kept);
  return { kept, heard };
}
const alive = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };

const PARENT = `const { spawn } = require('child_process'); const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
process.stdout.write('child ' + child.pid + '.'); setInterval(() => {}, 1000);`;

describe('a real program in a real terminal, behind its keeper', () => {
  it('sees a terminal of the right size, prints, hears keys and ends with its code', async () => {
    const { kept, heard } = start("process.stdout.write(`size ${process.stdout.columns}x${process.stdout.rows}.`); process.stdin.on('data', () => process.exit(3));");
    await expect.poll(() => heard.text, SOON).toContain('size 90x25.');
    expect(heard.pid).toBeGreaterThan(0);
    kept.write('\r');
    await expect.poll(() => heard.end, SOON).toStrictEqual({ code: 3, why: null });
  });

  it('hears of a new size', async () => {
    const { kept, heard } = start("process.stdin.setRawMode(true); process.stdin.resume(); process.stdout.write('ready.'); process.stdout.on('resize', () => process.stdout.write(`now ${process.stdout.columns}x${process.stdout.rows}.`)); setInterval(() => {}, 1000);");
    await expect.poll(() => heard.text, SOON).toContain('ready.');
    kept.resize({ cols: 120, rows: 40 });
    await expect.poll(() => heard.text, SOON).toContain('now 120x40.');
  });

  it('waits while its output is held back, and goes on', async () => {
    const { kept, heard } = start('let line = 0; setInterval(() => { line += 1; process.stdout.write(`${line},`); }, 20);');
    await expect.poll(() => heard.text, SOON).toContain('5,');
    kept.hold(true);
    // What was on its way still arrives.
    await new Promise((resolve) => { setTimeout(resolve, 200); });
    const held = heard.text;
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    expect(heard.text).toBe(held);
    kept.hold(false);
    await expect.poll(() => heard.text.length, SOON).toBeGreaterThan(held.length);
  });

  it('is stopped with everything it has started', async () => {
    const { kept, heard } = start(PARENT);
    await expect.poll(() => heard.text, SOON).toMatch(/child \d+\./u);
    const child = Number(/child (\d+)\./u.exec(heard.text)?.[1]);
    kept.stop();
    await expect.poll(() => heard.end, SOON).not.toBeNull();
    await expect.poll(() => [child, heard.pid ?? 0].some(alive), SOON).toBe(false);
  });

  it('is stopped in the very moment it is started, and does not run on without a terminal', async () => {
    const { kept, heard } = start('setInterval(() => {}, 1000);');
    kept.stop();
    await expect.poll(() => heard.pid, SOON).not.toBeNull();
    await expect.poll(() => alive(heard.pid ?? 0), SOON).toBe(false);
  });

  it('can put its things away before it goes: whoever is killed by number cannot', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-goodbye-'));
    const { kept, heard } = start("process.on('SIGHUP', () => { setTimeout(() => { require('fs').writeFileSync('goodbye', ''); process.exit(0); }, 300); }); process.stdout.write('ready.'); setInterval(() => {}, 1000);", { folder });
    await expect.poll(() => heard.text, SOON).toContain('ready.');
    kept.stop();
    await expect.poll(() => existsSync(path.join(folder, 'goodbye')), SOON).toBe(true);
    await expect.poll(() => alive(heard.pid ?? 0), SOON).toBe(false);
    await expect.poll(() => heard.end, SOON).toStrictEqual({ code: null, why: null });
    await clear(folder);
  });

  // On a Mac there is a program between, and that one starts and ends.
  it.runIf(ON_WINDOWS)('says why it could not start', async () => {
    const { heard } = start('', { folder: '/no/such/folder' });
    await expect.poll(() => heard.end, SOON).toMatchObject({ code: null, why: expect.stringContaining('267') as string });
  });
});

describe('a keeper that does not answer', () => {
  it('is taken away when patience ends', async () => {
    const deaf = path.join(mkdtempSync(path.join(tmpdir(), 'gripterm-deaf-')), 'keeper.cjs');
    writeFileSync(deaf, "process.on('message', () => {}); process.send({ kind: 'text', text: 'ready.' }); setInterval(() => {}, 1000);");
    const { kept, heard } = start('', {}, deaf);
    await expect.poll(() => heard.text, SOON).toBe('ready.');
    kept.stop();
    await expect.poll(() => heard.end, SOON).toMatchObject({ code: null });
    expect(alive(kept.keeperPid)).toBe(false);
    rmSync(path.dirname(deaf), { recursive: true, force: true });
  });
});

describe('a keeper that falls', () => {
  it('ends its own terminal and is heard of', async () => {
    const { kept, heard } = start("process.stdout.write('ready.'); setInterval(() => {}, 1000);");
    await expect.poll(() => heard.text, SOON).toContain('ready.');
    process.kill(kept.keeperPid, 'SIGKILL');
    await expect.poll(() => heard.end, SOON).toStrictEqual({ code: null, why: 'The keeper of this terminal has fallen.' });
    kept.write('nobody hears this');
    kept.resize(SIZE);
    kept.stop();
  });
});
