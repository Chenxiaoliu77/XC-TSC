using System;
using System.Diagnostics;
using System.IO;

class Launcher {
    [STAThread]
    static void Main() {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string vbs = "\u542F\u52A8\u63D0\u793A\u8BCD\u5DE5\u574A.vbs";
        string full = Path.Combine(root, vbs);
        var psi = new ProcessStartInfo();
        psi.FileName = "wscript.exe";
        psi.Arguments = "\"" + full + "\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.WindowStyle = ProcessWindowStyle.Hidden;
        try { Process.Start(psi); } catch (Exception) { }
    }
}