' Prompt Workshop - silent launcher: starts services with NO console window, opens browser only
Option Explicit
Dim sh, fso, root, node, i, rc, ready
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)

node = "C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
If Not fso.FileExists(node) Then node = "node"

' Already running? just open browser, no new windows
rc = sh.Run("cmd /c netstat -an | findstr "":5173"" | findstr LISTENING >nul", 0, True)
If rc = 0 Then
    sh.Run "http://127.0.0.1:5173/", 1, False
    WScript.Quit
End If

' Start proxy + vite with window style 0 (hidden) - no black console windows
sh.Run """" & node & """ """ & root & "\server\proxy.mjs""", 0, False
sh.Run """" & node & """ """ & root & "\node_modules\vite\bin\vite.js"" --host 127.0.0.1 --port 5173", 0, False

' Wait for port ready (max 40s), all checks hidden
ready = False
For i = 1 To 40
    WScript.Sleep 1000
    rc = sh.Run("cmd /c netstat -an | findstr "":5173"" | findstr LISTENING >nul", 0, True)
    If rc = 0 Then
        ready = True
        Exit For
    End If
Next

If ready Then
    sh.Run "http://127.0.0.1:5173/", 1, False
Else
    MsgBox "Startup timeout. Please check Node.js and retry.", 48, "Prompt Workshop"
End If