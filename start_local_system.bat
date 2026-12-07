@echo off
setlocal
cd /d "%~dp0"
title VRSEC Incubation CMS - Intranet Launcher

echo ===================================================================
echo   VRSEC INCUBATION CENTRE - INTRANET 24/7 LAUNCHER (PORT 8000)
echo ===================================================================
echo.

call start_intranet_server.bat
