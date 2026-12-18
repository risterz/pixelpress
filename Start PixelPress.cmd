@echo off
setlocal
title PixelPress
if not exist "%~dp0runtime\python.exe" (
  echo Please extract the entire PixelPress ZIP into a folder first.
  pause
  exit /b 1
)
"%~dp0runtime\python.exe" -I "%~dp0launcher.py"
if errorlevel 1 pause
