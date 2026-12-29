import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import { type Started, endTree } from '../system/end-tree';
import { Turns } from './turns';

/** An editor leaves a helper for passwords, and git would wait for it for ever. Another git leaves which repository it works in. */
const LEFT_BEHIND = /^(?:GIT_(?:ASKPASS|COMMON_DIR|DIR|INDEX_FILE|NAMESPACE|OBJECT_DIRECTORY|PAGER|PREFIX|WORK_TREE)|SSH_ASKPASS|VSCODE_GIT_\w+)$/iu;
/**
 * The first: git would otherwise write down what it has seen and lock the repository for
 * that moment, and a command of the agent would fail. The second: nobody sees a question it
 * asks. The third: a copy that is not whole would fetch what is missing by itself.
 */
const ONLY_LOOKS = { GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'none', LC_ALL: 'C.UTF-8' };
/**
 * A repository may name programs that git has to start: not from here. A long path would be
 * left out without a word. And `git diff` writes down what it has seen whatever it is told
 * above.
 */
const ALWAYS = ['core.fsmonitor=false', 'log.showSignature=false', 'core.longpaths=true', 'diff.autoRefreshIndex=false'].flatMap((setting) => ['-c', setting]);
const LONGEST_MS = 20_000;
const SECOND = 1000;
const LONGEST_ANSWER = 67_108_864;
/** Git is a program that has to be started, and four of them at once keep a computer busy enough. */
const AT_ONCE = 4;

/** A setting for one call, by its name and its value. */
export type Setting = readonly [name: string, value: string];

/** What a call is given besides its words. */
interface Given {
  readonly settings?: readonly Setting[];
  /** To be read from its input. */
  readonly text?: string;
}

/** On the command line git takes the first sign of equality for the end of the name, and a repository may put one into it. */
const asWords = (settings: readonly Setting[]): readonly string[] => settings.filter(([name]) => !name.includes('=')).flatMap(([name, value]) => ['-c', `${name}=${value}`]);
/** So all of them stand in the environment too. An old git does not look there. */
function asEnvironment(settings: readonly Setting[], env: FullEnv): FullEnv {
  const before = Number(env.GIT_CONFIG_COUNT ?? 0);
  const each = settings.flatMap(([name, value], place) => [[`GIT_CONFIG_KEY_${before + place}`, name], [`GIT_CONFIG_VALUE_${before + place}`, value]] as const);
  return settings.length === 0 ? env : { ...env, ...Object.fromEntries(each), GIT_CONFIG_COUNT: `${before + settings.length}` };
}

export const gitEnvironment = (env: FullEnv): FullEnv => ({ ...Object.fromEntries(Object.entries(env).filter(([name]) => !LEFT_BEHIND.test(name))), ...ONLY_LOOKS });

interface World {
  /** Where git is on this computer; null when it is not. */
  readonly find: () => Promise<string | null>;
  readonly env: FullEnv;
}

/** One git from its start to its end. */
class Call {
  public readonly answer: Promise<Buffer | NotNow>;
  private readonly _program: ChildProcessWithoutNullStreams;
  private readonly _since: number;
  private readonly _printed: Buffer[] = [];
  private _endedAt: number | null = null;
  private _length = 0;
  private _complaint = '';

  constructor(start: () => ChildProcessWithoutNullStreams, given: string) {
    // The clock first: whoever ends it goes by this time, and nothing that was born before it is ours.
    this._since = Date.now();
    const program = start();
    this._program = program;
    this.answer = new Promise((resolve) => {
      program.once('error', (error) => { resolve({ refused: error.message }); });
      program.once('close', (code) => { resolve(code === 0 ? Buffer.concat(this._printed) : { refused: this._complaint.trim() || 'git has failed and does not say why.' }); });
    });
    program.once('exit', () => { this._endedAt = Date.now(); });
    program.stdout.on('data', (piece: Buffer) => { this._hear(piece); });
    program.stderr.on('data', (piece: Buffer) => { this._complaint += piece.toString(); });
    // It may have failed before it has read anything. That is heard of above.
    program.stdin.on('error', () => undefined).end(given);
  }

  /** Itself and everything it has started. */
  public get started(): Started {
    return { pid: this._program.pid ?? 0, since: this._since, endedAt: this._endedAt };
  }

  private _hear(piece: Buffer): void {
    this._length += piece.length;
    if (this._length <= LONGEST_ANSWER) { this._printed.push(piece); return; }
    this._complaint = 'git has more to say about this folder than can be shown.';
    this._program.kill();
  }
}

/** The git of the person: it knows their keys and their settings. Here it only looks and changes nothing. */
export class Git {
  private readonly _find: World['find'];
  private readonly _env: FullEnv;
  private readonly _longestMs: number;
  private readonly _turns = new Turns(AT_ONCE);

  constructor({ find, env }: World, longestMs = LONGEST_MS) {
    this._find = find;
    this._env = gitEnvironment(env);
    this._longestMs = longestMs;
  }

  /** What git prints about a folder. */
  public async text(folder: string, args: readonly string[], given: Given = {}): Promise<NotNow | string> {
    const printed = await this.bytes(folder, args, given);
    return 'refused' in printed ? printed : printed.toString();
  }

  /** The same for a file: git gives it back as it was, in whatever letters that is. */
  public async bytes(folder: string, args: readonly string[], { settings = [], text = '' }: Given = {}): Promise<Buffer | NotNow> {
    const file = await this._find();
    if (file === null) return { refused: 'git is not on this computer.' };
    return await this._turns.take(async () => {
      const call = new Call(() => spawn(file, [...ALWAYS, ...asWords(settings), ...args], { cwd: folder, env: asEnvironment(settings, this._env), windowsHide: true }), text);
      return await this._inTime(call);
    });
  }

  private async _inTime(call: Call): Promise<Buffer | NotNow> {
    const { promise: late, resolve } = Promise.withResolvers<null>();
    const timer = setTimeout(() => { resolve(null); }, this._longestMs);
    const answer = await Promise.race([call.answer, late]);
    clearTimeout(timer);
    if (answer !== null) return answer;
    await endTree(call.started, this._env);
    return { refused: `git did not answer in ${this._longestMs / SECOND} seconds.` };
  }
}
