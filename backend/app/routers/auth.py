# backend/app/routers/auth.py
import os
from datetime import datetime, date, timedelta, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Header, status
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from ..database import get_db
from ..models import (
    Password,
    StudentFaceEmbedding,
    IssuedComponent,
    OverdueComponent,
    Visit,
    Project,
    ResearchPublication,
    Achievement,
    Complaint,
    StudentAttendance,
    ExamMarksEntry,
)
from ..schemas import LoginRequest, LoginResponse, SignupRequest, UpdateAccountRequest, UserProfile
from ..security import (
    verify_password,
    get_password_hash,
    create_access_token,
    get_current_user,
    get_current_user_optional,
    apply_student_retention_fields,
    normalize_10_digit_phone,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication & Accounts"])

ALLOWED_COLLEGE_DOMAINS = ("vrsiddhartha.ac.in", "siddhartha.edu.in", "vrsec.ac.in")


def is_faculty_role(role: Optional[str]) -> bool:
    return (role or "").strip().lower() in ("faculty", "mentor", "teacher")


def _verify_primary_admin(
    current_user: Optional[Password],
    x_actor_id: Optional[str],
    x_actor_role: Optional[str],
) -> None:
    """Ensures destructive admin actions (such as deleting accounts) are performed strictly by Primary Admin."""
    if current_user is not None:
        role = (current_user.role or "").strip().lower()
        uname = (current_user.roll_number or "").strip().lower()
        if role != "admin" and uname != "admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the Primary Administrator can delete accounts.",
            )
        return

    # Fallback header validation for existing browser sessions
    actor_role = (x_actor_role or "").strip().lower()
    actor_id = (x_actor_id or "").strip().lower()
    if actor_role == "admin" and actor_id == "admin":
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Only the Primary Administrator can delete accounts.",
    )


@router.post("/login", response_model=LoginResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    clean_id = (payload.identifier or payload.username or "").strip()
    if not clean_id or not payload.password:
        return LoginResponse(success=False, error="Please enter roll number / username and password.")

    user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == clean_id.lower()
    ).first()

    if not user:
        return LoginResponse(success=False, error="Record not found. Please register first.")

    if not verify_password(payload.password, user.password):
        return LoginResponse(success=False, error="Wrong password")

    # Generate JWT
    token = create_access_token({
        "sub": user.roll_number,
        "roll_number": user.roll_number,
        "role": user.role or "student",
        "name": user.student_name
    })

    # Check if face biometrics registered
    face_count = db.query(StudentFaceEmbedding).filter(
        func.upper(func.trim(StudentFaceEmbedding.roll_number)) == user.roll_number.upper()
    ).count()

    is_fac = is_faculty_role(user.role)
    profile = UserProfile(
        id=user.id,
        username=user.roll_number,
        rollNumber=user.roll_number if (user.role == "student" or not user.role) else "",
        name=user.student_name,
        role=user.role or "student",
        department=user.department or "ECE",
        branch=user.branch or user.department or "ECE",
        year=None if is_fac else (user.year or user.academic_year_at_start or 2),
        section=None if is_fac else (user.section or "A"),
        mobileNumber=user.phone_number or "",
        email=user.email or "",
        faceRegistered=(face_count > 0),
        hasRecoveryRelativePhone=bool(getattr(user, "recovery_relative_phone_hash", None)),
        isCr=bool(getattr(user, "is_cr", False)) and not is_fac,
    )

    return LoginResponse(
        success=True,
        user=profile,
        token=token,
        message="Logged in successfully"
    )


@router.get("/my-account")
def get_my_account(
    current_user: Password = Depends(get_current_user),
):
    """Returns the currently logged-in user's own account details (including password visibility for their own session)."""
    is_fac = is_faculty_role(current_user.role)
    return {
        "success": True,
        "account": {
            "id": current_user.id,
            "roll_number": current_user.roll_number,
            "student_name": current_user.student_name,
            "email": current_user.email or "",
            "role": current_user.role or "student",
            "department": current_user.department or "ECE",
            "phone_number": current_user.phone_number or "",
            "password": current_user.password or "",
            "year": None if is_fac else current_user.year,
            "section": None if is_fac else current_user.section,
            "has_recovery_relative_phone": bool(getattr(current_user, "recovery_relative_phone_hash", None)),
            "is_cr": bool(getattr(current_user, "is_cr", False)) and not is_fac,
        }
    }


