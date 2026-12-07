import os
from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, HTMLResponse

from backend.app.config import settings
from backend.app.database import init_db
from backend.app.routers import (
    auth, face, inventory, visits, projects, publications, power, files, data, exams, zones, proctor, hardware
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Auto-initialize local PostgreSQL database schemas & seed data on startup
    print("=" * 60)
    print("VRSEC Incubation CMS - 100% Self-Hosted Intranet Backend")
    print(f"PostgreSQL Database: {settings.DATABASE_URL.split('@')[-1]}")
    print(f"Local Storage Root:  {settings.STORAGE_ROOT}")
    print("=" * 60)
    init_db()
    print("Database tables & initial seed accounts verified.")
    try:
        import threading
        def _warm_face_model():
            try:
                face.get_face_engine()
            except Exception as ex:
                print(f"[FACE ROUTER] Background warmup notice: {ex}")
        threading.Thread(target=_warm_face_model, daemon=True).start()
    except Exception:
        pass
    yield
    print("VRSEC Incubation CMS backend shutting down.")


app = FastAPI(
    title="VRSEC Incubation CMS & Smart-Lab",
    description="100% On-Premises, Air-Gapped College Intranet Management System",
    version="2.0.0",
    lifespan=lifespan
)

# CORS configuration for Hybrid Vercel Frontend + Local Intranet + Cloudflare Tunnel
_default_cors_origins = [
    "http://localhost:5173",
    "http://localhost:8000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8000",
]
_extra_cors_origins = [
    origin.strip().rstrip("/")
    for origin in (getattr(settings, "CORS_ORIGINS", "") or "").split(",")
    if origin.strip()
]
_allowed_cors_origins = list(dict.fromkeys(_default_cors_origins + _extra_cors_origins))

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_cors_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include all modular REST API routers
app.include_router(auth.router)
app.include_router(face.router)
app.include_router(inventory.router)
app.include_router(visits.router)
app.include_router(projects.router)
app.include_router(publications.router)
app.include_router(power.router)
app.include_router(files.router)
app.include_router(data.router)
app.include_router(exams.router)
app.include_router(zones.router)
app.include_router(proctor.router)
app.include_router(hardware.router)

# Ensure local storage directories exist and mount for static file preview
storage_dir = Path(settings.STORAGE_ROOT).resolve()
storage_dir.mkdir(parents=True, exist_ok=True)
for sub in ("locations", "components", "projects", "papers", "profiles"):
    (storage_dir / sub).mkdir(parents=True, exist_ok=True)

app.mount("/storage", StaticFiles(directory=str(storage_dir)), name="storage")
app.mount("/local_storage", StaticFiles(directory=str(storage_dir)), name="local_storage")
app.mount("/storage_data", StaticFiles(directory=str(storage_dir)), name="storage_data")

# Mount compiled static frontend bundle (offline React SPA)
static_path = Path(settings.STATIC_DIR).resolve()

if static_path.exists() and (static_path / "index.html").exists():
    # Mount assets folder if exists
    assets_dir = static_path / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    NO_CACHE_HEADERS = {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "Pragma": "no-cache",
        "Expires": "0",
    }

    # SPA catch-all route for frontend client-side routing
    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(request: Request, full_path: str):
        # Don't intercept API routes
        if full_path.startswith("api/") or full_path == "api":
            return {"error": "API route not found"}

        candidate_file = static_path / full_path
        if candidate_file.is_file():
            if candidate_file.name in ("index.html", "sw.js", "manifest.json", "manifest.webmanifest"):
                return FileResponse(candidate_file, headers=NO_CACHE_HEADERS)
            return FileResponse(candidate_file)

        # Fallback to index.html for React SPA client routing
        return FileResponse(static_path / "index.html", headers=NO_CACHE_HEADERS)
else:
    @app.get("/", response_class=HTMLResponse)
    async def placeholder_root():
        return f"""
        <!DOCTYPE html>
        <html>
        <head><title>VRSEC Incubation CMS - Intranet Backend</title></head>
        <body style="font-family: sans-serif; padding: 40px; text-align: center; background: #0f172a; color: #f8fafc;">
            <h1>VRSEC Incubation Centre CMS & Smart-Lab</h1>
            <p style="color: #38bdf8; font-size: 1.2rem;">Local Intranet REST API Engine is Online</p>
            <p>Database: PostgreSQL (Local / On-Premises)</p>
            <p>Storage: Local Intranet Storage at <code>{settings.STORAGE_ROOT}</code></p>
            <p>Compile the offline frontend bundle via <code>npm run build</code> inside <code>frontend/</code> to enable the UI.</p>
            <hr style="border-color: #334155; margin: 30px 0;"/>
            <a href="/docs" style="color: #4ade80; text-decoration: none; font-weight: bold;">Explore Swagger API Documentation &rarr;</a>
        </body>
        </html>
        """
