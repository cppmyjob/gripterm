import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

/**
 * Windows lets nobody take the place in front but a program the person has just started. So
 * the one they have started the second brings the window of the first there. Where that is
 * not enough either its button on the taskbar calls them.
 */
const TO_FRONT = String.raw`Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class Front {
  const int RESTORE = 9, LOOKS = 20, BETWEEN_MS = 50;
  const uint TASKBAR = 2, UNTIL_IT_IS_IN_FRONT = 12, TIMES = 5;
  delegate bool Look(IntPtr window, IntPtr nothing);
  [StructLayout(LayoutKind.Sequential)] struct Flash { public uint size; public IntPtr window; public uint how, times, ms; }
  [DllImport("user32.dll")] static extern bool EnumWindows(Look look, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr window, int how);
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool FlashWindowEx(ref Flash flash);

  public static string Bring(uint program) {
    IntPtr its = IntPtr.Zero;
    EnumWindows((window, nothing) => {
      uint process;
      var kind = new StringBuilder(99);
      GetWindowThreadProcessId(window, out process);
      GetClassName(window, kind, 99);
      if (process != program || !IsWindowVisible(window) || kind.ToString() != "Chrome_WidgetWin_1") return true;
      its = window;
      return false;
    }, IntPtr.Zero);
    if (its == IntPtr.Zero) return "";
    if (IsIconic(its)) ShowWindow(its, RESTORE);
    SetForegroundWindow(its);
    for (int look = 0; look < LOOKS; look++) {
      if (GetForegroundWindow() == its) return "yes";
      Thread.Sleep(BETWEEN_MS);
    }
    var flash = new Flash { window = its, how = TASKBAR | UNTIL_IT_IS_IN_FRONT, times = TIMES };
    flash.size = (uint)Marshal.SizeOf(flash);
    FlashWindowEx(ref flash);
    return "";
  }
}
'@
$answer = [Front]::Bring([uint32]$env:GRIPTERM_PID)`;

/** Brings the window this program draws before all others, and says whether it stands there now. */
export const toFront = async (program: number, env: FullEnv): Promise<boolean> => await askWindows({ words: TO_FRONT, given: { GRIPTERM_PID: String(program) }, env }) === 'yes';