@router.get("/users")
def get_students(db: Session = Depends(get_db)):
    """Returns all students for the CMS directory with face biometrics registration status."""
    students = db.query(Password).filter(
        or_(Password.role == "student", Password.role == None)
    ).order_by(Password.created_at.desc()).all()

    enrolled_rolls = {
        row[0].upper() for row in db.query(StudentFaceEmbedding.roll_number).distinct().all()
    }

    result = []
    for s in students:
        clean_roll = (s.roll_number or "").strip().upper()
        is_face = clean_roll in enrolled_rolls
        result.append({
            "id": s.id,
            "roll_number": s.roll_number,
            "student_name": s.student_name,
            "name": s.student_name,
            "email": s.email or f"{s.roll_number.lower()}@vrsec.ac.in",
            "role": s.role or "student",
            "department": s.department or "ECE",
            "branch": s.branch or s.department or "ECE",
            "year": s.year or s.academic_year_at_start or 2,
            "section": s.section or "A",
            "phone_number": s.phone_number or "",
            "mobile_number": s.phone_number or "",
            "academic_year_at_start": s.academic_year_at_start or 1,
            "incubation_start_date": s.incubation_start_date.isoformat() if s.incubation_start_date else None,
            "retention_period_years": s.retention_period_years or 4,
            "retention_end_date": s.retention_end_date.isoformat() if s.retention_end_date else None,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
            "face_registered": is_face,
            "is_cr": bool(getattr(s, "is_cr", False)),
        })

    return {"success": True, "users": result}


@router.get("/all-accounts")
def get_all_accounts(db: Session = Depends(get_db)):
    """
    Returns all accounts for administration.
    SECURITY RULE: Faculty plaintext passwords are NEVER exposed in Admin / Sub-Admin responses.
    Faculty accounts also have no class/section and no retention plan.
    """
    accounts = db.query(Password).order_by(Password.id.asc()).all()
    enrolled_rolls = {
        row[0].upper() for row in db.query(StudentFaceEmbedding.roll_number).distinct().all()
    }

    result = []
    for acc in accounts:
        clean_roll = (acc.roll_number or "").strip().upper()
        is_face = clean_roll in enrolled_rolls
        is_fac = is_faculty_role(acc.role)
        result.append({
            "id": acc.id,
            "roll_number": acc.roll_number,
            "student_name": acc.student_name,
            "name": acc.student_name,
            "email": acc.email or "",
            "password": "" if is_fac else (acc.password or ""),
            "password_hidden": is_fac,
            "role": acc.role or "student",
            "department": acc.department or "ECE",
            "branch": acc.branch or acc.department or "ECE",
            "year": None if is_fac else (acc.year or acc.academic_year_at_start or 2),
            "section": None if is_fac else (acc.section or "A"),
            "phone_number": acc.phone_number or "",
            "mobile_number": acc.phone_number or "",
            "academic_year_at_start": None if is_fac else acc.academic_year_at_start,
            "incubation_start_date": None if is_fac else (acc.incubation_start_date.isoformat() if acc.incubation_start_date else None),
            "retention_period_years": None if is_fac else acc.retention_period_years,
            "retention_end_date": None if is_fac else (acc.retention_end_date.isoformat() if acc.retention_end_date else None),
            "created_at": acc.created_at.isoformat() if acc.created_at else None,
            "updated_at": acc.updated_at.isoformat() if acc.updated_at else None,
            "face_registered": is_face,
            "has_recovery_relative_phone": bool(getattr(acc, "recovery_relative_phone_hash", None)),
            "is_cr": bool(getattr(acc, "is_cr", False)) and not is_fac,
        })

    return {"success": True, "accounts": result}


