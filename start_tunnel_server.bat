@echo off
title VRSEC Incubation CMS - Cloudflare Hybrid Tunnel Server
color 0B

echo ==============================================================================
echo     VRSEC INCUBATION CMS - HYBRID DEPLOYMENT (VERCEL + CLOUDFLARE TUNNEL)
echo      Local FastAPI (:8000) + PostgreSQL + InsightFace + storage_data
echo ==============================================================================
echo.
cd /d "%~dp0"
set "PYTHONPATH=%CD%"

echo [1/4] Checking Cloudflare Tunnel (cloudflared)...
set "CF_EXE=cloudflared"
where cloudflared >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" (
        set "CF_EXE=C:\Program Files (x86)\cloudflared\cloudflared.exe"
    ) else if exist "C:\Program Files\cloudflared\cloudflared.exe" (
        set "CF_EXE=C:\Program Files\cloudflared\cloudflared.exe"
    ) else (
        echo [ERROR] 'cloudflared' is not installed or not in PATH.
        echo.
        echo Install Cloudflare Tunnel on Windows by running:
        echo     winget install --id Cloudflare.cloudflared
        echo.
        echo After installing, close and re-open this terminal or run start_tunnel_server.bat again.
        pause
        exit /b 1
    )
)
echo [OK] cloudflared found (%CF_EXE%).
echo.

echo [2/4] Selecting Python Environment...
set "PYTHON_EXE=python"
if exist ".venv\Scripts\python.exe" (
    set "PYTHON_EXE=%CD%\.venv\Scripts\python.exe"
    echo [OK] Using virtual environment: .venv\Scripts\python.exe
) else (
    echo [OK] Using system Python in PATH
)

"%PYTHON_EXE%" -c "import fastapi, uvicorn, sqlalchemy, psycopg" >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Required Python packages (fastapi, uvicorn, sqlalchemy, psycopg^) not found.
    echo Run: "%PYTHON_EXE%" -m pip install -r backend\requirements.txt
    pause
    exit /b 1
)
echo.

echo [3/4] Launching Local FastAPI Uvicorn Backend on 0.0.0.0:8000 ...
start "VRSEC FastAPI Backend (Port 8000)" cmd /k "cd /d "%CD%" && set PYTHONPATH=%CD% && "%PYTHON_EXE%" -m uvicorn backend.app.main:app --host 0.0.0.0 --port 8000"

timeout /t 3 /nobreak >nul
echo [OK] FastAPI backend starting in separate window on http://localhost:8000
echo.

echo [4/4] Starting Cloudflare Quick Tunnel to http://localhost:8000 ...
echo [INFO] Look below for your public HTTPS URL: https://xxxx.trycloudflare.com
echo [INFO] Copy that URL into Vercel Project Settings -> VITE_API_URL
echo [INFO] Press Ctrl+C here to stop the tunnel.
echo ==============================================================================
echo.

"%CF_EXE%" tunnel --url http://localhost:8000

echo.
echo ==============================================================================
echo [INFO] Cloudflare Tunnel stopped.
pause
