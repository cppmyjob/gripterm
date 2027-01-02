import { chmodSync, cpSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const TO = 'dist/package';
const BUILT = ['gripterm.mjs', 'program.mjs', 'keeper.mjs', 'gripterm.ico', 'page', 'mods'];
/** What the library of terminals needs on each system, as it was built for it. */
const PARTS = {
  'prebuilds/win32-x64': ['conpty.node', 'conpty_console_list.node'],
  'prebuilds/darwin-arm64': ['pty.node', 'spawn-helper'],
  'prebuilds/darwin-x64': ['pty.node', 'spawn-helper'],
};
/** Every program in a terminal of a Mac is started by it, and the library comes without the right to run it. */
const HELPER = 'spawn-helper';
/** Two parts of xterm.js come without the words of their licence. They are those of the library itself. */
const XTERM_LICENCE = '../panel/node_modules/@xterm/xterm/LICENSE';
/** Those who have drawn the icons of the files. They come from no package. */
const ICONS_LICENCE = '../panel/src/app/files/seti.LICENSE.txt';
const BETWEEN = `\n${'-'.repeat(80)}\n\n`;

const manifest = ({ number, terminals }) => ({
  name: 'gripterm',
  version: number,
  description: 'One window for many coding agents',
  // npm lets only this repository publish it, and compares the address letter by letter.
  repository: { type: 'git', url: 'git+https://github.com/cppmyjob/gripterm.git' },
  license: 'UNLICENSED',
  type: 'module',
  bin: { gripterm: 'gripterm.mjs' },
  engines: { node: '>=22' },
  os: ['win32', 'darwin'],
  // The second one is for a Mac. On a Windows with it Gripterm says that it has no terminals there.
  cpu: ['x64', 'arm64'],
  dependencies: { 'node-pty': terminals },
  bundleDependencies: ['node-pty'],
});

const write = (name, content) => { writeFileSync(path.join(TO, name), content); };
const json = (value) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * The library of terminals goes inside, and only what our systems need of it. As an
 * ordinary dependency it would fetch parts for every system and run a script while it
 * is being installed, and npm asks about such scripts.
 */
function putTerminals(from) {
  const to = path.join(TO, 'node_modules/node-pty');
  const { name, version, license, main } = JSON.parse(readFileSync(path.join(from, 'package.json'), 'utf8'));
  cpSync(path.join(from, 'LICENSE'), path.join(to, 'LICENSE'));
  cpSync(path.join(from, 'lib'), path.join(to, 'lib'), { recursive: true, filter: (file) => !/\.(?:test\.js|map)$/u.test(file) });
  // Beside them lie a console for those who bring their own, and a library of somebody else for a Windows before 2019.
  for (const [folder, parts] of Object.entries(PARTS)) {
    for (const part of parts) cpSync(path.join(from, folder, part), path.join(to, folder, part));
    if (parts.includes(HELPER)) chmodSync(path.join(to, folder, HELPER), 0o755);
  }
  writeFileSync(path.join(to, 'package.json'), json({ name, version, license, main }));
}

/** Every library that went into the program, with the words its licence wants to be kept. The page has a list of its own. */
function licences(sources) {
  const folders = new Set(sources.map((file) => /^.*node_modules\/(?:@[^/]+\/)?[^/]+/u.exec(file)?.[0]).filter((folder) => folder !== undefined));
  return [...folders].map((folder) => {
    const { name, version, license } = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8'));
    const own = path.join(folder, 'LICENSE');
    return `${name} ${version}, ${license}\n\n${readFileSync(existsSync(own) || !name.startsWith('@xterm/') ? own : XTERM_LICENCE, 'utf8').trim()}\n`;
  }).join(BETWEEN);
}

/**
 * The folder that npm publishes, whole and with nothing to fetch.
 *
 * It lies apart from the program itself: a window that runs holds the files of the
 * library of terminals, and nobody could build the program again beside it.
 */
export function pack({ number, terminals, sources }) {
  rmSync(TO, { recursive: true, force: true });
  for (const name of BUILT) cpSync(path.join('dist', name), path.join(TO, name), { recursive: true });
  cpSync('README.md', path.join(TO, 'README.md'));
  const library = createRequire(import.meta.url).resolve('node-pty/package.json');
  putTerminals(path.dirname(library));
  write('LICENSES.txt', [licences([...sources, library.replaceAll('\\', '/')]), readFileSync(ICONS_LICENCE, 'utf8')].join(BETWEEN));
  write('package.json', json(manifest({ number, terminals })));
}
