import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const LIST = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress';
const LOOK_EVERY_MS = 10;

interface Process {
  readonly ProcessId: number;
  readonly ParentProcessId: number;
  readonly Name: string;
}

async function everybody(): Promise<readonly Process[]> {
  const { stdout } = await promisify(execFile)('powershell.exe', ['-NoProfile', '-Command', LIST], { maxBuffer: 16_777_216, windowsHide: true });
  return JSON.parse(stdout) as Process[];
}

/** Every process this one has started, and those have started. The browser is not one of ours. */
export async function startedBy(pid: number): Promise<readonly number[]> {
  const all = (await everybody()).filter(({ Name }) => Name !== 'msedge.exe');
  const found = new Set([pid]);
  for (let before = 0; before !== found.size;) {
    before = found.size;
    for (const { ProcessId, ParentProcessId } of all) if (found.has(ParentProcessId)) found.add(ProcessId);
  }
  found.delete(pid);
  return [...found];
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
