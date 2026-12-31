import { stat } from 'node:fs/promises';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import { askWindows } from './ask-windows';

/**
 * The Recycle Bin of Windows, asked in the way that can only move a file there.
 *
 * The usual way to delete destroys whatever the bin does not take, after it has promised
 * the bin. This one refuses. Where the person has switched the bin off nobody asks at all.
 */
const RECYCLE = String.raw`Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IItem {
  void BindToHandler(IntPtr context, ref Guid handler, ref Guid kind, [MarshalAs(UnmanagedType.Interface)] out object found);
  void GetParent(out IItem parent);
}

[ComImport, Guid("00ADB003-BDE9-45C6-8E29-D09F9353E108"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ITransferSource {
  void Advise(IntPtr sink, out uint cookie);
  void Unadvise(uint cookie);
  void SetProperties(IntPtr properties);
  void OpenItem(IItem item, uint flags, ref Guid kind, out IntPtr stream);
  void MoveItem(IItem item, IItem folder, [MarshalAs(UnmanagedType.LPWStr)] string name, uint flags, out IItem made);
  [PreserveSig] int RecycleItem(IItem item, IItem bin, uint flags, out IItem made);
}

public static class Bin {
  static Guid ITEM = new Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), BIN = new Guid("B7534046-3ECB-4C18-BE4E-64CD4CB7D6AC");
  static Guid TRANSFER = new Guid("D5E346A1-F753-4932-B403-4574800E2498"), SOURCE = new Guid("00ADB003-BDE9-45C6-8E29-D09F9353E108");
  [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr context, ref Guid kind, out IItem item);
  [DllImport("shell32.dll", PreserveSig = false)] static extern void SHGetKnownFolderItem(ref Guid folder, uint flags, IntPtr token, ref Guid kind, out IItem item);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool GetVolumePathName(string path, StringBuilder volume, int most);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool GetVolumeNameForVolumeMountPoint(string volume, StringBuilder name, int most);

  public static string VolumeOf(string path) {
    var volume = new StringBuilder(260);
    var name = new StringBuilder(60);
    GetVolumePathName(path, volume, 260);
    GetVolumeNameForVolumeMountPoint(volume.ToString(), name, 60);
    return name.ToString();
  }

  public static int Take(string path) {
    IItem bin, file, folder, made;
    object source;
    SHGetKnownFolderItem(ref BIN, 0, IntPtr.Zero, ref ITEM, out bin);
    SHCreateItemFromParsingName(path, IntPtr.Zero, ref ITEM, out file);
    file.GetParent(out folder);
    folder.BindToHandler(IntPtr.Zero, ref TRANSFER, ref SOURCE, out source);
    return ((ITransferSource)source).RecycleItem(file, bin, 0, out made);
  }
}
'@
$volume = [regex]::Match([Bin]::VolumeOf($env:GRIPTERM_FILE), '\{.*\}').Value
$settings = 'Software\Microsoft\Windows\CurrentVersion'
$own = Get-ItemProperty -LiteralPath "HKCU:\$settings\Explorer\BitBucket\Volume\$volume" -ErrorAction SilentlyContinue
$rules = 'HKCU:', 'HKLM:' | ForEach-Object { Get-ItemProperty -LiteralPath "$_\$settings\Policies\Explorer" -ErrorAction SilentlyContinue }
if ($own.NukeOnDelete -eq 1 -or $rules.NoRecycleFiles -contains 1) { $answer = 'off' } else { $answer = [Bin]::Take($env:GRIPTERM_FILE).ToString('X8') }`;

const STAYS = 'It stays where it is.';
/** By the numbers of the shell for its reasons. */
const REASONS: Readonly<Record<string, string>> = {
  off: `The Recycle Bin is switched off for this disk. ${STAYS}`,
  80270037: `It is too large for the Recycle Bin. ${STAYS}`,
  '8027003A': `There is no Recycle Bin for this place. ${STAYS}`,
};

const isThere = async (file: string): Promise<boolean> => await stat(file).then(() => true, () => false);

/** Moves a file or a folder to the Recycle Bin. What the bin does not take stays. Null when it is done. */
export async function recycle(file: string, env: FullEnv): Promise<NotNow | null> {
  if (!await isThere(file)) return { refused: 'It is not there any more.' };
  const said = await askWindows({ words: RECYCLE, given: { GRIPTERM_FILE: file }, env });
  if (!await isThere(file)) return null;
  return { refused: REASONS[said ?? ''] ?? `Windows did not move it to the Recycle Bin${said === null ? '' : ` (${said})`}. A program may hold it. ${STAYS}` };
}
