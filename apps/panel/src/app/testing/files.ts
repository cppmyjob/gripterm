import type { RecentFile, TextFile, WorkFolder } from '@gripterm/protocol';

/** The made-up shop, as it lies on the disk of somebody who does not exist. */
export const SHOP = 'C:\\work\\shop';
export const at = (way: string): string => `${SHOP}\\${way.replaceAll('/', '\\')}`;

export const recent = (way: string, over: Partial<RecentFile> = {}): RecentFile => ({ path: at(way), agoMs: 120_000, mark: null, lines: null, boxes: null, ...over });
export const folder = (over: Partial<WorkFolder> = {}): WorkFolder => ({ path: SHOP, why: 'own', keeper: 'git', head: '1a2b', changed: [], changedInAll: 0, history: null, tool: null, trouble: null, ...over });
export const textFile = (path: string, text: string, over: Partial<TextFile> = {}): TextFile => ({ path, text, stamp: `stamp of ${text}`, letters: { name: 'utf-8', marked: false }, guessed: false, locked: null, ...over });
