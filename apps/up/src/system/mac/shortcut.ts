import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Shortcut } from '../system';

/** Homebrew puts every version of Node into a folder of its own and takes the old one away. These lead to the one that is there. */
const LINKS = ['/opt/homebrew/bin/node', '/usr/local/bin/node'];
const NAME = 'Gripterm.app';
/** Everybody may start it, and only the person may change it. */
const A_PROGRAM = 0o755;

const inXml = (text: string): string => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const PLIST = (keys: Readonly<Record<string, string>>): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${Object.entries(keys).map(([key, value]) => `  <key>${key}</key><string>${inXml(value)}</string>`).join('\n')}
  <key>LSUIElement</key><true/>
  <key>LSRequiresNativeExecution</key><true/>
</dict></plist>
`;
const ABOUT = { CFBundleName: 'Gripterm', CFBundleIdentifier: 'io.github.cppmyjob.gripterm', CFBundleExecutable: 'gripterm', CFBundlePackageType: 'APPL', CFBundleIconFile: 'gripterm' };

/** In an icon of Windows every picture has sixteen bytes that tell of it, behind six of the icon. */
const HEAD = 6;
const ROW = 16;
const WHERE = { count: 4, size: 8, place: 12 };
/** The largest one, of 256 points, is a picture of its own, and a Mac takes the same one under this name. */
const PNG = Buffer.from('\u0089PNG', 'latin1');
const OF_256 = 'ic08';
const NAME_AND_LENGTH = 8;

/** The icon of Gripterm as a Mac wants to have it; null when there is no such picture in it. */
export function asMacIcon(icon: Buffer): Buffer | null {
  const pictures = Array.from({ length: icon.readUInt16LE(WHERE.count) }, (_, number) => HEAD + number * ROW).map((row) => {
    const from = icon.readUInt32LE(row + WHERE.place);
    return icon.subarray(from, from + icon.readUInt32LE(row + WHERE.size));
  });
  const picture = pictures.find((one) => one.subarray(0, PNG.length).equals(PNG));
  if (picture === undefined) return null;
  const headed = (name: string, content: Buffer): Buffer => { const head = Buffer.alloc(NAME_AND_LENGTH); head.write(name, 'latin1'); head.writeUInt32BE(content.length + NAME_AND_LENGTH, name.length); return Buffer.concat([head, content]); };
  return headed('icns', headed(OF_256, picture));
}

/** For the shell: whatever stands in it, it is one word. */
const asOne = (word: string): string => `'${word.replaceAll("'", String.raw`'\''`)}'`;

/** The program is let go at once, or a second click would not reach it. When Node or Gripterm has gone somewhere else the person hears that. */
const START = (node: string, program: string, folder: string): string => `#!/bin/sh
cd ${asOne(folder)} 2>/dev/null || cd "$HOME"
if [ ! -x ${asOne(node)} ] || [ ! -f ${asOne(program)} ]; then
  exec /usr/bin/osascript -e 'display alert "Gripterm" message "Gripterm or Node is not where it was. Open a terminal and type: gripterm shortcut"'
fi
GRIPTERM_FROM_THE_DESKTOP=yes nohup ${asOne(node)} ${asOne(program)} up --no-console > /dev/null 2>&1 &
`;

/** Puts Gripterm among the programs of the person. From there it opens its window and no console beside it. Answers with the code for the system. */
export async function shortcut({ env, folder, program, say }: Shortcut, exists: (file: string) => boolean = existsSync): Promise<number> {
  const file = path.posix.join(env.HOME ?? '/', 'Applications', NAME);
  const inside = path.posix.join(file, 'Contents');
  const node = LINKS.find((link) => exists(link)) ?? process.execPath;
  try {
    for (const one of ['MacOS', 'Resources']) await mkdir(path.join(inside, one), { recursive: true });
    const icon = await readFile(path.join(program, 'gripterm.ico')).then(asMacIcon, () => null);
    if (icon !== null) await writeFile(path.join(inside, 'Resources/gripterm.icns'), icon);
    await writeFile(path.join(inside, 'Info.plist'), PLIST(ABOUT));
    await writeFile(path.join(inside, 'MacOS/gripterm'), START(node, path.posix.join(program, 'gripterm.mjs'), folder));
    await chmod(path.join(inside, 'MacOS/gripterm'), A_PROGRAM);
  } catch (error) {
    say(`macOS did not let Gripterm put itself among your programs: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
  say(`Gripterm is among your programs now: ${file}\nIt opens the window without a console. New terminals start in ${folder} unless you say otherwise.`);
  return 0;
}
