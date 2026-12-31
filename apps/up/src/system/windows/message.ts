import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

const WARNING = 48;
const ABOVE_THE_OTHERS = 4096;

/** Says something to a person who has no console before them. It is over when they have read it. */
export async function showMessage(says: string, env: FullEnv): Promise<void> {
  await askWindows({ words: `[void](New-Object -ComObject WScript.Shell).Popup($env:GRIPTERM_SAYS, 0, 'Gripterm', ${WARNING + ABOVE_THE_OTHERS})`, given: { GRIPTERM_SAYS: says }, env });
}
