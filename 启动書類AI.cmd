@echo off
chcp 65001 >nul
title 書類AI - ローカルサーバー
cd /d "%~dp0"

echo ============================================
echo  書類AI ローカルサーバー
echo  起動中...
echo ============================================

:: ポート 4173 が既に使われている場合は終了
netstat -ano | findstr ":4173 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
  echo.
  echo すでにサーバーが 4173 番ポートで起動しています。
  echo ブラウザで http://127.0.0.1:4173 を開いてください。
  echo.
  start "" http://127.0.0.1:4173
  pause
  exit /b 0
)

:: dist が無い、または src/public/api/server が dist より新しい場合はビルド
set NEED_BUILD=0
if not exist "dist\index.html" set NEED_BUILD=1
if not "%NEED_BUILD%"=="1" (
  powershell -NoProfile -Command "try { $d=Get-Item 'dist\index.html'; $max=[DateTime]::MinValue; Get-ChildItem -Path 'src','public','api','server' -Recurse -File -ErrorAction SilentlyContinue | ForEach-Object { if ($_.LastWriteTime -gt $max) { $max=$_.LastWriteTime } }; if ($max -gt $d.LastWriteTime) { exit 1 } else { exit 0 } } catch { exit 1 }"
  if errorlevel 1 set NEED_BUILD=1
)
if "%NEED_BUILD%"=="1" (
  echo 変更を検出したため再ビルドします...
  call npm run build
  if errorlevel 1 (
    echo.
    echo ビルドに失敗しました。
    pause
    exit /b 1
  )
)

echo.
echo サーバーを起動します。ブラウザが自動で開きます。
echo 終了するときはこのウィンドウを閉じるか、Ctrl+C を押してください。
echo.

:: サーバーを 4173 番ポートで起動 (バックグラウンドではなく、このウィンドウで維持)
set PORT=4173
start "" http://127.0.0.1:4173
node server.cjs

pause
