import { execFile } from 'node:child_process';
import path from 'node:path';

const NPM = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const PACKAGE = path.join(import.meta.dirname, '../apps/up/dist/package');

/** An npm with an empty memory and a folder of its own for the programs it installs, so nothing of the person's is touched. */
export class Npm {
  /** Where its programs lie. On Windows that folder is in the PATH. */
  public readonly programs: string;
  private readonly _env: NodeJS.ProcessEnv;

  constructor(root: string, settings: Readonly<Record<string, string>> = {}) {
    this.programs = path.join(root, 'programs');
    this._env = { ...process.env, npm_config_prefix: this.programs, npm_config_cache: path.join(root, 'cache'), npm_config_update_notifier: 'false', ...settings };
  }

  /** What it said, all of it. Fails when npm does. */
  public async run(...args: readonly string[]): Promise<string> {
    return await new Promise((resolve, reject) => {
      execFile(process.execPath, [NPM, ...args], { cwd: PACKAGE, env: this._env, windowsHide: true }, (error, out, complaints) => {
        if (error === null) resolve(`${out}${complaints}`);
        else reject(new Error(`npm ${args.join(' ')}\n${out}${complaints}`));
      });
    });
  }

  /** Makes the file that is published, and says where it is. */
  public async pack(to: string): Promise<string> {
    const [{ filename }] = JSON.parse(await this.run('pack', '--json', '--pack-destination', to)) as [{ readonly filename: string }];
    return path.join(to, filename);
  }
}
