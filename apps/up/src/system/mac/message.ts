import type { FullEnv } from '../../programs/environment';
import { askMac } from './ask-mac';

/** A window of a program without a place in the Dock, before all others. */
const BEFORE_ALL = "ObjC.import('AppKit'); const app = $.NSApplication.sharedApplication; app.setActivationPolicy($.NSApplicationActivationPolicyAccessory); const comes = () => { app.activateIgnoringOtherApps(true); };";
export const withWindow = (words: string): string => `${BEFORE_ALL} ${words}`;

/** Says something to a person who has no console before them. It is over when they have read it. */
export async function showMessage(says: string, env: FullEnv): Promise<void> {
  await askMac({ words: withWindow("const box = $.NSAlert.alloc.init; box.messageText = 'Gripterm'; box.informativeText = given('GRIPTERM_SAYS'); comes(); box.runModal; return '';"), given: { GRIPTERM_SAYS: says }, env });
}
