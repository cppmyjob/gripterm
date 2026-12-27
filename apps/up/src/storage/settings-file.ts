import path from 'node:path';
import { type Settings, USUAL_SETTINGS } from '@gripterm/core';
import { isSettings, shape } from '@gripterm/protocol';
import { readKept, writeWhole } from './whole-file';

const isSet = shape.record<object>({});
/** Any version may have written it: what is missing stands as usual, and what we do not know is no mistake. */
const isKept = (value: unknown): value is Partial<Settings> => isSet(value) && isSettings({ ...USUAL_SETTINGS, ...value });

/** What the person has chosen for the window of this program, on the disk. */
export class SettingsFile {
  private readonly _file: string;
  /** All that the file says, so that a setting of a newer program outlives an older one. */
  private _kept: Partial<Settings> = {};

  constructor(folder: string) {
    this._file = path.join(folder, 'settings.json');
  }

  /** `putAside` is where a file that could not be read lies now; null when there was none. */
  public read(now: number): { readonly settings: Settings; readonly putAside: string | null } {
    const { kept, putAside } = readKept(this._file, isKept, now);
    this._kept = kept ?? {};
    return { settings: { ...USUAL_SETTINGS, ...kept }, putAside };
  }

  public write(settings: Settings): void {
    writeWhole(this._file, `${JSON.stringify({ ...this._kept, ...settings }, null, 2)}\n`);
  }
}
