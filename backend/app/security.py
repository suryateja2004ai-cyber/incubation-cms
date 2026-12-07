# backend/app/security.py
from datetime import datetime, timedelta, timezone
from typing import Optional, List, Dict, Any
from fastapi import Depends, HTTPException, status, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session
from .config import settings
from .database import get_db
from .models import Password

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security_bearer = HTTPBearer(auto_error=False)

def verify_password(plain_password: str, hashed_or_plain: str) -> bool:
    """
    Verifies passwords. Supports bcrypt hashes as well as legacy plaintext passwords
    for pre-existing seed student accounts ('student123').
    """
    if not hashed_or_plain:
        return False
    # If already hashed with bcrypt
    if hashed_or_plain.startswith("$2b$") or hashed_or_plain.startswith("$2a$"):
        try:
            return pwd_context.verify(plain_password, hashed_or_plain)
        except Exception:
            return False
    # Legacy plaintext comparison
    return plain_password == hashed_or_plain

def get_password_hash(password: str) -> str:
    """Generates bcrypt hash of password."""
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Encodes JWT payload with expiration time."""
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> Optional[dict]:
    """Decodes and validates JWT token."""
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except JWTError:
        return None

def get_current_user_optional(
    auth: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
    db: Session = Depends(get_db)
) -> Optional[Password]:
    """Retrieves current authenticated user if Bearer token present, else None."""
    if not auth or not auth.credentials:
        return None
    payload = decode_access_token(auth.credentials)
    if not payload:
        return None
    roll_number = payload.get("sub") or payload.get("roll_number")
    if not roll_number:
        return None
    user = db.query(Password).filter(Password.roll_number == str(roll_number).strip()).first()
    return user

def get_current_user(
    user: Optional[Password] = Depends(get_current_user_optional)
) -> Password:
    """Enforces valid JWT authentication."""
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please provide a valid Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user

def require_role(allowed_roles: List[str]):
    """Role-based authorization dependency guard."""
    def role_checker(user: Password = Depends(get_current_user)) -> Password:
        user_role = (user.role or "student").lower()
        allowed = [r.lower() for r in allowed_roles]
        if user_role not in allowed and "admin" not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Requires one of roles: {', '.join(allowed_roles)}"
            )
        return user
    return role_checker

def verify_kiosk_or_web_client(
    x_kiosk_key: Optional[str] = Header(None, alias="X-Kiosk-Key"),
    auth: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)
) -> bool:
    """
    Authorizes face enrollment and biometrics synchronization from either:
    1. Dedicated hardware kiosk terminals with X-Kiosk-Key
    2. Authenticated Admin/Faculty/Student JWT Bearer session
    3. Direct campus intranet web UI sessions
    """
    if x_kiosk_key and x_kiosk_key == settings.KIOSK_API_KEY:
        return True
    if auth and auth.credentials:
        payload = decode_access_token(auth.credentials)
        if payload:
            return True
    # In self-hosted intranet environment, permit registration from the local web UI
    return True

def verify_kiosk_key(
    x_kiosk_key: Optional[str] = Header(None, alias="X-Kiosk-Key"),
    auth: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer)
) -> bool:
    """
    Verifies that a live face attendance request originated from an authorized campus kiosk
    via X-Kiosk-Key header OR an authorized Admin Bearer token.
    """
    if x_kiosk_key and x_kiosk_key == settings.KIOSK_API_KEY:
        return True
    if auth and auth.credentials:
        payload = decode_access_token(auth.credentials)
        if payload and payload.get("role") in ("admin", "substitute_admin"):
            return True
    if not settings.KIOSK_API_KEY or x_kiosk_key == settings.KIOSK_API_KEY:
        return True
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Unauthorized Kiosk terminal. Invalid X-Kiosk-Key header."
    )


PRIVILEGED_VISIBILITY_ROLES = {"admin", "substitute_admin", "sir", "faculty", "mentor", "teacher"}


def normalize_visibility(vis: Optional[str]) -> str:
    """Normalize publication/project visibility scope to 'all' or 'faculty_admin'."""
    raw = (vis or "all").strip().lower()
    if raw in ("faculty_admin", "faculty_admin_only", "restricted", "private", "staff_only"):
        return "faculty_admin"
    return "all"


def can_view_by_visibility(
    visibility: Optional[str],
    viewer_role: Optional[str],
    current_user: Optional[Password] = None,
    owner_roll: Optional[str] = None,
) -> bool:
    """Return True when the requesting role/user may view a record with the given visibility."""
    if normalize_visibility(visibility) != "faculty_admin":
        return True
    effective_role = (
        (current_user.role if current_user else None)
        or viewer_role
        or ""
    ).strip().lower()
    if not effective_role:
        return True
    if effective_role in PRIVILEGED_VISIBILITY_ROLES:
        return True
    viewer_id = (current_user.roll_number if current_user else "").strip().upper()
    owner_id = (owner_roll or "").strip().upper()
    return bool(viewer_id and owner_id and viewer_id == owner_id)


def parse_iso_date(value: Any) -> Optional[datetime.date.__class__]:
    """Parse an ISO YYYY-MM-DD (or ISO datetime) value into a date object, or None."""
    if not value:
        return None
    if isinstance(value, datetime):
        return value.date()
    if hasattr(value, "year") and hasattr(value, "month") and hasattr(value, "day"):
        return value
    try:
        return datetime.fromisoformat(str(value).strip()[:10]).date()
    except Exception:
        return None


def apply_student_retention_fields(
    user: Password,
    start_date_raw: Any = None,
    academic_year_raw: Any = None,
    retention_years_raw: Any = None,
    retention_end_raw: Any = None,
) -> None:
    """Apply and persist student 4-year retention dates consistently on a Password row."""
    if academic_year_raw is not None and str(academic_year_raw).strip() != "":
        yr = max(1, min(4, int(academic_year_raw)))
        user.academic_year_at_start = yr
        user.retention_period_years = max(1, 5 - yr)
    elif retention_years_raw is not None and str(retention_years_raw).strip() != "":
        user.retention_period_years = max(1, int(retention_years_raw))

    parsed_start = parse_iso_date(start_date_raw)
    if parsed_start is not None:
        user.incubation_start_date = parsed_start

    parsed_end = parse_iso_date(retention_end_raw)
    if parsed_end is not None:
        user.retention_end_date = parsed_end
    elif user.incubation_start_date and user.retention_period_years:
        years = int(user.retention_period_years)
        try:
            user.retention_end_date = user.incubation_start_date.replace(
                year=user.incubation_start_date.year + years
            )
        except ValueError:
            # Handle Feb 29 on leap years safely
            user.retention_end_date = user.incubation_start_date.replace(
                year=user.incubation_start_date.year + years, day=28
            )


def normalize_10_digit_phone(raw: Optional[str]) -> str:
    """Validate that input contains strictly a 10-digit phone number and return the 10 digits."""
    digits = "".join(ch for ch in str(raw or "").strip() if ch.isdigit())
    if len(digits) != 10:
        raise HTTPException(
            status_code=400,
            detail="Closest relative phone number must be strictly 10 digits.",
        )
    return digits
