import { afterEach, expect, it, vi } from 'vitest';
import { addBrowserParts } from './app/testing/browser-parts';
import { PATIENTLY } from './app/testing/patience';

afterEach(() => { vi.unstubAllGlobals(); });

it('the page starts and calls the program that opened it', async () => {
  const called: string[] = [];
  vi.stubGlobal('WebSocket', class {
    constructor(url: string) { called.push(url); }
    public addEventListener(): void { called.push('listens'); }
  });
  addBrowserParts();
  document.body.innerHTML = '<g-app></g-app>';
  await import('./main');
  await vi.waitFor(() => { expect(document.body.textContent).toContain('New terminal'); }, PATIENTLY);
  expect(called[0]).toMatch(/^ws:.*\/letters$/u);
});
