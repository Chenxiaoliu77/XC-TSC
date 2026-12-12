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

        try {
            Process.Start(new ProcessStartInfo("explorer.exe", "http://127.0.0.1:5173/"));
        } catch (Exception) {
            try { Process.Start(new ProcessStartInfo("http://127.0.0.1:5173/") { UseShellExecute = true }); } catch (Exception) { }
        }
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