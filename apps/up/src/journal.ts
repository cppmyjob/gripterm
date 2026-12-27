import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs';
import path from 'node:path';

const LONGEST = 1_048_576;

/**
 * What happened and when, for the day somebody asks why.
 *
 * Starts, stops and states. Never what is on a screen and never what was typed:
 * that belongs to the person.
 */
export class Journal {
  private readonly _folder: string;
  private readonly _file: string;

  constructor(folder: string) {
    this._folder = folder;
    this._file = path.join(folder, 'log.txt');
  }

  public write(what: string): void {
    try {
      mkdirSync(this._folder, { recursive: true });
      if (existsSync(this._file) && statSync(this._file).size > LONGEST) renameSync(this._file, path.join(this._folder, 'log.old.txt'));
      appendFileSync(this._file, `${new Date().toISOString()} ${what.replace(/\s+/gu, ' ')}\n`);
    } catch {
      // A full disk is a reason to lose a line, not to lose the agents.
    }
  }
}
