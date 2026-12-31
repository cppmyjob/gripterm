import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { askWindows } from './ask-windows';
import { ON_WINDOWS } from '../../testing/this-system';

const folder = mkdtempSync(path.join(tmpdir(), 'gripterm-windows-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });
const env = process.env as Record<string, string>;

describe.runIf(ON_WINDOWS)('a question to Windows', () => {
  it('brings back what the words have left as their answer, in any language', async () => {
    const words = '$answer = "$env:GIVEN and `u" + [char]0x2116';
    expect(await askWindows({ words, given: { GIVEN: '\u043F\u0430\u043F\u043A\u0430 "x" & $(1+1)' }, env })).toBe('\u043F\u0430\u043F\u043A\u0430 "x" & $(1+1) and u\u2116');
  });

  it('without an answer brings back nothing at all, and that is no failure', async () => {
    expect(await askWindows({ words: '$answer = $null', given: {}, env })).toBe('');
  });

  it('that fails halfway brings back no half answer', async () => {
    expect(await askWindows({ words: "$answer = 'half'; Get-Item 'Z:\\nothing\\here'", given: {}, env })).toBeNull();
  });

  it('can be taken back while Windows is still thinking', async () => {
    const taken = new AbortController();
    const asked = askWindows({ words: "Start-Sleep -Seconds 50; $answer = 'late'", given: {}, env, taken: taken.signal });
    taken.abort();
    expect(await asked).toBeNull();
  });
});
