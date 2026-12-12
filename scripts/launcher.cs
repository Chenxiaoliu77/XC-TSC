using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;

class Launcher {
    [STAThread]
    static void Main() {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string node = "C:/Users/Administrator/.dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe";
        if (!File.Exists(node)) node = "node";

        if (!IsPortOpen(5173)) {
            StartHidden(node, "server/proxy.mjs", root);
            StartHidden(node, "node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173", root);
            for (int i = 0; i < 40; i++) {
                Thread.Sleep(1000);
                if (IsPortOpen(5173)) break;
            }
        }

        string url = "http://127.0.0.1:5173/";
        // Prefer the browsers actually installed/used on this machine. A fresh window
        // is more likely to surface above other apps than a background tab handoff.
        string[] browsers = new string[] {
            "D:/360\u6781\u901F\u6D4F\u89C8\u5668X\u4E0B\u8F7D/360ChromeX/Chrome/Application/360ChromeX.exe",
            "C:/Users/Administrator/AppData/Local/Google/Chrome/Bin/Google Chrome.exe",
            "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
        };
        foreach (string b in browsers) {
            if (!File.Exists(b)) continue;
            try {
                ProcessStartInfo psi = new ProcessStartInfo();
                psi.FileName = b;
                psi.Arguments = "--new-window " + url;
                psi.UseShellExecute = false;
                Process.Start(psi);
                return;
            } catch (Exception) { }
        }
        try {
            ProcessStartInfo p = new ProcessStartInfo();
            p.FileName = url;
            p.UseShellExecute = true;
            Process.Start(p);
        } catch (Exception) { }
    }

    static bool IsPortOpen(int port) {
        try {
            using (TcpClient c = new TcpClient()) {
                c.Connect("127.0.0.1", port);
                return true;
            }
        } catch (Exception) { return false; }
    }

    static void StartHidden(string file, string args, string workdir) {
        try {
            ProcessStartInfo psi = new ProcessStartInfo();
            psi.FileName = file;
            psi.Arguments = args;
            psi.WorkingDirectory = workdir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.WindowStyle = ProcessWindowStyle.Hidden;
            Process.Start(psi);
        } catch (Exception) { }
    }
}
