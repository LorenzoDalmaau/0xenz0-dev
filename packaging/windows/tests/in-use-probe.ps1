# Same Win32 call as AppFileInUse in ../installer.iss: CreateFileW(path, GENERIC_WRITE, share 0, OPEN_EXISTING).
# Prints INUSE or FREE; changes nothing (existing file, handle closed at once). Used by in-use-probe.test.mjs
# on a copy of an exe in a temp folder, never on an installed product.
param([Parameter(Mandatory)][string]$Path)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Probe {
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern IntPtr CreateFileW(string n, uint access, uint share, IntPtr sec, uint disp, uint flags, IntPtr tmpl);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  public static bool InUse(string p) {
    IntPtr h = CreateFileW(p, 0x40000000, 0, IntPtr.Zero, 3, 0, IntPtr.Zero);
    if (h == new IntPtr(-1)) return true;
    CloseHandle(h); return false;
  }
}
'@
if ([Probe]::InUse($Path)) { 'INUSE' } else { 'FREE' }
