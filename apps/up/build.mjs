import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { build } from 'esbuild';
import { pack } from './pack.mjs';

const own = JSON.parse(readFileSync('package.json', 'utf8'));
/** Between two releases many builds have the same number. A plus says that something was not committed. */
const commit = execFileSync('git', ['describe', '--always', '--exclude=*', '--dirty=+'], { encoding: 'utf8' }).trim();

/** What is read later stays a file of its own: the first one has to be understood by any Node. */
const later = { name: 'later', setup: ({ onResolve }) => { onResolve({ filter: /^\.\/main$/ }, () => ({ path: './program.mjs', external: true })); } };

/** The file a person starts, the program behind it, and the keeper it starts for every terminal. The page is put beside them by its own builder. */
const { metafile } = await build({
  entryPoints: { gripterm: 'src/bin.ts', program: 'src/main.ts', keeper: 'src/keeper.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  plugins: [later],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // It brings a part for every system beside itself and has to stay where it is.
  external: ['node-pty'],
  define: { GRIPTERM_VERSION: JSON.stringify({ number: own.version, commit }) },
  // Some libraries still ask for their parts in the old way.
  banner: { js: "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);" },
  logLevel: 'warning',
  metafile: true,
});

cpSync('gripterm.ico', 'dist/gripterm.ico');
/** What an agent has as an addition to its program goes along as it is. */
const AGENTS = '../../agents';
rmSync('dist/mods', { recursive: true, force: true });
for (const kind of readdirSync(AGENTS)) if (existsSync(`${AGENTS}/${kind}/mod`)) cpSync(`${AGENTS}/${kind}/mod`, `dist/mods/${kind}`, { recursive: true });
pack({ number: own.version, terminals: own.dependencies['node-pty'], sources: Object.keys(metafile.inputs) });