def _cascade_rename_student_roll(db: Session, old_roll: str, new_roll: str) -> None:
    """Propagates a student roll number edit across related PostgreSQL and SQLite tables."""
    old_upper = old_roll.strip().upper()
    new_upper = new_roll.strip().upper()
    model_fields = [
        (StudentFaceEmbedding, StudentFaceEmbedding.roll_number),
        (IssuedComponent, IssuedComponent.registration_number),
        (OverdueComponent, OverdueComponent.registration_number),
        (Visit, Visit.student_roll),
        (Project, Project.student_roll),
        (ResearchPublication, ResearchPublication.student_roll),
        (Achievement, Achievement.student_roll),
        (Complaint, Complaint.student_roll),
        (StudentAttendance, StudentAttendance.roll_number),
        (ExamMarksEntry, ExamMarksEntry.roll_number),
    ]
    for model, col in model_fields:
        rows = db.query(model).filter(func.upper(func.trim(col)) == old_upper).all()
        for row in rows:
            setattr(row, col.key, new_upper)
    try:
        from .face import db_manager as face_db_manager, reload_known_faces
        face_db_manager.rename_student_roll(old_upper, new_upper)
        reload_known_faces()
    except Exception as face_ex:
        print(f"[AUTH UPDATE] SQLite biometrics rename notice: {face_ex}")


@router.post("/update-account")
def update_account(payload: UpdateAccountRequest, db: Session = Depends(get_db)):
    """Updates account details and dual-writes student name/roll number to biometrics."""
    clean_roll = payload.roll_number.strip().upper()
    requested_new_roll = (payload.new_roll_number or "").strip().upper()
    if requested_new_roll and len(requested_new_roll) > 50:
        raise HTTPException(status_code=400, detail="Roll Number must be 50 characters or fewer.")

    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()

    target_roll = clean_roll
    if not user:
        target_roll = requested_new_roll or clean_roll
        target_role = (payload.role or "student").strip().lower()
        is_fac = is_faculty_role(target_role)
        user = Password(
            roll_number=target_roll,
            password=payload.password or "student123",
            student_name=payload.student_name or f"Account {target_roll}",
            role=target_role,
            department=payload.department or "ECE",
            branch=payload.branch or payload.department or "ECE",
            year=None if is_fac else (payload.year or 2),
            section=None if is_fac else (payload.section or "A"),
            phone_number=payload.phone_number or "",
            email=payload.email or ("" if is_fac else f"{target_roll.lower()}@vrsec.ac.in"),
            academic_year_at_start=None if is_fac else (payload.academic_year_at_start or 1),
            incubation_start_date=None if is_fac else date.today(),
            retention_period_years=None if is_fac else 4,
            retention_end_date=None if is_fac else date.today().replace(year=date.today().year + 4)
        )
        db.add(user)
    else:
        target_role = (payload.role or user.role or "student").strip().lower()
        is_fac = is_faculty_role(target_role)
        if requested_new_roll and requested_new_roll != clean_roll:
            if target_role != "student" or clean_roll.lower() in ("admin", "subadmin"):
                raise HTTPException(status_code=400, detail="Administrator or faculty identifier cannot be renamed here.")
            duplicate = db.query(Password).filter(
                func.upper(func.trim(Password.roll_number)) == requested_new_roll,
                Password.id != user.id,
            ).first()
            if duplicate:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"Roll Number {requested_new_roll} is already assigned to another account.",
                )
            user.roll_number = requested_new_roll
            _cascade_rename_student_roll(db, clean_roll, requested_new_roll)
            target_roll = requested_new_roll
        if payload.student_name:
            user.student_name = payload.student_name
        if payload.email is not None:
            clean_email = payload.email.strip()
            user.email = clean_email
        if payload.relative_phone is not None and is_fac:
            if getattr(user, "recovery_relative_phone_hash", None):
                raise HTTPException(
                    status_code=400,
                    detail="Closest relative phone number is already locked and cannot be viewed or changed.",
                )
            digits = normalize_10_digit_phone(payload.relative_phone)
            user.recovery_relative_phone_hash = get_password_hash(digits)
        if payload.department:
            user.department = payload.department
        if payload.branch:
            user.branch = payload.branch
        if payload.phone_number is not None:
            user.phone_number = payload.phone_number
        if payload.password:
            user.password = payload.password
        if payload.role:
            user.role = target_role

        if is_fac:
            # Ensure faculty strictly never hold class/section/retention values
            user.year = None
            user.section = None
            user.academic_year_at_start = None
            user.incubation_start_date = None
            user.retention_period_years = None
            user.retention_end_date = None
            user.is_cr = False
        else:
            if payload.year is not None:
                user.year = payload.year
            if payload.section:
                user.section = payload.section
            if payload.is_cr is not None:
                user.is_cr = bool(payload.is_cr)
            if payload.academic_year_at_start or payload.incubation_start_date:
                apply_student_retention_fields(
                    user,
                    start_date_raw=payload.incubation_start_date,
                    academic_year_raw=payload.academic_year_at_start,
                )

    # Dual-sync name to biometrics for non-faculty
    if payload.student_name:
        embeddings = db.query(StudentFaceEmbedding).filter(
            func.upper(func.trim(StudentFaceEmbedding.roll_number)) == target_roll
        ).all()
        for emb in embeddings:
            emb.student_name = payload.student_name

    db.commit()
    db.refresh(user)

    return {
        "success": True,
        "message": "Account details updated successfully in local PostgreSQL!",
        "account": {
            "id": user.id,
            "roll_number": user.roll_number,
            "student_name": user.student_name,
            "department": user.department,
            "email": user.email,
            "role": user.role,
        }
    }


