@echo off
setlocal
title PixelPress Windows check
if not exist "%~dp0runtime\python.exe" (
  echo Extract the entire PixelPress ZIP to a new folder first.
  pause
  exit /b 1
)
"%~dp0runtime\python.exe" -I "%~dp0support\check_windows.py"
set "result=%ERRORLEVEL%"
pause
exit /b %result%
