import { execFile } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const NPM = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const PACKAGE = path.join(import.meta.dirname, '../apps/up/dist/package');

/** An npm with an empty memory and a folder of its own for the programs it installs, so nothing of the person's is touched. */
export class Npm {
  /** Where its programs lie. On Windows that folder is in the PATH. */
  public readonly programs: string;
  /** Whoever starts the real npm with this gets the same one. */
  public readonly env: Readonly<Record<string, string>>;
  private readonly _root: string;

  constructor(root: string, settings: Readonly<Record<string, string>> = {}) {
    this._root = root;
    this.programs = path.join(root, 'programs');
    this.env = { npm_config_prefix: this.programs, npm_config_cache: path.join(root, 'cache'), npm_config_update_notifier: 'false', ...settings };
  }

  /** What it said, all of it. Fails when npm does. */
  public async run(...args: readonly string[]): Promise<string> {
    return await new Promise((resolve, reject) => {
      execFile(process.execPath, [NPM, ...args], { cwd: this._root, env: { ...process.env, ...this.env }, windowsHide: true }, (error, out, complaints) => {
        if (error === null) resolve(`${out}${complaints}`);
        else reject(new Error(`npm ${args.join(' ')}\n${out}${complaints}`));
      });
    });
  }

  /** Makes the file that is published, and says where it is. With a number it is the same program under another version. */
  public async pack(version?: string): Promise<string> {
    const [{ filename }] = JSON.parse(await this.run('pack', version === undefined ? PACKAGE : this._another(version), '--json', '--pack-destination', this._root)) as [{ readonly filename: string }];
    return path.join(this._root, filename);
  }

  private _another(version: string): string {
    const folder = path.join(this._root, `made-${version}`);
    cpSync(PACKAGE, folder, { recursive: true });
    const rewrite = (file: string, number: RegExp): void => {
      const name = path.join(folder, file);
      const text = readFileSync(name, 'utf8');
      if (!number.test(text)) throw new Error(`${file} does not name its version.`);
      writeFileSync(name, text.replace(number, (_all, before: string) => `${before}"${version}"`));
    };
    rewrite('package.json', /("version": )"[\d.]+"/u);
    rewrite('program.mjs', /(number: )"[\d.]+"/u);
    return folder;
  }
}
