import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

/**
 * A desktop of Windows that is on no screen. Windows on it are real ones, with everything
 * the system adds to them, and nobody who works at this computer sees them or loses the
 * keyboard to them.
 */
const DESKTOP = String.raw`Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Unseen {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Start { public int size; public string a; public string desktop; public string b; public int c, d, e, f, g, h, i, j; public short k, l; public IntPtr m, n, o, p; }
  [StructLayout(LayoutKind.Sequential)] struct Started { public IntPtr process, thread; public int pid, tid; }
  delegate bool Look(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr CreateDesktop(string name, IntPtr a, IntPtr b, int c, uint rights, IntPtr d);
  [DllImport("user32.dll")] static extern bool SetThreadDesktop(IntPtr desktop);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CreateProcess(string a, StringBuilder command, IntPtr b, IntPtr c, bool d, uint how, IntPtr e, string folder, ref Start start, out Started started);
  [DllImport("kernel32.dll")] static extern uint WaitForSingleObject(IntPtr handle, uint ms);
  [DllImport("kernel32.dll")] static extern bool GetExitCodeProcess(IntPtr process, out int code);
  [DllImport("user32.dll")] static extern bool EnumWindows(Look look, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr what, IntPtr nothing);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int most);

  [StructLayout(LayoutKind.Sequential)] struct Input { public int size, flags; public IntPtr active, focus, capture, menu, move, caret; public int a, b, c, d; }
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint thread, ref Input input);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);

  static IntPtr Open(string name) {
    IntPtr desktop = CreateDesktop(name, IntPtr.Zero, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
    if (desktop == IntPtr.Zero) throw new Win32Exception();
    return desktop;
  }

  public static int Run(string name, string command) {
    Open(name);
    var start = new Start { desktop = "winsta0\\" + name };
    start.size = Marshal.SizeOf(start);
    Started started;
    if (!CreateProcess(null, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref start, out started)) throw new Win32Exception();
    WaitForSingleObject(started.process, 0xFFFFFFFF);
    int code;
    GetExitCodeProcess(started.process, out code);
    return code;
  }

  // Nothing is in front on a desktop without a screen. But each thread knows which window is the active one, and that is the one that would be.
  public static string Active(string name, string of, bool first) {
    var active = new StringBuilder(99);
    var looks = new Thread(() => {
      SetThreadDesktop(Open(name));
      EnumWindows((window, nothing) => {
        var title = new StringBuilder(99);
        GetWindowText(window, title, 99);
        if (!IsWindowVisible(window) || title.ToString() != of) return true;
        // It hears of that a moment later.
        if (first) { SetForegroundWindow(window); Thread.Sleep(500); }
        uint process;
        var input = new Input();
        input.size = Marshal.SizeOf(input);
        GetGUIThreadInfo(GetWindowThreadProcessId(window, out process), ref input);
        GetWindowText(input.active, active, 99);
        return false;
      }, IntPtr.Zero);
    });
    looks.Start();
    looks.Join();
    return active.ToString();
  }

  public static string See(string name, int press) {
    var seen = new StringBuilder();
    // A thread moves to another desktop only as long as it has no window.
    var looks = new Thread(() => {
      SetThreadDesktop(Open(name));
      EnumWindows((window, nothing) => {
        var title = new StringBuilder(99);
        var kind = new StringBuilder(99);
        GetWindowText(window, title, 99);
        GetClassName(window, kind, 99);
        bool asks = kind.ToString() == "#32770";
        if (!IsWindowVisible(window) || !(asks || kind.ToString() == "Chrome_WidgetWin_1")) return true;
        seen.Append(title).Append(IsWindowEnabled(window) ? "" : " (hears nobody)").Append('|');
        if (asks && press > 0) PostMessage(window, 0x111, (IntPtr)press, IntPtr.Zero);
        return true;
      }, IntPtr.Zero);
    });
    looks.Start();
    looks.Join();
    return seen.ToString();
  }
}
'@
`;

const shell = (words: string): readonly string[] => ['-NoProfile', '-NonInteractive', '-Command', `${DESKTOP}${words}`];

/** What has to be started for a command to run on this desktop. It ends with the command, and with its code. */
export const onDesktop = (name: string, command: string): { readonly file: string; readonly args: readonly string[] } => ({ file: 'powershell.exe', args: shell(`exit [Unseen]::Run('${name}', '${command}')`) });

const told = async (words: string): Promise<string> => (await promisify(execFile)('powershell.exe', shell(words), { windowsHide: true })).stdout.trim();

/** The titles of the windows on it, from the top, and a press on a button of the one that asks something. */
export async function see(name: string, press: 'cancel' | 'nothing' | 'ok' = 'nothing'): Promise<readonly string[]> {
  return (await told(`[Unseen]::See('${name}', ${['nothing', 'ok', 'cancel'].indexOf(press)})`)).split('|').filter((title) => title !== '');
}

/** The window that has the keyboard, as the one with this title sees it; empty when it is none of its own. */
export const activeFor = async (name: string, title: string): Promise<string> => await told(`[Unseen]::Active('${name}', '${title}', $false)`);

/**
 * Whether Windows lets a program bring this window to the front just now. Now and then it lets
 * nobody, for minutes. That was seen on a computer the person looked at from another one, and
 * most likely they had put that window aside.
 */
export const mayComeToTheFront = async (name: string, title: string): Promise<boolean> => await told(`[Unseen]::Active('${name}', '${title}', $true)`) === title;
