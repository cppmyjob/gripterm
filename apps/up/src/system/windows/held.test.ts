import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findBrowser } from './held';
import { ON_WINDOWS } from '../../testing/this-system';

let home = '';
beforeEach(() => { home = mkdtempSync(path.join(tmpdir(), 'gripterm-held-')); });
afterEach(() => { rmSync(home, { recursive: true, force: true }); });

function put(file: string): string {
  const full = path.join(home, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, '');
  return full;
}

describe.runIf(ON_WINDOWS)('the browser that draws the window', () => {
  const env = (): Record<string, string> => ({ 'ProgramFiles(x86)': path.join(home, 'x86'), ProgramFiles: path.join(home, 'x64'), LOCALAPPDATA: path.join(home, 'local') });

  it('is Edge, wherever it was installed', () => {
    put('x64/Google/Chrome/Application/chrome.exe');
    const edge = put('local/Microsoft/Edge/Application/msedge.exe');
    expect(findBrowser(env())).toBe(edge);
  });

  it('is Chrome when there is no Edge, and nothing when there is neither', () => {
    expect(findBrowser(env())).toBeNull();
    expect(findBrowser({})).toBeNull();
    const chrome = put('x64/Google/Chrome/Application/chrome.exe');
    expect(findBrowser(env())).toBe(chrome);
  });
});
