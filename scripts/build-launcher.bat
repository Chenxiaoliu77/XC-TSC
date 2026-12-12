@echo off
cd /d D:\XC-TSC
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe /out:"D:\XC-TSC\提示词工坊.exe" /win32icon:"D:\XC-TSC\public\favicon.ico" "D:\XC-TSC\scripts\launcher.cs"
echo CSC_EXIT=%ERRORLEVEL%