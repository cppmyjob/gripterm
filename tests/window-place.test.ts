import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { CDPSession } from 'playwright-core';
import { afterAll, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { ON_A_MAC } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-place-')));
afterAll(() => { rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); });

/** Opens the real window where nobody sees it, and closes it as a person does. */
async function whileOpen(does: (browser: CDPSession) => Promise<void>): Promise<void> {
  const window = await OpenedWindow.open({ data: path.join(root, 'data'), folder: root, env: process.env as Record<string, string>, desktop: `gripterm-${process.pid}` });
  try {
    await does(await window.page.context().newCDPSession(window.page));
  } finally {
    await window.close();
    await window.end();
  }
}
const place = async (browser: CDPSession): Promise<unknown> => (await browser.send('Browser.getWindowForTarget')).bounds;

// A desktop nobody sees there is only on Windows.
it.runIf(!ON_A_MAC)('the window stands where it was closed and is as large as it was, also over the whole screen, and small again it is what it was before', async () => {
  const HERE = { left: 200, top: 100, width: 900, height: 700 };
  await whileOpen(async (browser) => {
    const { windowId } = await browser.send('Browser.getWindowForTarget');
    await browser.send('Browser.setWindowBounds', { windowId, bounds: HERE });
    await expect.poll(async () => await place(browser), SOON).toMatchObject(HERE);
  });
  await whileOpen(async (browser) => {
    expect(await place(browser)).toStrictEqual({ ...HERE, windowState: 'normal' });
    const { windowId } = await browser.send('Browser.getWindowForTarget');
    await browser.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'maximized' } });
    await expect.poll(async () => await place(browser), SOON).toMatchObject({ windowState: 'maximized' });
  });
  await whileOpen(async (browser) => {
    expect(await place(browser)).toMatchObject({ windowState: 'maximized' });
    const { windowId } = await browser.send('Browser.getWindowForTarget');
    await browser.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await expect.poll(async () => await place(browser), SOON).toStrictEqual({ ...HERE, windowState: 'normal' });
  });
});
