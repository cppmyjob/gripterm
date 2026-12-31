import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { sitTheExam } from './exam.ts';
import { PATIENT, SOON_MS } from './patience.ts';
import { CLAUDE, CODEX, type RealAgent, realAgents } from './real-agents.ts';
import { ON_A_MAC } from './this-system.ts';
import { WatchedList } from './watched-list.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

describe.concurrent('the real programs, one by one, each in a window of its own', () => {
  it.each<[string, RealAgent, Readonly<Record<string, unknown>>]>([
    ['Claude Code', CLAUDE, {}],
    ['Claude Code in full screen', CLAUDE, { tui: 'fullscreen' }],
    ['Codex', CODEX, {}],
  ])('%s passes the exam', async (_what, agent, settings) => {
    const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-exam-')));
    const folder = path.join(root, 'work');
    mkdirSync(folder);
    const agents = await realAgents(root, [folder], settings);
    const window = await OpenedWindow.open({ data: path.join(root, 'data'), folder, env: agents.env });
    try {
      const list = await WatchedList.of(window);
      await window.newTerminal({ name: 'one', agent: agent.title });
      expect(await list.when('one', 'idle', SOON_MS)).not.toBeNull();
      for await (const { what, tookMs } of sitTheExam({ window, list, agents }, agent, 'one')) {
        const screen = tookMs.includes(null) ? await window.screen() : '';
        // On a slow Mac a short state may pass between two looks. How it ends is seen there too.
        expect(ON_A_MAC ? tookMs.slice(-1) : tookMs, `${what}\n${screen}`).not.toContain(null);
      }
      expect(await window.close()).toStrictEqual({ asked: false, code: 0 });
    } finally {
      await window.end();
      agents.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
    }
  });
});
