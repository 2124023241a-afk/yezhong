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

:: dist が無ければビルド
if not exist "dist\index.html" (
  echo 初回ビルドを実行中...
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
