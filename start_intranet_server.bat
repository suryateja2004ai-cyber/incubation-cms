@echo off
title VRSEC Incubation Centre CMS - Intranet Server
color 0A

echo ==============================================================================
echo        VRSEC INCUBATION CENTRE - SMART-LAB MANAGEMENT SYSTEM
echo            100%% Self-Hosted College Intranet Application
echo ==============================================================================
echo.
cd /d "%~dp0"
set "PYTHONPATH=%CD%"

echo [1/3] Verifying Python Environment...
where python >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Python is not found in system PATH.
    echo Please install Python 3.11+ 64-bit and ensure 'Add python.exe to PATH' is checked.
    echo.
    pause
    exit /b 1
)

python -c "import fastapi, sqlalchemy, psycopg, PIL, uvicorn" >nul 2>&1
if %ERRORLEVEL% NEQ 0 goto INSTALL_PACKAGES
goto START_SERVER

:INSTALL_PACKAGES
echo [INFO] Installing required Python packages from requirements.txt...
if exist "backend\wheels" (
    echo [INFO] Installing from local offline package bundle...
    pip install --no-index --find-links=backend\wheels -r requirements.txt
) else (
    pip install -r requirements.txt
)
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Package installation failed.
    echo.
    pause
    exit /b 1
)

:START_SERVER
echo [INFO] Python packages verified.
echo.
echo [2/3] Scheduling browser launch at http://localhost:8000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8000"

echo [3/3] Launching FastAPI Uvicorn Server on 0.0.0.0:8000 ...
echo [INFO] Accessible to other lab machines on College LAN: http://YOUR_LAN_IP:8000
echo.
echo ==============================================================================
echo Server is running. Press Ctrl+C in this window to stop the server.
echo ==============================================================================
echo.

python -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000

echo.
echo ==============================================================================
echo [INFO] Server stopped.
echo ==============================================================================
pause
