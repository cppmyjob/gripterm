import { askMac } from './ask-mac';

/** The newer calls of the system are only a wish when a program behind the others makes them. These old ones name a program by its number, and the system follows. */
const TO_FRONT = `ObjC.import('AppKit');
ObjC.bindFunction('GetProcessForPID', ['int', ['int', 'void *']]);
ObjC.bindFunction('SetFrontProcessWithOptions', ['int', ['void *', 'unsigned int']]);
const pid = Number(given('GRIPTERM_PID').js);
const its = $.NSMutableData.dataWithLength(8);
$.GetProcessForPID(pid, its.mutableBytes);
$.SetFrontProcessWithOptions(its.mutableBytes, 1);
for (let look = 0; look < 10; look += 1) {
  delay(0.1);
  if ($.NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier === pid) return 'yes';
}
return '';`;

/** Brings the window of a program before all others. What the system answers to that is not to be relied on, so it looks whether that program is in front now. */
export const toFront = async (pid: number): Promise<boolean> => await askMac({ words: TO_FRONT, given: { GRIPTERM_PID: String(pid) }, env: {} }) === 'yes';
