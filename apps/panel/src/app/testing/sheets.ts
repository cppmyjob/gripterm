import { TestBed } from '@angular/core/testing';
import { type Settings, USUAL_SETTINGS } from '@gripterm/core';
import type { TextFile } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Shown } from '../desk/shown';
import { Sheets } from '../files/sheets';
import { FolderWork } from '../files/work';
import { Sizes } from '../settings/sizes';
import { textFile } from './files';
import { PretendConnection, deskWith, terminal } from './pretend-connection';

/** Enough for an answer to an answer. */
const TURNS = 20;
export const SAME = { isThere: true, file: null, picture: null };
/** The open files with a pretend program behind them, and no page. One at a time: every test begins its own. */
export let program = new PretendConnection();
export let sheets: Sheets;
export let desk: Desk;

export const look = (open: boolean, markdown: Settings['markdown'] = 'text'): void => { program.say({ kind: 'settings', settings: { ...USUAL_SETTINGS, files: { open, width: 620 }, markdown } }); TestBed.tick(); };
export const settled = async (): Promise<void> => { for (let turn = 0; turn < TURNS; turn += 1) await Promise.resolve(); TestBed.tick(); };
export const isFile = async (file: TextFile): Promise<void> => { program.tell('file', { ...SAME, file }); await settled(); };
export const wasBefore = async (text: string | null): Promise<void> => { program.tell('before', { text }); await settled(); };

/** Opens a file and lets the program answer. */
export async function opened(path: string, text: string, before: string | null = null): Promise<void> {
  sheets.open(path);
  TestBed.tick();
  await isFile(textFile(path, text));
  await wasBefore(before);
}

/** The clock belongs to the test. */
export function beginSheets(): void {
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, FolderWork, Questions, Sheets, Shown, Sizes, { provide: CONNECTION, useValue: program }] });
  sheets = TestBed.inject(Sheets);
  desk = TestBed.inject(Desk);
  look(true);
  program.say(deskWith([terminal(1), terminal(2)]));
  TestBed.tick();
}

export function endSheets(): void {
  TestBed.resetTestingModule();
}
