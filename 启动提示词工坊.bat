@echo off
chcp 65001 >nul
rem 转发到无黑框启动器：服务后台静默运行，只弹浏览器
cd /d "%~dp0"
start "" wscript.exe "%~dp0启动提示词工坊.vbs"
exit /b 0