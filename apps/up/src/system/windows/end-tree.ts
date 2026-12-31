import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

/**
 * A program that was started out of sight has a console of its own, which nobody sees, and
 * whatever it starts is attached to it. So Windows can name them all, also those whose parent
 * has gone already. One with a window instead is found by its parent.
 *
 * Numbers of processes are given again, so a number alone proves nothing: somebody else may
 * have had a parent with the same one. A child was born after its parent, and before that one
 * has ended. Windows writes down when that was by a clock that is some milliseconds beside ours.
 *
 * Whoever is just starting another one leaves it behind, so this looks again until nobody is left.
 */
const END = `$time = { param($ms) [DateTimeOffset]::FromUnixTimeMilliseconds([long]$ms).LocalDateTime }
$beside = [TimeSpan]::FromMilliseconds(20); $since = (& $time $env:GRIPTERM_SINCE) - $beside; $until = (& $time $env:GRIPTERM_UNTIL) + $beside
$console = Add-Type -Namespace Gripterm -Name Console -PassThru -MemberDefinition '[DllImport("kernel32.dll")] public static extern bool FreeConsole(); [DllImport("kernel32.dll")] public static extern bool AttachConsole(uint number); [DllImport("kernel32.dll")] public static extern uint GetConsoleProcessList(uint[] numbers, uint most);'
$known = @{}; $ended = [Collections.Generic.HashSet[int]]::new(); $numbers = New-Object 'uint32[]' 4096; $attached = $null
if (-not $env:GRIPTERM_RUNS) { $known[[int]$env:GRIPTERM_NUMBER] = @($since, $until) }
for ($round = 0; $round -lt 20; $round++) {
  $all = @(Get-CimInstance Win32_Process | Where-Object { $_.CreationDate -ge $since -and $_.Name -ne 'conhost.exe' } | Sort-Object CreationDate)
  $found = [Collections.Generic.List[int]]::new()
  foreach ($one in $all) {
    $id = [int]$one.ProcessId; $parent = $known[[int]$one.ParentProcessId]
    $isRoot = $env:GRIPTERM_RUNS -and $id -eq $env:GRIPTERM_NUMBER
    if ($isRoot -or ($parent -and $one.CreationDate -ge $parent[0] -and (-not $parent[1] -or $one.CreationDate -le $parent[1]))) { if (-not $known[$id]) { $known[$id] = @($one.CreationDate, $null) }; $found.Add($id) }
  }
  foreach ($id in $found) {
    if ($attached -ne $null) { break }
    [void]$console::FreeConsole()
    if ($console::AttachConsole($id)) { $attached = $true }
  }
  if ($attached) {
    $count = $console::GetConsoleProcessList($numbers, $numbers.Length)
    $members = @($numbers[0..([Math]::Max(0, $count - 1))] | Where-Object { $_ -ne 0 -and $_ -ne $PID } | ForEach-Object { [int]$_ })
    if ($members -contains [int]$env:GRIPTERM_OWN) { $attached = $false; [void]$console::FreeConsole() }
    else { foreach ($id in $members) { if (-not $found.Contains($id)) { $found.Add($id) }; if (-not $known[$id]) { $known[$id] = @($since, $null) } } }
  }
  if ($found.Count -eq 0) { break }
  foreach ($id in $found) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; if (-not $known[$id][1]) { $known[$id] = @($known[$id][0], (Get-Date)) }; [void]$ended.Add($id) }
}
[void]$console::FreeConsole()
$answer = $ended -join ' '`;

/** A program this one has started, out of sight. */
export interface Started {
  readonly pid: number;
  /** By the clock, a moment before it was started. */
  readonly since: number;
  /** When it has ended; null while it runs. What it has started may go on without it. */
  readonly endedAt: number | null;
}

/** Ends a program with everything it has started, and nobody else: a console that is ours too is left alone. Answers with their numbers. */
export async function endTree({ pid, since, endedAt }: Started, env: FullEnv, own = process.pid): Promise<readonly number[]> {
  const given = { GRIPTERM_NUMBER: `${pid}`, GRIPTERM_SINCE: `${since}`, GRIPTERM_UNTIL: `${endedAt ?? Date.now()}`, GRIPTERM_RUNS: endedAt === null ? 'yes' : '', GRIPTERM_OWN: `${own}` };
  const said = await askWindows({ words: END, given, env });
  return (said ?? '').split(' ').filter((number) => number !== '').map(Number);
}
