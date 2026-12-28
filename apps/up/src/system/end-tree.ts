import type { FullEnv } from '../programs/environment';
import { askWindows } from './windows';

/**
 * Numbers of processes are given again, so a number alone proves nothing: somebody else may
 * have had a parent with the same one. A child was born after its parent, and before that one
 * has ended.
 */
const END = `$time = { param($ms) [DateTimeOffset]::FromUnixTimeMilliseconds([long]$ms).LocalDateTime }
$since = & $time $env:GRIPTERM_SINCE; $until = & $time $env:GRIPTERM_UNTIL
$all = @(Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -ge $since })
$ends = [Collections.Generic.List[object]]::new()
$all | Where-Object { $_.CreationDate -le $until -and ($_.ParentProcessId -eq $env:GRIPTERM_NUMBER -or ($_.ProcessId -eq $env:GRIPTERM_NUMBER -and $env:GRIPTERM_RUNS)) } | ForEach-Object { $ends.Add($_) }
for ($at = 0; $at -lt $ends.Count; $at++) {
  $parent = $ends[$at]
  $all | Where-Object { $_.ParentProcessId -eq $parent.ProcessId -and $_.CreationDate -ge $parent.CreationDate -and $ends.ProcessId -notcontains $_.ProcessId } | ForEach-Object { $ends.Add($_) }
}
$ends | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$answer = $ends.ProcessId -join ' '`;

/** A program this one has started. */
export interface Started {
  readonly pid: number;
  /** By the clock, a moment before it was started. */
  readonly since: number;
  /** When it has ended; null while it runs. What it has started may go on without it. */
  readonly endedAt: number | null;
}

/** Ends a program with everything it has started, and nobody else. Answers with their numbers. */
export async function endTree({ pid, since, endedAt }: Started, env: FullEnv): Promise<readonly number[]> {
  const given = { GRIPTERM_NUMBER: `${pid}`, GRIPTERM_SINCE: `${since}`, GRIPTERM_UNTIL: `${endedAt ?? Date.now()}`, GRIPTERM_RUNS: endedAt === null ? 'yes' : '' };
  const said = await askWindows({ words: END, given, env });
  return (said ?? '').split(' ').filter((number) => number !== '').map(Number);
}
