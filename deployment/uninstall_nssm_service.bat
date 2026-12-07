@echo off
setlocal enabledelayedexpansion

set SERVICE_NAME=VRSEC_Incubation_CMS

echo ==============================================================================
echo   VRSEC INCUBATION CMS - REMOVE WINDOWS SERVICE
echo ==============================================================================
echo.

net session >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Administrative permissions required.
    echo Please right-click this file and select 'Run as administrator'.
    pause
    exit /b 1
)

set DEPLOY_DIR=%~dp0
set NSSM_EXE=
if exist "%DEPLOY_DIR%nssm.exe" (
    set NSSM_EXE=%DEPLOY_DIR%nssm.exe
) else (
    where nssm.exe >nul 2>&1
    if !ERRORLEVEL! EQU 0 (
        set NSSM_EXE=nssm.exe
    )
)

if "%NSSM_EXE%"=="" (
    echo NSSM not found in deployment folder. Attempting standard Windows sc.exe stop and delete...
    sc stop %SERVICE_NAME%
    sc delete %SERVICE_NAME%
) else (
    echo Stopping and removing %SERVICE_NAME% via NSSM...
    "%NSSM_EXE%" stop %SERVICE_NAME%
    "%NSSM_EXE%" remove %SERVICE_NAME% confirm
)

echo.
echo Service '%SERVICE_NAME%' has been stopped and uninstalled.
echo.
pause
