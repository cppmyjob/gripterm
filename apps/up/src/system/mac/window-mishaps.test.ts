import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { toFront } from './to-front';
import { startBrowser } from './window';

vi.mock('node:child_process');
vi.mock('./to-front');
const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-browser-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
const START = { browser: 'chrome', args: ['--app=x'], env: { A: '1' }, folder, address: 'http://127.0.0.1:1/#key' };

let [into, from] = [new PassThrough(), new PassThrough()];
let program = new EventEmitter();
beforeEach(() => {
  [into, from, program] = [new PassThrough(), new PassThrough(), new EventEmitter()];
  vi.mocked(spawn).mockReturnValue(Object.assign(program, { pid: 77, stdio: [null, null, null, into, from], kill: () => program.emit('exit', 0) }) as unknown as ReturnType<typeof spawn>);
});

it('a line that breaks is no fall of the program: the browser may have gone a moment before. What it says may come in pieces', async () => {
  const window = startBrowser(START);
  const end = new Promise((resolve) => { window.onEnd(resolve); });
  expect(vi.mocked(spawn).mock.lastCall?.slice(0, 2)).toStrictEqual(['chrome', ['--app=x', '--remote-debugging-pipe']]);
  expect(window.saysNothing?.()).toBe(true);
  into.emit('error', new Error('EPIPE'));
  const said = `${JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo: { targetId: 'p', type: 'page', url: 'http://127.0.0.1:1/' } } })}\0${JSON.stringify({ id: 1, result: {} })}\0${JSON.stringify({ method: 'Target.targetDestroyed', params: { targetId: 'p' } })}\0`;
  from.write(said.slice(0, 50));
  from.write(said.slice(50));
  expect([await end, window.saysNothing?.()]).toStrictEqual([0, false]);
});

it('the window comes before all others when its page is known, also out of the Dock', async () => {
  vi.mocked(toFront).mockResolvedValue(true);
  const window = startBrowser(START);
  expect(await window.comes?.()).toBe(false);
  from.write(`${JSON.stringify({ method: 'Target.targetCreated', params: { targetInfo: { targetId: 'p', type: 'page', url: 'http://127.0.0.1:1/' } } })}\0`);
  await vi.waitFor(() => { expect(window.saysNothing?.()).toBe(false); });
  expect(await window.comes?.()).toBe(true);
  expect(vi.mocked(toFront).mock.lastCall).toStrictEqual([77]);
  const asked = String(into.read()).split('\0').filter((letter) => letter !== '').map((letter) => JSON.parse(letter) as object);
  expect(asked.at(-1)).toStrictEqual({ id: 2, method: 'Target.activateTarget', params: { targetId: 'p' } });
});
