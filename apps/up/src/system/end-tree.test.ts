import { type ChildProcess, spawn } from 'node:child_process';
import { afterEach, describe, expect, it } from 'vitest';
import { endTree } from './end-tree';

const SOON = { timeout: 15_000 };
const ENV = process.env as Record<string, string>;
const WAITS = 'setTimeout(() => {}, 60000);';
/** Starts another one, says its number, and waits or goes. */
const parent = (then: string): string => `const child = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(WAITS)}], { detached: true, stdio: 'ignore', windowsHide: true }); child.unref(); process.stdout.write(child.pid + '.'); ${then}`;

const alive = (pid: number): boolean => { try { return process.kill(pid, 0); } catch { return false; } };
const mine: number[] = [];
afterEach(() => { for (const pid of mine.splice(0)) if (alive(pid)) process.kill(pid); });

async function begun(code: string): Promise<{ readonly program: ChildProcess; readonly pid: number; readonly child: number; readonly since: number }> {
  const since = Date.now();
  const program = spawn(process.execPath, ['-e', code], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  let said = '';
  program.stdout.on('data', (text: Buffer) => { said += text.toString(); });
  await expect.poll(() => said, SOON).toMatch(/\d+\./u);
  mine.push(program.pid ?? 0, Number(said.slice(0, -1)));
  return { program, pid: program.pid ?? 0, child: Number(said.slice(0, -1)), since };
}

describe.runIf(process.platform === 'win32')('ending a program with everything it has started', () => {
  it('takes its children with it, and nobody else', async () => {
    const other = await begun(parent(WAITS));
    const { pid, child, since } = await begun(parent(WAITS));
    // The console Windows gives to each of them is one of those too.
    expect(await endTree({ pid, since, endedAt: null }, ENV)).toStrictEqual(expect.arrayContaining([pid, child]));
    await expect.poll(() => [alive(pid), alive(child)], SOON).toStrictEqual([false, false]);
    expect([alive(other.pid), alive(other.child)]).toStrictEqual([true, true]);
  });

  it('finds the children of one that has gone already', async () => {
    const { program, pid, child, since } = await begun(parent('setTimeout(() => {}, 300);'));
    await new Promise((resolve) => { program.once('exit', resolve); });
    expect(await endTree({ pid, since, endedAt: Date.now() }, ENV)).toContain(child);
    await expect.poll(() => alive(child), SOON).toBe(false);
  });

  it('a number somebody else had before proves nothing', async () => {
    const { pid, child } = await begun(parent(WAITS));
    const later = Date.now() + 1000;
    expect(await endTree({ pid, since: later, endedAt: null }, ENV)).toStrictEqual([]);
    expect([alive(pid), alive(child)]).toStrictEqual([true, true]);
  });
});
