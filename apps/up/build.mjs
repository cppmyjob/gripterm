import { build } from 'esbuild';

/** Two programs: the one a person starts, and the keeper it starts for every terminal. The page is put beside them by its own builder. */
await build({
  entryPoints: { gripterm: 'src/bin.ts', keeper: 'src/keeper.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  // It brings a part for every system beside itself and has to stay where it is.
  external: ['node-pty'],
  // Some libraries still ask for their parts in the old way.
  banner: { js: "import { createRequire } from 'node:module';\nconst require = createRequire(import.meta.url);" },
  logLevel: 'warning',
});
