import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import { here } from '../system/here';
import { Turns } from './turns';
import { inWords } from './words';

/** An editor leaves a helper for passwords, and git would wait for it for ever. Another git leaves which repository it works in. */
const LEFT_BEHIND = /^(?:GIT_(?:ASKPASS|COMMON_DIR|DIR|INDEX_FILE|NAMESPACE|OBJECT_DIRECTORY|PAGER|PREFIX|WORK_TREE)|SSH_ASKPASS|VSCODE_GIT_\w+)$/iu;
/** Nobody sees a question it asks in a console, and its words are to be read here. */
const OUT_OF_SIGHT = { GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C.UTF-8' };
/**
 * The first: git would otherwise write down what it has seen and lock the repository for
 * that moment, and a command of the agent would fail. The second: a copy that is not whole
 * would fetch what is missing by itself.
 */
const ONLY_LOOKS = { GIT_OPTIONAL_LOCKS: '0', GIT_ALLOW_PROTOCOL: 'none' };
/**
 * A repository may name programs that git has to start: not from here. A long path would be
 * left out without a word. And `git diff` writes down what it has seen whatever it is told
 * above.
 */
const ALWAYS = ['core.fsmonitor=false', 'log.showSignature=false', 'core.longpaths=true', 'diff.autoRefreshIndex=false'].flatMap((setting) => ['-c', setting]);
const LONGEST_MS = 20_000;
/** When git is over, what it has said last is read by then. */
const A_MOMENT_MS = 1000;
const SECOND = 1000;
const LONGEST_ANSWER = 67_108_864;
/** Git is a program that has to be started, and four of them at once keep a computer busy enough. */
const AT_ONCE = 4;

/** Nobody sees it, and it can be ended with all it has started. */
const IN_ITS_GROUP = { windowsHide: true, detached: here.ownGroup };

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

/** In Windows git tidies up inside of the command and not after it, and a person would wait for that. */
export const NO_TIDYING: readonly Setting[] = [['maintenance.auto', 'false'], ['gc.auto', '0']];

/** For a git that does something. */
export const goingEnvironment = (env: FullEnv): FullEnv => ({ ...Object.fromEntries(Object.entries(env).filter(([name]) => !LEFT_BEHIND.test(name))), ...OUT_OF_SIGHT });
export const gitEnvironment = (env: FullEnv): FullEnv => ({ ...goingEnvironment(env), ...ONLY_LOOKS });

/** How something is done that is more than a look. */
interface Going {
  readonly env: FullEnv;
  readonly settings?: readonly Setting[];
  /** Every piece of what git says, while it says it. */
  readonly hears?: (piece: string) => void;
  /** Nobody wants it any more. */
  readonly stop?: AbortSignal;
}
const NO_GIT: NotNow = { refused: here.says.noGit };
export const STOPPED: NotNow = { refused: 'It was stopped.' };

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

  constructor(start: () => ChildProcessWithoutNullStreams, given: string, hears: (piece: string) => void = (): void => undefined) {
    // The clock first: whoever ends it goes by this time, and nothing that was born before it is ours.
    this._since = Date.now();
    const program = start();
    this._program = program;
    this.answer = new Promise((resolve) => {
      const settle = (code: number | null): void => { resolve(code === 0 ? Buffer.concat(this._printed) : { refused: this._complaint.trim() || 'git has failed and does not say why.' }); };
      program.once('error', (error) => { resolve({ refused: error.message }); });
      program.once('close', settle);
      program.once('exit', (code) => {
        this._endedAt = Date.now();
        // A hook may leave somebody behind who holds the outputs for as long as they live. Git itself is over.
        const later = setTimeout(() => { setImmediate(settle, code); }, A_MOMENT_MS);
        program.once('close', () => { clearTimeout(later); });
      });
    });
    program.stdout.on('data', (piece: Buffer) => { this._hear(piece); });
    program.stderr.on('data', (piece: Buffer) => { this._complaint += piece.toString(); });
    for (const output of [program.stdout, program.stderr]) output.on('data', (piece: Buffer) => { hears(piece.toString()); });
    // It may have failed before it has read anything. That is heard of above.
    program.stdin.on('error', () => undefined).end(given);
  }

  /** Ends it with everything it has started. */
  public async end(env: FullEnv): Promise<void> {
    await here.endTree({ pid: this._program.pid ?? 0, since: this._since, endedAt: this._endedAt }, env);
    // Not everywhere may somebody look who has started whom. Then at least git itself goes.
    this._program.kill();
  }

  private _hear(piece: Buffer): void {
    this._length += piece.length;
    if (this._length <= LONGEST_ANSWER) { this._printed.push(piece); return; }
    this._complaint = 'git has more to say about this folder than can be shown.';
    this._program.kill();
  }
}

/** The git of the person: it knows their keys and their settings. Here it only looks and changes nothing, unless they have pressed a button for more. */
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
    if (file === null) return NO_GIT;
    return await this._turns.take(async () => {
      const call = new Call(() => spawn(file, [...ALWAYS, ...asWords(settings), ...args], { cwd: folder, env: asEnvironment(settings, this._env), ...IN_ITS_GROUP }), text);
      return await this._inTime(call);
    });
  }

  /** Does something: it may go to a server and change files. It takes as long as it takes, and nobody waits for a turn. */
  public async go(folder: string, args: readonly string[], { env, settings = [], hears, stop }: Going): Promise<NotNow | string> {
    const file = await this._find();
    if (file === null) return NO_GIT;
    // It may have been stopped between two commands.
    if (stop?.aborted === true) return STOPPED;
    const { promise: stopped, resolve } = Promise.withResolvers<null>();
    stop?.addEventListener('abort', () => { resolve(null); }, { once: true });
    const said: string[] = [];
    const call = new Call(() => spawn(file, [...asWords(settings), ...args], { cwd: folder, env, ...IN_ITS_GROUP }), '', (piece) => { said.push(piece); hears?.(piece); });
    const answer = await Promise.race([call.answer, stopped]);
    // A hook may tell why it refuses on the output git keeps for its answers.
    if (answer !== null) return 'refused' in answer ? { refused: inWords(said.join('')) || answer.refused } : answer.toString();
    await call.end(this._env);
    return STOPPED;
  }

  private async _inTime(call: Call): Promise<Buffer | NotNow> {
    const { promise: late, resolve } = Promise.withResolvers<null>();
    const timer = setTimeout(() => { resolve(null); }, this._longestMs);
    const answer = await Promise.race([call.answer, late]);
    clearTimeout(timer);
    if (answer !== null) return answer;
    await call.end(this._env);
    return { refused: `git did not answer in ${this._longestMs / SECOND} seconds.` };
  }
}
