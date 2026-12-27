import { exec } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type FullEnv, changed } from '../programs/environment';

const AGAIN_AFTER_MS = 100;
/** The package is half a megabyte. Left to itself npm waits for five minutes. */
const LONGEST_ANSWER_MS = 60_000;

export interface Answer {
  readonly ok: boolean;
  /** What it was asked for. */
  readonly out: string;
  /** All that it said, its complaints too, for the person to read. */
  readonly said: string;
}

/**
 * The npm of the person, asked as in a console, but with an empty memory.
 *
 * What it remembers may be five minutes old: it does not see a version that has just
 * come out, and without the network it hands out an old answer and says that all went
 * well. And it tries again and again for minutes, without a word, when nobody answers.
 */
export class Npm {
  private readonly _env: FullEnv;
  private _memory: string | null = null;

  constructor(env: FullEnv) {
    this._env = env;
  }

  /** The words go through a shell, because npm is a command file on Windows. Nothing may be in them that came from outside unread. */
  public async run(...words: readonly string[]): Promise<Answer> {
    this._memory ??= mkdtempSync(path.join(tmpdir(), 'gripterm-npm-'));
    const env = changed(this._env, { npm_config_cache: this._memory, npm_config_fetch_retries: '0', npm_config_fetch_timeout: `${LONGEST_ANSWER_MS}` });
    // In an empty folder: the settings of a project the person is in would count otherwise.
    const around = { cwd: this._memory, env, windowsHide: true };
    return await new Promise((resolve) => {
      exec(['npm', ...words].join(' '), around, (error, out, complaints) => { resolve({ ok: error === null, out, said: `${out}${complaints}`.trim() }); });
    });
  }

  /** All went well, so nobody has to read what it noted down. */
  public forget(): void {
    try {
      if (this._memory !== null) rmSync(this._memory, { recursive: true, force: true, maxRetries: 3, retryDelay: AGAIN_AFTER_MS });
    } catch {
      // Somebody looks into it at this moment. It lies among the temporary files and hurts nobody.
    }
    this._memory = null;
  }
}