@router.post("/signup")
def signup(
    payload: SignupRequest,
    x_actor_role: Optional[str] = Header(None, alias="X-Actor-Role"),
    current_user: Optional[Password] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    clean_roll = payload.roll_number.strip().upper()
    target_role = (payload.role or "student").strip().lower()
    is_fac = is_faculty_role(target_role)
    clean_email = (payload.email or "").strip().lower()

    # Check if caller is an authenticated Admin / Sub-Admin
    caller_role = ((current_user.role if current_user else x_actor_role) or "").strip().lower()
    is_admin_caller = caller_role in ("admin", "substitute_admin", "sir")

    # 1. Strictly block public creation of Faculty or Admin accounts
    if target_role != "student" and not is_admin_caller:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Faculty and Administrator accounts can only be registered inside the Admin / Sub-Admin panel.",
        )

    existing = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()

    # 2. Prevent public self-registration from overwriting an existing student's password
    if existing and not is_admin_caller:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Roll Number {clean_roll} is already registered. Please sign in or contact Lab Admin for password reset.",
        )

    # 3. Offline VRSEC College Email verification for student self-registration (any roll number allowed)
    if not is_fac and not is_admin_caller:
        if not clean_roll or len(clean_roll) > 50:
            raise HTTPException(status_code=400, detail="Student Roll Number must be between 1 and 50 characters.")
        if "@" not in clean_email:
            raise HTTPException(status_code=400, detail="Please enter your official VRSEC college email.")
        _, email_domain = clean_email.split("@", 1)
        if email_domain not in ALLOWED_COLLEGE_DOMAINS:
            raise HTTPException(
                status_code=400,
                detail="Only official VRSEC college emails (@vrsiddhartha.ac.in, @siddhartha.edu.in, or @vrsec.ac.in) are allowed.",
            )

    rel_hash = None
    if is_fac:
        if not existing:
            digits = normalize_10_digit_phone(payload.relative_phone)
            rel_hash = get_password_hash(digits)
        elif payload.relative_phone:
            digits = normalize_10_digit_phone(payload.relative_phone)
            rel_hash = get_password_hash(digits)

    start_year = None if is_fac else (payload.academic_year_at_start or 1)
    ret_years = None if is_fac else (5 - start_year if start_year and start_year < 5 else 4)

    if existing:
        existing.student_name = payload.student_name
        existing.password = payload.password
        existing.department = payload.department or "ECE"
        existing.branch = payload.branch or payload.department or "ECE"
        existing.phone_number = payload.phone_number or ""
        existing.role = target_role
        if clean_email:
            existing.email = clean_email
        if is_fac:
            existing.year = None
            existing.section = None
            existing.academic_year_at_start = None
            existing.incubation_start_date = None
            existing.retention_period_years = None
            existing.retention_end_date = None
            if rel_hash and not getattr(existing, "recovery_relative_phone_hash", None):
                existing.recovery_relative_phone_hash = rel_hash
        else:
            existing.year = payload.year or 2
            existing.section = payload.section or "A"
            apply_student_retention_fields(
                existing,
                start_date_raw=getattr(payload, "incubation_start_date", None),
                academic_year_raw=payload.academic_year_at_start,
            )
    else:
        new_user = Password(
            roll_number=clean_roll,
            password=payload.password,
            student_name=payload.student_name,
            role=target_role,
            department=payload.department or "ECE",
            branch=payload.branch or payload.department or "ECE",
            year=None if is_fac else (payload.year or 2),
            section=None if is_fac else (payload.section or "A"),
            phone_number=payload.phone_number or "",
            email=clean_email or ("" if is_fac else f"{clean_roll.lower()}@vrsiddhartha.ac.in"),
            recovery_relative_phone_hash=rel_hash,
        )
        if not is_fac:
            apply_student_retention_fields(
                new_user,
                start_date_raw=getattr(payload, "incubation_start_date", None) or date.today(),
                academic_year_raw=start_year,
                retention_years_raw=ret_years,
            )
        db.add(new_user)

    db.commit()
    return {
        "success": True,
        "message": f"{'Faculty' if is_fac else 'Student'} account registered successfully in local database."
    }


