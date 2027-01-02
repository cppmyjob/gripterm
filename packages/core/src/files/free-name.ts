import { isSameName, plain } from '../board/workflow';

/** These mean a device to some systems, whatever stands behind them. */
const DEVICES = /^(?:aux|con|nul|prn|com\d|lpt\d)$/u;
/** What somebody has named, as far as that is a name for a file, and like none that is taken. `usual` is for a name with nothing in it. */
export function freeName(name: string, { taken, usual }: { readonly taken: readonly string[]; readonly usual: string }): string {
  const words = plain(name).replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, '-').replaceAll(/^-|-$/gu, '');
  const root = words === '' || DEVICES.test(words) ? `${usual}${words === '' ? '' : `-${words}`}` : words;
  for (let more = 1; ; more += 1) {
    const free = more === 1 ? root : `${root}-${more}`;
    if (!taken.some((one) => isSameName(one, free))) return free;
  }
}
