# backend/app/config.py
import os
from pathlib import Path

# Base directory of the project
BASE_DIR = Path(__file__).resolve().parent.parent.parent

def load_dotenv_file(filepath: Path):
    if not filepath.exists():
        return
    try:
        with open(filepath, "r", encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                k = k.strip()
                v = v.strip().strip("'\"")
                if k and k not in os.environ:
                    os.environ[k] = v
    except Exception as e:
        print(f"[CONFIG] Warning loading .env: {e}")

# Load .env if present
load_dotenv_file(BASE_DIR / ".env")
load_dotenv_file(BASE_DIR / "backend" / ".env")
load_dotenv_file(BASE_DIR / ".env.local")

# Determine default storage directory (prioritizes storage_data)
_default_storage = BASE_DIR / "storage_data"

# Determine default static directory (supports backend/static or frontend/dist)
_default_static = (BASE_DIR / "backend" / "static") if (BASE_DIR / "backend" / "static").exists() else (BASE_DIR / "frontend" / "dist")

class Settings:
    APP_NAME: str = "VRSEC Incubation CMS & Smart Lab"
    VERSION: str = "2.0.0-intranet"
    ENV: str = "production-intranet"
    DEBUG: bool = os.getenv("DEBUG", "false").lower() in ("true", "1", "yes")
    
    # Intranet Network Server & CORS
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8000"))
    ENABLE_HTTPS: bool = os.getenv("ENABLE_HTTPS", "false").lower() in ("true", "1", "yes")
    CORS_ORIGINS: str = os.getenv("CORS_ORIGINS", "")
    
    # Local PostgreSQL (SQLAlchemy + Psycopg3)
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL", 
        "postgresql+psycopg://postgres:postgres@localhost:5432/vrsec_incubation"
    )
    
    # Configurable Local / SMB Storage Root
    STORAGE_ROOT: str = os.getenv("STORAGE_ROOT", str(_default_storage))
    
    # Security & JWT
    JWT_SECRET: str = os.getenv("JWT_SECRET", "vrsec_incubation_super_secret_local_jwt_key_2026")
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days
    
    # Kiosk Hardware Live Attendance Guard Header
    KIOSK_API_KEY: str = os.getenv("KIOSK_API_KEY", "vrsec_kiosk_attendance_sec_key_2026")
    
    # Static Assets Directory (Frontend dist or backend/static)
    STATIC_DIR: str = os.getenv("STATIC_DIR", str(_default_static))

settings = Settings()