@router.delete("/accounts/{roll_number}")
@router.post("/delete-account")
def delete_account(
    roll_number: Optional[str] = None,
    payload: Optional[Dict[str, Any]] = None,
    x_actor_id: Optional[str] = Header(None, alias="X-Actor-Id"),
    x_actor_role: Optional[str] = Header(None, alias="X-Actor-Role"),
    current_user: Optional[Password] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """Deletes a faculty (or non-primary-admin) account. Strictly restricted to Primary Admin."""
    _verify_primary_admin(current_user, x_actor_id, x_actor_role)

    target_id = (roll_number or (payload or {}).get("roll_number") or "").strip()
    if not target_id:
        raise HTTPException(status_code=400, detail="Account identifier is required.")

    if target_id.lower() in ("admin", "subadmin"):
        raise HTTPException(status_code=400, detail="Core administrator accounts cannot be deleted.")

    user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == target_id.lower()
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account not found.")

    deleted_name = user.student_name
    deleted_roll = (user.roll_number or "").strip().upper()
    user_role = (user.role or "student").strip().lower()

    if user_role == "student":
        active_loans = db.query(IssuedComponent).filter(
            func.upper(func.trim(IssuedComponent.registration_number)) == deleted_roll,
            IssuedComponent.status.in_(["issued", "partially_returned", "overdue"]),
        ).count()
        if active_loans > 0:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot delete {deleted_name} ({deleted_roll}): {active_loans} unreturned hardware loan(s) still active.",
            )

        db.query(StudentFaceEmbedding).filter(
            func.upper(func.trim(StudentFaceEmbedding.roll_number)) == deleted_roll
        ).delete(synchronize_session=False)
        db.query(StudentAttendance).filter(
            func.upper(func.trim(StudentAttendance.roll_number)) == deleted_roll
        ).delete(synchronize_session=False)
        db.query(ExamMarksEntry).filter(
            func.upper(func.trim(ExamMarksEntry.roll_number)) == deleted_roll
        ).delete(synchronize_session=False)

        try:
            from .face import db_manager as face_db_manager, reload_known_faces
            face_db_manager.delete_student_biometrics(deleted_roll)
            reload_known_faces()
        except Exception as face_ex:
            print(f"[AUTH DELETE] SQLite biometrics cleanup notice: {face_ex}")

    db.delete(user)
    db.commit()

    return {
        "success": True,
        "message": f"Account {deleted_name} ({deleted_roll}) deleted by Primary Administrator.",
        "deleted": deleted_roll
    }


