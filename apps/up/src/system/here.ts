import { MAC } from './mac';
import type { System } from './system';
import { WINDOWS } from './windows';

/** Every system Gripterm runs on, by the word Node has for it, and the processors for which there are terminals there. */
const KNOWN: Readonly<Record<string, { readonly system: System; readonly name: string; readonly processors: readonly string[] }>> = {
  win32: { system: WINDOWS, name: 'Windows', processors: ['x64'] },
  darwin: { system: MAC, name: 'macOS', processors: ['arm64', 'x64'] },
};

/** The system this program runs on. One it was not made for it takes for Windows, and then `whyNotHere` says why it does not start. */
export const here: System = KNOWN[process.platform]?.system ?? WINDOWS;

/** Why Gripterm does not run on this computer, for the person; null when it does. */
export function whyNotHere(platform: string = process.platform, processor: string = process.arch): string | null {
  const known = KNOWN[platform];
  if (known === undefined) return `Gripterm runs on ${Object.values(KNOWN).map(({ name }) => name).join(' and ')}.`;
  return known.processors.includes(processor) ? null : `Gripterm has no terminals for ${known.name} on this processor (${processor}).`;
}
