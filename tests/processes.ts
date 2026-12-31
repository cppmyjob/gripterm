import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ON_A_MAC } from './this-system.ts';

const LIST = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,@{n="Born";e={$_.CreationDate.Ticks}} | ConvertTo-Json -Compress';
const LOOK_EVERY_MS = 10;
const BROWSER = 'msedge.exe';

interface Process {
  readonly ProcessId: number;
  readonly ParentProcessId: number;
  readonly Name: string;
  /** Null for the system itself. */
  readonly Born: number | null;
}

/** The same on a Mac, where a program is as old as its second. */
async function everybodyOnAMac(): Promise<readonly Process[]> {
  const { stdout } = await promisify(execFile)('/bin/ps', ['-axo', 'pid=,ppid=,lstart=,comm='], { env: { LC_ALL: 'C' }, maxBuffer: 16_777_216 });
  return stdout.split('\n').flatMap((row) => {
    const [, pid, parent, born = '', name = ''] = /^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+ [\d:]+ \d{4}) (.*)$/u.exec(row) ?? [];
    return pid === undefined ? [] : [{ ProcessId: Number(pid), ParentProcessId: Number(parent), Name: /Google Chrome|Microsoft Edge/u.test(name) ? BROWSER : name, Born: Date.parse(born) }];
  });
}

async function everybody(): Promise<readonly Process[]> {
  if (ON_A_MAC) return await everybodyOnAMac();
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command', LIST], { maxBuffer: 16_777_216, windowsHide: true });
  return JSON.parse(stdout) as Process[];
}

/** Every process this one has started, and those have started. The browser is not one of ours. */
export async function startedBy(pid: number): Promise<readonly number[]> {
  const all = (await everybody()).filter(({ Name }) => Name !== BROWSER);
  const found = new Map([[pid, all.find(({ ProcessId }) => ProcessId === pid)?.Born ?? 0]]);
  for (let before = 0; before !== found.size;) {
    before = found.size;
    for (const { ProcessId, ParentProcessId, Born } of all) {
      const parent = found.get(ParentProcessId);
      // Numbers are given again: somebody older only had a parent with the same one.
      if (parent !== undefined && Born !== null && Born >= parent) found.set(ProcessId, Born);
    }
  }
  found.delete(pid);
  return [...found.keys()];
}

function alive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** How long it took until none of them was left, or null when somebody still is. */
export async function goneAfter(pids: readonly number[], since: number, withinMs: number): Promise<number | null> {
  while (Date.now() - since < withinMs) {
    if (!pids.some(alive)) return Date.now() - since;
    await new Promise((resolve) => { setTimeout(resolve, LOOK_EVERY_MS); });
  }
  return null;
}