@router.get("/admin/recovery-status")
def get_admin_recovery_status(db: Session = Depends(get_db)):
    """Returns whether the Primary Admin has already locked an Uploaded closest-relative recovery number."""
    admin_user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == "admin"
    ).first()
    return {
        "success": True,
        "has_recovery_phone": bool(
            admin_user and getattr(admin_user, "recovery_relative_phone_hash", None)
        ),
    }


@router.post("/admin/reset-password-offline")
def reset_admin_password_offline(payload: Dict[str, Any], db: Session = Depends(get_db)):
    """
    Offline Primary Admin password reset:
    - Before server deployment lock ('not_uploaded' while no recovery number exists yet):
      allows direct reset for testing.
    - When 'uploaded' (or once already locked with a closest relative phone hash):
      requires the 10-digit closest relative phone number. The first 'uploaded' reset hashes
      & locks that number permanently; every reset afterward verifies against that hash
      and rejects 'not_uploaded'.
    """
    identifier = str(payload.get("identifier", "admin")).strip().lower()
    if identifier != "admin":
        raise HTTPException(
            status_code=403,
            detail="Self-service Admin recovery is strictly reserved for the Primary Administrator.",
        )

    mode = str(payload.get("mode", "")).strip().lower()
    relative_phone = str(payload.get("relative_phone", "")).strip()
    new_password = str(payload.get("new_password", "")).strip()

    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    admin_user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == "admin"
    ).first()
    if not admin_user:
        raise HTTPException(status_code=404, detail="Primary Admin account not found.")

    stored_hash = getattr(admin_user, "recovery_relative_phone_hash", None)
    if stored_hash:
        # Already uploaded & locked — strictly require the saved 10-digit closest relative phone
        if mode == "not_uploaded":
            raise HTTPException(
                status_code=403,
                detail="This portal is already locked in Uploaded mode. Enter your 10-digit closest relative phone number to reset the Admin password.",
            )
        digits = normalize_10_digit_phone(relative_phone)
        if not verify_password(digits, stored_hash):
            raise HTTPException(
                status_code=400,
                detail="Incorrect closest relative 10-digit phone number. Admin account cannot be opened without this exact number.",
            )
        admin_user.password = new_password
        db.commit()
        return {
            "success": True,
            "has_recovery_phone": True,
            "message": "Admin password updated successfully! You can now log in below.",
        }

    # Not yet locked in PostgreSQL: user chooses 'not_uploaded' (testing) or 'uploaded' (sets & locks 10-digit phone)
    if mode == "not_uploaded":
        admin_user.password = new_password
        db.commit()
        return {
            "success": True,
            "has_recovery_phone": False,
            "message": "Admin password updated (Not Uploaded / Testing mode). You can now log in below.",
        }

    if mode == "uploaded":
        digits = normalize_10_digit_phone(relative_phone)
        admin_user.recovery_relative_phone_hash = get_password_hash(digits)
        admin_user.password = new_password
        db.commit()
        return {
            "success": True,
            "has_recovery_phone": True,
            "message": "Admin password updated and closest relative 10-digit recovery number locked for server deployment!",
        }

    raise HTTPException(
        status_code=400,
        detail="Please choose whether this website is Uploaded in the server or Not Uploaded.",
    )


