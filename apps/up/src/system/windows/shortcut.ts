import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

/** The usual way to make a shortcut writes question marks for every letter that is not of the alphabet of this Windows. The Explorer knows them all, but it only changes a shortcut that is there. */
const MAKE = `$folder = if ($env:GRIPTERM_DESKTOP) { $env:GRIPTERM_DESKTOP } else { [Environment]::GetFolderPath('Desktop') }
$answer = Join-Path $folder 'Gripterm.lnk'
if (-not (Test-Path -LiteralPath $answer)) { [IO.File]::WriteAllBytes($answer, @()) }
$link = (New-Object -ComObject Shell.Application).Namespace($folder).ParseName('Gripterm.lnk').GetLink
$link.Path = Join-Path $env:SystemRoot 'System32\\conhost.exe'
$link.Arguments = $env:GRIPTERM_STARTS
$link.WorkingDirectory = $env:GRIPTERM_FOLDER
$link.SetIconLocation($env:GRIPTERM_ICON, 0)
$link.Save($answer)`;

interface Options {
  readonly env: FullEnv;
  /** Where new terminals start. */
  readonly folder: string;
  /** Where this copy of Gripterm lies. */
  readonly program: string;
  readonly say: (line: string) => void;
}

/** Puts Gripterm on the desktop. From there it opens its window and no console beside it. Answers with the code for the system. */
export async function shortcut({ env, folder, program, say }: Options): Promise<number> {
  // This Node and this file are known to work. A command would be looked for again, and a link to Node may lead to another one tomorrow.
  const starts = `--headless "${realpathSync(process.execPath)}" "${path.join(program, 'gripterm.mjs')}" up --no-console`;
  const file = await askWindows({ words: MAKE, given: { GRIPTERM_STARTS: starts, GRIPTERM_FOLDER: folder, GRIPTERM_ICON: path.join(program, 'gripterm.ico') }, env });
  if (file === null) {
    say('Windows did not let Gripterm put a shortcut on the desktop.');
    return 1;
  }
  say(`Gripterm is on your desktop now: ${file}\nIt opens the window without a console. New terminals start in ${folder} unless you say otherwise.`);
  return 0;
}
