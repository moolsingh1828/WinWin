@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 22.12 or newer. & pause & exit /b 1)
where git >nul 2>&1 || (echo Install Git for Windows. & pause & exit /b 1)
if "%~1"=="" (
  node controller.js --choose --open
) else (
  node controller.js "%~1" --open
)
if errorlevel 1 pause