@router.post("/faculty/set-recovery-phone")
def set_faculty_recovery_phone(
    payload: Dict[str, Any],
    current_user: Optional[Password] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    """
    One-time setup for a faculty member's closest relative 10-digit recovery phone number
    if it has not been set yet (e.g. legacy or auto-provisioned accounts).
    Stores ONLY an irreversible bcrypt hash; no one (Admin, Sub-Admin, or Faculty) can retrieve it.
    """
    identifier = str(payload.get("identifier", "")).strip()
    if not identifier and current_user:
        identifier = current_user.roll_number
    if not identifier:
        raise HTTPException(status_code=400, detail="Faculty ID is required.")

    user = db.query(Password).filter(
        func.lower(func.trim(Password.role)).in_(["faculty", "mentor", "teacher"]),
        func.lower(func.trim(Password.roll_number)) == identifier.lower(),
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="Faculty account not found.")

    is_same_jwt = bool(
        current_user and current_user.roll_number.strip().upper() == user.roll_number.strip().upper()
    )
    if not is_same_jwt:
        supplied_pwd = str(payload.get("password", "")).strip()
        if not supplied_pwd or not verify_password(supplied_pwd, user.password):
            raise HTTPException(status_code=401, detail="Valid password authentication is required.")

    if getattr(user, "recovery_relative_phone_hash", None):
        raise HTTPException(
            status_code=400,
            detail="Closest relative phone number is already locked and cannot be viewed or overwritten.",
        )

    digits = normalize_10_digit_phone(payload.get("relative_phone"))
    user.recovery_relative_phone_hash = get_password_hash(digits)
    db.commit()

    return {
        "success": True,
        "has_recovery_relative_phone": True,
        "message": "Closest relative 10-digit phone number encrypted and locked. Remember it carefully — nobody can view or retrieve it.",
    }


@router.post("/faculty/reset-password-offline")
def reset_faculty_password_offline(payload: Dict[str, Any], db: Session = Depends(get_db)):
    """
    Offline self-service password reset for Faculty using their Faculty ID
    and the encrypted 10-digit closest relative phone number saved at registration.
    """
    identifier = str(payload.get("identifier", "")).strip()
    relative_phone = str(payload.get("relative_phone", "")).strip()
    new_password = str(payload.get("new_password", "")).strip()

    if not identifier:
        raise HTTPException(status_code=400, detail="Faculty / Employee ID is required.")
    digits = normalize_10_digit_phone(relative_phone)
    if len(new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")

    user = db.query(Password).filter(
        func.lower(func.trim(Password.role)).in_(["faculty", "mentor", "teacher"]),
        func.lower(func.trim(Password.roll_number)) == identifier.lower(),
    ).first()

    if not user:
        raise HTTPException(status_code=404, detail="Faculty account not found.")

    stored_hash = getattr(user, "recovery_relative_phone_hash", None)
    if not stored_hash:
        raise HTTPException(
            status_code=400,
            detail="No closest relative recovery phone number was registered on this faculty account.",
        )

    if not verify_password(digits, stored_hash):
        raise HTTPException(
            status_code=400,
            detail="Incorrect closest relative 10-digit phone number. This number cannot be retrieved by anyone.",
        )

    user.password = new_password
    db.commit()

    return {
        "success": True,
        "identifier": user.roll_number,
        "message": "Faculty password updated successfully! You can now sign in with your new password.",
    }


@router.post("/reset-password")
def reset_password(payload: Dict[str, Any], db: Session = Depends(get_db)):
    roll = str(payload.get("roll_number", "")).strip().upper()
    new_pwd = str(payload.get("new_password", "")).strip()
    if not roll or not new_pwd:
        raise HTTPException(status_code=400, detail="Roll number and new password required.")
    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == roll
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="Account record not found.")
    if is_faculty_role(user.role):
        raise HTTPException(
            status_code=403,
            detail="Faculty passwords cannot be viewed or overwritten from Admin/Sub-Admin tables. Faculty must use Offline Closest Relative Phone verification on their login screen."
        )
    user.password = new_pwd
    db.commit()
    return {"success": True, "message": f"Password reset for {roll}."}


@router.get("/faculty-lookup/{employee_id}")
def lookup_registered_faculty(employee_id: str, db: Session = Depends(get_db)):
    """
    Looks up a registered faculty member by Employee ID for Lab Entry/Exit station.
    Returns safe profile info ONLY (never exposes passwords). Unregistered IDs return found=False.
    """
    clean_emp = (employee_id or "").strip()
    if not clean_emp:
        return {"found": False, "detail": "Employee ID is required."}

    user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == clean_emp.lower(),
        func.lower(func.trim(Password.role)).in_(["faculty", "mentor", "teacher"]),
    ).first()

    if not user:
        return {
            "found": False,
            "detail": f"Employee ID '{clean_emp}' is not a registered faculty account. Please record attendance in Visitor Attendance.",
        }

    return {
        "found": True,
        "faculty": {
            "employee_id": user.roll_number,
            "rollNumber": user.roll_number,
            "name": user.student_name,
            "department": user.department or "Academic Department",
            "role": user.role,
        },
    }