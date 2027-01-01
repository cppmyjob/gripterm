import { execSync, spawn } from 'node:child_process';
import { existsSync, globSync } from 'node:fs';
import path from 'node:path';
import { PAGE, PARTS } from './map.ts';
import { ROOT } from './memory.ts';

/** Git tells its hooks where the repository is. Tools started from a hook must not inherit that. */
export const CLEAN_ENV: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

/**
 * Installs a copy of a commit: only from what is already on this computer, and
 * no library runs a script. The libraries of that commit were checked when they
 * were installed in the working folder, so the list is not checked again: that
 * would need the network.
 */
export function install(folder: string): void {
  execSync('pnpm install --offline --frozen-lockfile --ignore-scripts --config.trust-lockfile=true --reporter=silent', { cwd: folder, env: CLEAN_ENV, stdio: 'pipe', windowsHide: true });
}

const VITEST = 'node_modules/vitest/vitest.mjs';
const ANGULAR = '../../node_modules/@angular/cli/bin/ng.js';

export interface Run {
  readonly folder: string;
  readonly args: readonly string[];
}

/** Every test but those of the page: the page needs the Angular compiler. */
export const plainTests = (...args: readonly string[]): Run => ({ folder: '.', args: [VITEST, ...args] });
export const pageTests = (...args: readonly string[]): Run => ({ folder: PAGE, args: [ANGULAR, 'test', '--no-watch', ...args] });

export const pageBuild: Run = { folder: PAGE, args: [ANGULAR, 'build'] };

/** The page asks for its tests by their path from its own `src` folder. */
export const includePage = (files: readonly string[]): readonly string[] => files.flatMap((file) => ['--include', file.slice(`${PAGE}/src/`.length)]);

/** Runs a tool of the repository and answers with what it complained about, or null. */
export async function complaintsOf({ folder, args }: Run, root = ROOT): Promise<string | null> {
  return await new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: path.join(root, folder), env: CLEAN_ENV, windowsHide: true });
    let text = '';
    child.stdout.on('data', (piece: Buffer) => { text += piece.toString(); });
    child.stderr.on('data', (piece: Buffer) => { text += piece.toString(); });
    child.on('close', (code) => { resolve(code === 0 ? null : text.trim()); });
  });
}

const MS_IN_SECOND = 1000;

async function listed(...runs: readonly Run[]): Promise<readonly string[]> {
  const answers = await Promise.all(runs.map(async (run) => await complaintsOf(run)));
  return answers.filter((answer) => answer !== null);
}

const tool = (script: string, ...args: readonly string[]): Run => ({ folder: '.', args: [`node_modules/${script}`, ...args] });

/**
 * One run over all parts, and each of them anew: the compiler would skip a part whose own files are
 * as before, and does not see that another part it uses is another one now. The page has templates,
 * and only Angular reads those.
 */
export async function types(): Promise<readonly string[]> {
  const projects = [...Object.values(PARTS).map((part) => part.folder).filter((folder) => folder !== PAGE), '.'].filter((folder) => existsSync(path.join(ROOT, folder, 'tsconfig.json')));
  return await listed(tool('typescript/bin/tsc', '-b', '--force', ...projects), tool('@angular/compiler-cli/bundles/src/bin/ngc.js', '-p', PAGE, '--noEmit'));
}

/** It keeps the types of all parts in mind, and that is more than Node gives a program on a computer with less than 16 GB, a Mac at GitHub for example. */
const ROOM_FOR_ALL_TYPES = '--max-old-space-size=4096';

export async function lint(): Promise<readonly string[]> {
  const { folder, args } = tool('eslint/bin/eslint.js', '.', '--max-warnings', '0', '--cache', '--cache-location', '.harness/eslint');
  return await listed({ folder, args: [ROOM_FOR_ALL_TYPES, ...args] });
}

export async function tests(): Promise<readonly string[]> {
  const page = globSync(`${PAGE}/src/**/*.test.ts`, { cwd: ROOT }).length > 0 ? [pageTests('--coverage')] : [];
  return await listed(plainTests('run', '--coverage', '--passWithNoTests'), ...page);
}

/** Files, exports and libraries nobody uses. */
export async function deadCode(): Promise<readonly string[]> {
  return await listed(tool('knip/bin/knip.js', '--no-progress'));
}

/** Runs one check and says how it went and how long it took. */
export async function timed(name: string, work: () => Promise<readonly string[]>): Promise<readonly string[]> {
  const from = Date.now();
  const complaints = await work();
  process.stderr.write(`  ${complaints.length === 0 ? 'ok ' : 'NO '} ${name} (${((Date.now() - from) / MS_IN_SECOND).toFixed(1)} s)\n`);
  return complaints;
}
