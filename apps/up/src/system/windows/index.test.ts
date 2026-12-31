import { expect, it } from 'vitest';
import { WINDOWS } from '.';

it('what makes a file a program is what the person has set, or the usual', () => {
  expect([WINDOWS.endings({ PathExt: '.EXE;;.PY' }), WINDOWS.endings({})]).toStrictEqual([['.EXE', '.PY'], ['.COM', '.EXE', '.BAT', '.CMD']]);
});

it('one folder is one meeting point, in whatever case its name is written', () => {
  expect(WINDOWS.meetingPoint('C:\\Data')).toBe(WINDOWS.meetingPoint('c:\\data'));
  expect(WINDOWS.meetingPoint('C:\\Data')).not.toBe(WINDOWS.meetingPoint('C:\\Other'));
});
