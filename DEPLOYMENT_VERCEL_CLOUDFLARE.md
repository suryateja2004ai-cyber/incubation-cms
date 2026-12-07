# Hybrid Deployment Guide: Vercel Frontend + Local PC Backend (Cloudflare Tunnel)

This guide runs the **React/Vite UI on Vercel** (`https://*.vercel.app`) with **0 KB of database or uploaded files in the cloud**, while your **FastAPI server (port 8000), PostgreSQL (`vrsec_incubation`), InsightFace/OpenCV models, and `storage_data/` remain 100% locally on your Windows PC**.

---

## Step 1: Start Your Local Backend & Cloudflare Quick Tunnel

1. Ensure `cloudflared` is installed on Windows:
   ```powershell
   winget install --id Cloudflare.cloudflared
   ```
2. Double-click `start_tunnel_server.bat` in the project root (or run it from PowerShell).
3. It will:
   - Start FastAPI Uvicorn on `http://0.0.0.0:8000` (automatically using `.venv` if present).
   - Start `cloudflared tunnel --url http://localhost:8000`.
4. Copy the public HTTPS tunnel URL printed by `cloudflared`, for example:
   ```
   https://random-words-here.trycloudflare.com
   ```
   > **Note:** Quick Tunnel URLs change each time you restart `start_tunnel_server.bat`. See Step 3 below for a free permanent URL.

---

## Step 2: Deploy `frontend/` to Vercel

1. Push your repository to GitHub/GitLab/Bitbucket (only `frontend/` needs to be deployed by Vercel; `backend/`, `storage_data/`, and `.env` stay off Vercel).
2. In **Vercel Dashboard -> Add New Project**:
   - **Root Directory:** set to **`frontend`**
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Under **Environment Variables**, add:
   - **Name:** `VITE_API_URL`
   - **Value:** `https://random-words-here.trycloudflare.com` (the tunnel URL from Step 1, with no trailing slash)
4. Click **Deploy**.
   - `frontend/vercel.json` is already included with SPA rewrites so page refreshes on any route never return 404.
   - `backend/app/main.py` already allows `https://*.vercel.app` origins via CORS (`allow_origin_regex=r"https://.*\.vercel\.app"`).
   - If you attach a **custom domain** to Vercel (not ending in `.vercel.app`), add it to your local `.env`:
     ```env
     CORS_ORIGINS=https://cms.yourcollege.org
     ```

---

## Step 3: Upgrading to a Free Permanent Cloudflare Named Tunnel (Production)

A temporary Quick Tunnel (`trycloudflare.com`) generates a new random URL after every restart, requiring you to update `VITE_API_URL` and redeploy Vercel. With a free Cloudflare account + domain managed in Cloudflare DNS, you get a fixed permanent subdomain (e.g. `https://api-cms.yourdomain.com`):

1. **Authenticate `cloudflared` once on your Windows PC:**
   ```powershell
   cloudflared tunnel login
   ```
2. **Create a named tunnel:**
   ```powershell
   cloudflared tunnel create vrsec-cms-api
   ```
3. **Route a permanent DNS hostname to the tunnel:**
   ```powershell
   cloudflared tunnel route dns vrsec-cms-api api-cms.yourdomain.com
   ```
4. **Create `%USERPROFILE%\.cloudflared\config.yml`:**
   ```yaml
   tunnel: vrsec-cms-api
   credentials-file: C:\Users\<YourWindowsUser>\.cloudflared\<TUNNEL-UUID>.json

   ingress:
     - hostname: api-cms.yourdomain.com
       service: http://localhost:8000
     - service: http_status:404
   ```
5. **Run the permanent tunnel (or install as a Windows service):**
   ```powershell
   cloudflared tunnel run vrsec-cms-api
   # Optional 24/7 Windows service:
   cloudflared service install
   ```
6. Set `VITE_API_URL=https://api-cms.yourdomain.com` once in Vercel Environment Variables and redeploy. Your URL will never change on PC restarts.
