# VRSEC Incubation Centre CMS & Smart-Lab — Windows Server Deployment Guide

This guide details the complete 100% self-hosted, on-premises intranet deployment for the VRSEC Innovation & Incubation Centre on Windows Server / PC.

---

## 3 Core Prerequisites (On-Premises Windows Host)

### 1. PostgreSQL (Version 16 or 17 for Windows x86-64)
* **Download**: [postgresql.org/download/windows](https://www.postgresql.org/download/windows/)
* **Role**: Primary local database storing student profiles, face vectors, component inventory, loans, visit records, and energy telemetry.
* **Setup**:
  1. Run the official installer. Keep default port `5432`.
  2. Set password for the default `postgres` superuser (e.g. `postgres` or configure in `.env`).
  3. Open **pgAdmin 4** or **SQL Shell (psql)** and create the database:
     ```sql
     CREATE DATABASE vrsec_incubation;
     ```
  4. The FastAPI backend auto-initializes all tables and seed accounts on first startup.

### 2. Python (Version 3.11.x Windows Installer 64-bit)
* **Download**: [python.org/downloads](https://www.python.org/downloads/)
* **Role**: Executes the unified FastAPI + Uvicorn server serving both the REST API and compiled React SPA bundle on port 8000.
* **Setup**:
  1. Run installer with **"Add python.exe to PATH"** checked.
  2. Install required packages:
     ```powershell
     pip install fastapi uvicorn sqlalchemy psycopg[binary] pillow pydantic pydantic-settings python-jose[cryptography] passlib[bcrypt] python-multipart
     ```

### 3. NSSM (Non-Sucking Service Manager)
* **Download**: [nssm.cc/download](https://nssm.cc/download)
* **Role**: Runs the web application silently in the background 24/7 as a native Windows Service without requiring an active user session or open command prompt. Automatically restarts if the server crashes or the PC reboots.
* **Setup**:
  1. Download and extract `nssm.exe` from the `win64` folder into `deployment/` (or `C:\Windows\System32`).
  2. Right-click `deployment\install_nssm_service.bat` and select **"Run as administrator"**.
  3. The service `VRSEC_Incubation_CMS` will be created with:
     - Startup type: Automatic (starts with Windows boot)
     - stdout / stderr log rotation in `logs/`
     - Auto-restart throttled recovery
  4. Manage service anytime via `services.msc` or uninstall with `deployment\uninstall_nssm_service.bat`.

---

## Testing & Launch Options

### Option A: Interactive Console (Development / Testing)
Double-click `start_intranet_server.bat` in the root folder.
* Verifies Python environment.
* Connects to PostgreSQL and validates tables.
* Launches server on `http://localhost:8000` and opens browser.

### Option B: 24/7 Silent Windows Service (Production Lab Deployment)
Right-click `deployment\install_nssm_service.bat` -> **Run as administrator**.
* The server will run in the background 24/7 without terminal windows.
* Students and faculty can access from any campus device on LAN:
  `http://<SERVER_LAN_IP>:8000`
