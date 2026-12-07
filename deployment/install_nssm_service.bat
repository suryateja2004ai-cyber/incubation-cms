@echo off
:: ============================================================================
:: VRSEC Incubation Centre CMS & Smart-Lab
:: 24/7 Windows Background Service Installer using NSSM (Non-Sucking Service Manager)
:: ============================================================================
:: INSTRUCTIONS:
:: 1. Download NSSM from https://nssm.cc/download (e.g. nssm-2.24.zip)
:: 2. Extract nssm.exe from the 'win64' folder into this 'deployment' folder,
::    or place nssm.exe in C:\Windows\System32.
:: 3. Right-click this script and select "Run as administrator".
:: ============================================================================

setlocal enabledelayedexpansion

set SERVICE_NAME=VRSEC_Incubation_CMS
set DISPLAY_NAME=VRSEC Incubation Centre Intranet CMS
set DESCRIPTION=100%% Self-Hosted College Intranet Web Application & API Server for VRSEC Incubation Centre. Runs 24/7 on port 8000.

echo ==============================================================================
echo   VRSEC INCUBATION CMS - WINDOWS 24/7 SERVICE INSTALLER (NSSM)
echo ==============================================================================
echo.

:: 1. Check for Administrative Privileges
net session >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Administrative permissions required.
    echo Please right-click this file and select 'Run as administrator'.
    echo.
    pause
    exit /b 1
)

:: 2. Resolve Project Root Directory
set DEPLOY_DIR=%~dp0
cd /d "%DEPLOY_DIR%.."
set PROJECT_ROOT=%CD%

echo Project Root: %PROJECT_ROOT%

:: 3. Locate NSSM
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
    echo.
    echo [ERROR] nssm.exe not found!
    echo.
    echo Please follow these quick steps:
    echo 1. Download NSSM from: https://nssm.cc/download
    echo 2. Open the downloaded zip, go to the 'win64' folder.
    echo 3. Copy 'nssm.exe' directly into: %DEPLOY_DIR%
    echo 4. Run this script again as Administrator.
    echo.
    pause
    exit /b 1
)

echo Found NSSM: %NSSM_EXE%

:: 4. Locate Python Executable
set PYTHON_EXE=
where python.exe >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    for /f "tokens=*" %%i in ('where python.exe') do (
        if not defined PYTHON_EXE set PYTHON_EXE=%%i
    )
)

if "%PYTHON_EXE%"=="" (
    echo.
    echo [ERROR] python.exe was not found in system PATH.
    echo Please install Python 3.11+ 64-bit and ensure 'Add python.exe to PATH' is checked.
    echo.
    pause
    exit /b 1
)

echo Found Python: %PYTHON_EXE%

:: 5. Install or Verify Python Dependencies
echo Verifying Python dependencies from requirements.txt...
if exist "%PROJECT_ROOT%\backend\wheels" (
    echo Installing from offline wheel bundle "%PROJECT_ROOT%\backend\wheels"...
    "%PYTHON_EXE%" -m pip install --no-index --find-links="%PROJECT_ROOT%\backend\wheels" -r "%PROJECT_ROOT%\requirements.txt"
) else (
    "%PYTHON_EXE%" -m pip install -r "%PROJECT_ROOT%\requirements.txt"
)
if %ERRORLEVEL% NEQ 0 (
    echo [WARNING] Failed to install some dependencies. Ensure your internet connection is active or dependencies are pre-installed.
)

:: 6. Create Logs Directory
if not exist "%PROJECT_ROOT%\logs" mkdir "%PROJECT_ROOT%\logs"

:: 6. Stop and Remove existing service if already installed
"%NSSM_EXE%" status %SERVICE_NAME% >nul 2>&1
if %ERRORLEVEL% EQU 0 (
    echo Stopping and updating existing service '%SERVICE_NAME%'...
    "%NSSM_EXE%" stop %SERVICE_NAME% >nul 2>&1
    "%NSSM_EXE%" remove %SERVICE_NAME% confirm >nul 2>&1
    timeout /t 2 >nul
)

:: 7. Install and Configure Service via NSSM
echo Installing Windows Service '%SERVICE_NAME%' on 0.0.0.0:8000...
"%NSSM_EXE%" install %SERVICE_NAME% "%PYTHON_EXE%" "-m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000"
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Failed to install service with NSSM.
    pause
    exit /b 1
)

:: Set working directory and service metadata
"%NSSM_EXE%" set %SERVICE_NAME% AppDirectory "%PROJECT_ROOT%"
"%NSSM_EXE%" set %SERVICE_NAME% DisplayName "%DISPLAY_NAME%"
"%NSSM_EXE%" set %SERVICE_NAME% Description "%DESCRIPTION%"
"%NSSM_EXE%" set %SERVICE_NAME% Start SERVICE_AUTO_START

:: Set stdout and stderr log rotation
"%NSSM_EXE%" set %SERVICE_NAME% AppStdout "%PROJECT_ROOT%\logs\server_out.log"
"%NSSM_EXE%" set %SERVICE_NAME% AppStderr "%PROJECT_ROOT%\logs\server_err.log"
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateFiles 1
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateOnline 1
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateSeconds 86400
"%NSSM_EXE%" set %SERVICE_NAME% AppRotateBytes 10485760

:: Configure automatic restart on crash (5 second throttle)
"%NSSM_EXE%" set %SERVICE_NAME% AppThrottle 5000
"%NSSM_EXE%" set %SERVICE_NAME% AppRestartDelay 3000

:: 8. Start Service
echo Starting %SERVICE_NAME%...
"%NSSM_EXE%" start %SERVICE_NAME%

echo.
echo ==============================================================================
echo [SUCCESS] VRSEC Incubation CMS is now running 24/7 as a Windows Service!
echo.
echo  - Service Name:    %SERVICE_NAME%
echo  - Startup Type:    Automatic (starts silently with Windows boot)
echo  - URL:             http://localhost:8000
echo  - Logs:            %PROJECT_ROOT%\logs\
echo.
echo You can manage it anytime via:
echo  - Windows Services Console (services.msc)
echo  - Or using 'deployment\uninstall_nssm_service.bat'
echo ==============================================================================
echo.
pause
