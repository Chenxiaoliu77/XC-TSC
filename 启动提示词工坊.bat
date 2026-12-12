@echo off
chcp 65001 >nul
title 提示词工坊 - 一键启动器
cd /d "%~dp0"

REM ===== 定位 Node：优先 DSH bundled Node24，回退系统 PATH node =====
set "NODE_EXE=C:\Users\Administrator\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE_EXE%" (
  where node >nul 2>&1
  if not errorlevel 1 set "NODE_EXE=node"
)
if not exist "%NODE_EXE%" if not "%NODE_EXE%"=="node" (
  echo [错误] 未找到 Node.js。请安装 Node 20-24 后重试。
  pause
  exit /b 1
)

echo ================================================
echo   提示词工坊 Prompt Workshop - 一键启动
echo   Node: %NODE_EXE%
echo ================================================
echo.

REM ===== 服务已在运行则直接开浏览器 =====
netstat -an | findstr ":5173" | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo 服务已在运行，正在打开浏览器...
  start "" http://127.0.0.1:5173/
  timeout /t 2 >nul
  exit /b 0
)

REM ===== 启动代理(8787) + 应用(5173) 两个最小窗口 =====
echo 正在启动代理与页面服务...
start "提示词工坊-代理" /min "%NODE_EXE%" "%~dp0server\proxy.mjs"
start "提示词工坊-应用" /min "%NODE_EXE%" "%~dp0node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173

REM ===== 等待端口就绪（最多 40 秒）=====
set /a TRY=0
:wait
netstat -an | findstr ":5173" | findstr "LISTENING" >nul
if not errorlevel 1 goto ready
set /a TRY+=1
if %TRY% GEQ 40 goto failed
timeout /t 1 >nul
goto wait

:ready
echo 服务已就绪，正在打开浏览器 http://127.0.0.1:5173/ ...
start "" http://127.0.0.1:5173/
echo.
echo ================================================
echo   已启动！若浏览器未自动打开，请手动访问：
echo   http://127.0.0.1:5173/
echo   关闭服务：关闭标题含「提示词工坊」的两个窗口
echo   本窗口可直接关闭
echo ================================================
pause >nul
exit /b 0

:failed
echo [错误] 40 秒内服务未就绪，请检查上方窗口日志。
pause
exit /b 1