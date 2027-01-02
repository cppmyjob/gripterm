/**
 * The window of Windows where a person chooses a folder, for the shell to open.
 *
 * Node cannot open it, and the browser would not say where the folder is. The shell knows
 * only the old one of its kind, so this asks the system for the one everybody has today.
 *
 * It belongs to a window nobody sees, and that one to the window of Gripterm. So it always
 * lies above Gripterm, and Gripterm stays free: the agents can be seen and answered
 * meanwhile, and if this falls it does not leave a window behind that hears nobody.
 */
export const CHOOSE = String.raw`Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

public sealed class OfGripterm : IWin32Window {
  delegate bool Look(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumWindows(Look look, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rectangle edges);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int most);

  public IntPtr Handle { get; private set; }
  public Point Corner { get; private set; }

  // They come from the top, and the person has just pressed something in ours.
  public OfGripterm() {
    EnumWindows((window, nothing) => {
      var title = new StringBuilder(99);
      var kind = new StringBuilder(99);
      GetWindowText(window, title, 99);
      GetClassName(window, kind, 99);
      if (!IsWindowVisible(window) || kind.ToString() != "Chrome_WidgetWin_1" || !Regex.IsMatch(title.ToString(), @"^(\(\d+\) )?Gripterm$")) return true;
      Rectangle edges;
      GetWindowRect(window, out edges);
      Handle = window;
      Corner = edges.Location;
      return false;
    }, IntPtr.Zero);
  }
}

public static class Folders {
  const uint ONLY_FOLDERS = 0x20, ONLY_ON_A_DISK = 0x40, LEAVE_THE_PROGRAM_WHERE_IT_IS = 0x8, PATH_ON_THE_DISK = 0x80058000;

  [ComImport, Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")] class Dialog { }

  [ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDialog {
    [PreserveSig] int Show(IntPtr owner);
    void SetFileTypes(uint count, IntPtr types);
    void SetFileTypeIndex(uint index);
    void GetFileTypeIndex(out uint index);
    void Advise(IntPtr events, out uint cookie);
    void Unadvise(uint cookie);
    void SetOptions(uint options);
    void GetOptions(out uint options);
    void SetDefaultFolder(IItem folder);
    void SetFolder(IItem folder);
    void GetFolder(out IItem folder);
    void GetCurrentSelection(out IItem item);
    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string name);
    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string name);
    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string title);
    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetResult(out IItem item);
  }

  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IItem {
    void BindToHandler(IntPtr context, ref Guid handler, ref Guid kind, out IntPtr result);
    void GetParent(out IItem parent);
    void GetDisplayName(uint form, [MarshalAs(UnmanagedType.LPWStr)] out string name);
  }

  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string path, IntPtr context, ref Guid kind, out IItem item);
  [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);

  public static string Choose(string near, string title, IntPtr owner) {
    var dialog = (IDialog)new Dialog();
    uint options;
    dialog.GetOptions(out options);
    dialog.SetOptions(options | ONLY_FOLDERS | ONLY_ON_A_DISK | LEAVE_THE_PROGRAM_WHERE_IT_IS);
    dialog.SetTitle(title);
    Guid kind = typeof(IItem).GUID;
    IItem item;
    // One that is not there is no reason to stop: it opens where it was the last time.
    if (SHCreateItemFromParsingName(near, IntPtr.Zero, ref kind, out item) == 0) dialog.SetFolder(item);
    if (dialog.Show(owner) != 0) return null;
    dialog.GetResult(out item);
    string path;
    item.GetDisplayName(PATH_ON_THE_DISK, out path);
    return path;
  }
}
'@
# Sharp on every screen, also when the screens differ.
[void][Folders]::SetProcessDpiAwarenessContext([IntPtr](-4))
$gripterm = New-Object OfGripterm
$unseen = New-Object Windows.Forms.Form -Property @{ FormBorderStyle = 'None'; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'Manual'; Size = '1,1'; Location = $gripterm.Corner }
if (Test-Path -LiteralPath $env:GRIPTERM_ICON) { $unseen.Icon = New-Object Drawing.Icon $env:GRIPTERM_ICON }
if ($gripterm.Handle -eq [IntPtr]::Zero) { $unseen.Show() } else { $unseen.Show($gripterm) }
$answer = [Folders]::Choose($env:GRIPTERM_NEAR, $env:GRIPTERM_TITLE, $unseen.Handle)
# The place in front is ours now. If it went with us, Windows would give it to the window of somebody else, and Gripterm would lie behind that one.
[void][Folders]::SetForegroundWindow($gripterm.Handle)
$unseen.Close()`;
