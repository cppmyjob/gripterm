import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

/** The usual ways of Node put a folder in the place of a file without a word. This one, without the sign to replace, moves nothing to a name that is taken, whoever took it a moment ago. */
const MOVE = `Add-Type -Namespace Gripterm -Name Files -MemberDefinition '[DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)] public static extern bool MoveFileExW(string from, string to, uint how);'
$done = [Gripterm.Files]::MoveFileExW($env:GRIPTERM_FROM, $env:GRIPTERM_TO, 0)
$answer = if ($done) { 'done' } else { "$([Runtime.InteropServices.Marshal]::GetLastWin32Error())" }`;

/** By the numbers Windows gives to its reasons. */
const REASONS: Readonly<Record<string, string>> = {
  2: 'It is not there any more.', 3: 'It is not there any more.',
  5: 'Windows does not let anybody here change this name. A program may hold it.', 32: 'Another program holds it. Try again in a moment.',
  80: 'This name is taken.', 183: 'This name is taken.',
  // The first of these is said of any name it cannot have, and all but a too long one are not even asked for.
  123: 'This name is too long for Windows, or has a sign in it that no name can have.', 206: 'This name is too long for Windows.',
};

/** Beyond the usual length a path has to say that it is written as it is meant. */
const LONGEST = 247;
const asMeant = (file: string): string => (file.length > LONGEST ? `\\\\?\\${file}` : file);

/** Gives a file or a folder another path, and writes over nothing. Null when it is done. */
export async function moveTo(from: string, to: string, env: FullEnv): Promise<NotNow | null> {
  const said = await askWindows({ words: MOVE, given: { GRIPTERM_FROM: asMeant(from), GRIPTERM_TO: asMeant(to) }, env });
  return said === 'done' ? null : { refused: REASONS[said ?? ''] ?? `Windows did not do it, for a reason with the number ${said ?? 'nobody knows'}.` };
}
