@echo off
title Pixelator Sprite AI installer
echo This installs the free local AI for Pixelator's Sprites tab (about 8 GB download).
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
if errorlevel 1 (
  echo.
  echo Something went wrong. Send a photo of this window so it can be fixed.
)
pause
