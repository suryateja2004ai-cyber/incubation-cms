# backend/app/routers/exams.py
# Standalone Exam Marks Portal Backend Module
# Features:
# - Faculty Session Management with Dynamic Questions Schema & 4-Digit Classroom PIN
# - Automatic ascending Roll Number roster pre-population from PostgreSQL (Zero Excel upload needed)
# - Hybrid Student Authentication (Incubation Password OR Guest Name fallback) with Single-Row Entry
# - Chronological Single-Sheet OpenPyXL Excel Export (.xlsx)

import io
import random
from copy import copy
from datetime import datetime
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, and_

from ..database import get_db
from ..models import ExamSession, ExamMarksEntry, Password
from ..security import verify_password

# OpenPyXL for beautiful, styled .xlsx generation
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

router = APIRouter(prefix="/api/exams", tags=["Exam Marks Portal"])

# ----------------- SCHEMAS -----------------
class QuestionItem(BaseModel):
    id: str
    label: str
    max_marks: float

class CreateExamSessionRequest(BaseModel):
    employee_id: str
    subject_code: str
    branch: str
    year: int
    section: str
    exam_name: str
    questions_schema: List[QuestionItem]

class FacultyLoginRequest(BaseModel):
    employee_id: str
    password: str
    subject_code: str

class StudentVerifyRequest(BaseModel):
    roll_number: str
    classroom_pin: str
    password: Optional[str] = None
    guest_name: Optional[str] = None

class StudentSubmitMarksRequest(BaseModel):
    roll_number: str
    classroom_pin: str
    question_marks: Dict[str, float]
    student_name: Optional[str] = None

class UpdateSingleEntryMarksRequest(BaseModel):
    question_marks: Dict[str, float]
    student_name: Optional[str] = None


# ----------------- FACULTY ENDPOINTS -----------------

@router.post("/faculty/login")
def faculty_login(payload: FacultyLoginRequest, db: Session = Depends(get_db)):
    """
    Authenticates faculty using Employee ID and Password.
    Checks against PostgreSQL passwords table. If account exists, verifies password.
    If the account does not exist yet, auto-provisions a faculty record so new teachers can begin immediately.
    """
    clean_emp = payload.employee_id.strip()
    clean_subj = payload.subject_code.strip().upper()

    if not clean_emp or not payload.password or not clean_subj:
        raise HTTPException(status_code=400, detail="Employee ID, Password, and Subject Code are required.")

    # Check if faculty user exists in passwords table
    user = db.query(Password).filter(
        func.lower(func.trim(Password.roll_number)) == clean_emp.lower()
    ).first()

    if user:
        if not verify_password(payload.password, user.password):
            raise HTTPException(status_code=401, detail="Invalid password for this Employee ID.")
        faculty_name = user.student_name
        faculty_email = user.email or ""
        faculty_department = user.department or "Academic Department"
        has_recovery = bool(getattr(user, "recovery_relative_phone_hash", None))
    else:
        # Auto-provision faculty member so teachers can start without manual admin registration
        faculty_name = f"Prof. {clean_emp}"
        faculty_email = f"{clean_emp.lower()}@vrsec.ac.in"
        faculty_department = "Academic Department"
        new_faculty = Password(
            roll_number=clean_emp,
            password=payload.password,
            student_name=faculty_name,
            role="faculty",
            department=faculty_department,
            branch="ECE",
            year=None,
            section=None,
            academic_year_at_start=None,
            incubation_start_date=None,
            retention_period_years=None,
            retention_end_date=None,
            email=faculty_email
        )
        db.add(new_faculty)
        db.commit()
        has_recovery = False

    return {
        "success": True,
        "employee_id": clean_emp,
        "subject_code": clean_subj,
        "faculty_name": faculty_name,
        "faculty_email": faculty_email,
        "faculty_department": faculty_department,
        "has_recovery_relative_phone": has_recovery,
        "message": f"Welcome, {faculty_name} ({clean_subj})"
    }


@router.post("/sessions")
def create_exam_session(payload: CreateExamSessionRequest, db: Session = Depends(get_db)):
    """
    Creates a new exam session and generates a random 4-digit PIN.
    Starts empty — ONLY students who log in with the PIN and enter their marks
    will appear in the website table and exported Excel sheet (sorted ascending by Roll Number).
    """
    clean_emp = payload.employee_id.strip()
    clean_subj = payload.subject_code.strip().upper()
    clean_branch = payload.branch.strip().upper()
    clean_sec = payload.section.strip().upper()
    clean_name = payload.exam_name.strip()

    if not payload.questions_schema:
        raise HTTPException(status_code=400, detail="At least one question is required in the schema.")

    # Generate random unique 4-digit PIN (1000 - 9999)
    pin = f"{random.randint(1000, 9999)}"

    # Create empty session (zero pre-populated CMS students)
    session = ExamSession(
        employee_id=clean_emp,
        subject_code=clean_subj,
        branch=clean_branch,
        year=payload.year,
        section=clean_sec,
        exam_name=clean_name,
        questions_schema=[q.model_dump() for q in payload.questions_schema],
        classroom_pin=pin,
        is_active=True
    )
    db.add(session)
    db.commit()
    db.refresh(session)

    return {
        "success": True,
        "message": f"Exam session '{clean_name}' created successfully with PIN {pin}. Only students who enter their marks will appear in the register.",
        "session": {
            "id": session.id,
            "employee_id": session.employee_id,
            "subject_code": session.subject_code,
            "branch": session.branch,
            "year": session.year,
            "section": session.section,
            "exam_name": session.exam_name,
            "questions_schema": session.questions_schema,
            "classroom_pin": session.classroom_pin,
            "is_active": session.is_active,
            "created_at": session.created_at.isoformat() if session.created_at else None,
            "prepopulated_count": 0
        }
    }


@router.get("/sessions")
def list_faculty_sessions(
    employee_id: str = Query(...),
    subject_code: str = Query(...),
    db: Session = Depends(get_db)
):
    """
    Returns all exam sessions created by the teacher for a given Subject Code,
    ordered by creation date (newest first for dashboard listing).
    """
    sessions = db.query(ExamSession).filter(
        func.lower(func.trim(ExamSession.employee_id)) == employee_id.strip().lower(),
        func.upper(func.trim(ExamSession.subject_code)) == subject_code.strip().upper()
    ).order_by(ExamSession.created_at.desc()).all()

    result = []
    for s in sessions:
        entries_count = db.query(ExamMarksEntry).filter(ExamMarksEntry.exam_session_id == s.id).count()
        filled_count = db.query(ExamMarksEntry).filter(
            ExamMarksEntry.exam_session_id == s.id,
            ExamMarksEntry.total_marks > 0
        ).count()
        result.append({
            "id": s.id,
            "employee_id": s.employee_id,
            "subject_code": s.subject_code,
            "branch": s.branch,
            "year": s.year,
            "section": s.section,
            "exam_name": s.exam_name,
            "questions_schema": s.questions_schema,
            "classroom_pin": s.classroom_pin,
            "is_active": s.is_active,
            "created_at": s.created_at.isoformat() if s.created_at else None,
            "total_students": entries_count,
            "filled_students": filled_count
        })

    return {"success": True, "sessions": result}


@router.get("/sessions/{session_id}")
def get_session_details(session_id: int, db: Session = Depends(get_db)):
    """
    Returns full session details and all student marks entries in ascending Roll Number order.
    """
    session = db.query(ExamSession).filter(ExamSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Exam session not found.")

    entries = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id == session.id
    ).order_by(ExamMarksEntry.roll_number.asc()).all()

    return {
        "success": True,
        "session": {
            "id": session.id,
            "employee_id": session.employee_id,
            "subject_code": session.subject_code,
            "branch": session.branch,
            "year": session.year,
            "section": session.section,
            "exam_name": session.exam_name,
            "questions_schema": session.questions_schema,
            "classroom_pin": session.classroom_pin,
            "is_active": session.is_active,
            "created_at": session.created_at.isoformat() if session.created_at else None,
        },
        "entries": [
            {
                "id": e.id,
                "roll_number": e.roll_number,
                "student_name": e.student_name,
                "question_marks": e.question_marks or {},
                "total_marks": float(e.total_marks or 0.0),
                "is_locked": e.is_locked,
                "updated_at": e.updated_at.isoformat() if e.updated_at else None
            }
            for e in entries
        ]
    }


@router.put("/sessions/{session_id}/toggle-active")
def toggle_session_active(session_id: int, db: Session = Depends(get_db)):
    """Toggles session active status (Open / Closed for submissions)."""
    session = db.query(ExamSession).filter(ExamSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Exam session not found.")

    session.is_active = not session.is_active
    db.commit()
    db.refresh(session)
    status_str = "open for student entry" if session.is_active else "closed"
    return {"success": True, "is_active": session.is_active, "message": f"Session is now {status_str}."}


@router.put("/sessions/{session_id}/lock-entry/{entry_id}")
def toggle_entry_lock(session_id: int, entry_id: int, db: Session = Depends(get_db)):
    """Toggles lock status on a single student's entry."""
    entry = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.id == entry_id,
        ExamMarksEntry.exam_session_id == session_id
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Marks entry not found.")

    entry.is_locked = not entry.is_locked
    db.commit()
    db.refresh(entry)
    return {"success": True, "entry_id": entry.id, "is_locked": entry.is_locked}


@router.put("/sessions/{session_id}/lock-all")
def lock_all_entries(session_id: int, lock: bool = True, db: Session = Depends(get_db)):
    """Locks or unlocks all student entries for this exam session."""
    session = db.query(ExamSession).filter(ExamSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Exam session not found.")

    db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id == session_id
    ).update({"is_locked": lock})
    db.commit()

    return {"success": True, "locked_all": lock, "message": f"All student entries {'locked' if lock else 'unlocked'}."}


@router.put("/sessions/{session_id}/entries/{entry_id}")
def faculty_update_entry(
    session_id: int,
    entry_id: int,
    payload: UpdateSingleEntryMarksRequest,
    db: Session = Depends(get_db)
):
    """Allows teacher to manually override or correct any student's marks or name."""
    entry = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.id == entry_id,
        ExamMarksEntry.exam_session_id == session_id
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Marks entry not found.")

    if payload.student_name:
        entry.student_name = payload.student_name.strip()

    entry.question_marks = payload.question_marks
    entry.total_marks = round(sum(float(v or 0) for v in payload.question_marks.values()), 2)
    entry.updated_at = func.now()

    db.commit()
    db.refresh(entry)

    return {
        "success": True,
        "entry": {
            "id": entry.id,
            "roll_number": entry.roll_number,
            "student_name": entry.student_name,
            "question_marks": entry.question_marks,
            "total_marks": float(entry.total_marks),
            "is_locked": entry.is_locked
        }
    }


@router.delete("/sessions/{session_id}")
def delete_exam_session(session_id: int, db: Session = Depends(get_db)):
    """Deletes an exam session and cascades deletion of its marks entries."""
    session = db.query(ExamSession).filter(ExamSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Exam session not found.")

    db.delete(session)
    db.commit()
    return {"success": True, "message": "Exam session deleted successfully."}


# ----------------- STUDENT ENDPOINTS -----------------

@router.post("/student/verify-session")
def student_verify_session(payload: StudentVerifyRequest, db: Session = Depends(get_db)):
    """
    Hybrid Student Login:
    - Verifies Classroom PIN against active ExamSession.
    - If student exists in PostgreSQL passwords table: verifies password (if provided) and resolves name.
    - If student is not registered in Incubation CMS yet: accepts guest entry with guest_name (fallback),
      without polluting the Incubation CMS student directory.
    - Does NOT insert a row into exam_marks_entries until the student actually submits marks.
    - Returns ONLY the student's own single row preview and questions schema.
    """
    clean_roll = payload.roll_number.strip().upper()
    clean_pin = payload.classroom_pin.strip()

    if not clean_roll or not clean_pin:
        raise HTTPException(status_code=400, detail="Roll Number and 4-Digit Classroom PIN are required.")

    # 1. Find active exam session with matching PIN
    session = db.query(ExamSession).filter(
        ExamSession.classroom_pin == clean_pin,
        ExamSession.is_active == True
    ).order_by(ExamSession.id.desc()).first()

    if not session:
        raise HTTPException(status_code=404, detail="Invalid PIN or no active exam session found for this PIN.")

    # 2. Check existing marks entry first (in case guest already submitted in this session)
    entry = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id == session.id,
        ExamMarksEntry.roll_number == clean_roll
    ).first()

    # 3. Check student credentials in PostgreSQL passwords table
    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()

    student_name = ""
    if user:
        if payload.password:
            if not verify_password(payload.password, user.password):
                raise HTTPException(status_code=401, detail="Incorrect Incubation CMS password for this Roll Number.")
        student_name = user.student_name
    elif entry:
        student_name = entry.student_name
    else:
        # Fallback guest entry
        if not payload.guest_name or not payload.guest_name.strip():
            return {
                "success": False,
                "needs_guest_name": True,
                "message": f"Roll Number {clean_roll} is not registered in Incubation CMS. Please enter your Full Name to proceed."
            }
        student_name = payload.guest_name.strip()

    initial_marks = {q["id"]: 0.0 for q in (session.questions_schema or [])}

    return {
        "success": True,
        "session": {
            "id": session.id,
            "subject_code": session.subject_code,
            "exam_name": session.exam_name,
            "branch": session.branch,
            "year": session.year,
            "section": session.section,
            "questions_schema": session.questions_schema,
            "classroom_pin": session.classroom_pin,
            "is_active": session.is_active
        },
        "student_entry": {
            "id": entry.id if entry else None,
            "roll_number": clean_roll,
            "student_name": entry.student_name if entry else student_name,
            "question_marks": (entry.question_marks or {}) if entry else initial_marks,
            "total_marks": float(entry.total_marks or 0.0) if entry else 0.0,
            "is_locked": entry.is_locked if entry else False,
            "is_cr": bool(getattr(user, "is_cr", False)) if user else False,
            "has_account": bool(user),
            "branch": (user.branch or user.department or session.branch) if user else session.branch,
            "year": int(user.year or user.academic_year_at_start or session.year) if user else session.year,
            "section": (user.section or session.section) if user else session.section,
        }
    }


@router.put("/sessions/{session_id}/student-entry")
def student_submit_marks(
    session_id: int,
    payload: StudentSubmitMarksRequest,
    db: Session = Depends(get_db)
):
    """
    Single-Row Entry:
    Creates or updates the student's row in exam_marks_entries ONLY when they submit marks.
    Validates that:
    - Session is active and PIN matches.
    - Entry is not locked.
    - Marks for any question do not exceed question's max_marks.
    - Computes total_marks and persists to PostgreSQL.
    """
    clean_roll = payload.roll_number.strip().upper()
    clean_pin = payload.classroom_pin.strip()

    session = db.query(ExamSession).filter(ExamSession.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Exam session not found.")
    if not session.is_active:
        raise HTTPException(status_code=400, detail="This exam session has been closed by the faculty.")
    if session.classroom_pin != clean_pin:
        raise HTTPException(status_code=401, detail="Invalid classroom PIN.")

    entry = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id == session.id,
        ExamMarksEntry.roll_number == clean_roll
    ).first()

    if entry and entry.is_locked:
        raise HTTPException(status_code=403, detail="Your marks entry has been locked by the faculty.")

    # Validate marks against questions schema max_marks
    schema_map = {q["id"]: float(q.get("max_marks", 100)) for q in (session.questions_schema or [])}
    validated_marks = {}
    total = 0.0

    for qid, val in payload.question_marks.items():
        try:
            m = float(val) if val is not None else 0.0
        except (ValueError, TypeError):
            m = 0.0

        if m < 0:
            m = 0.0
        max_m = schema_map.get(qid, 100.0)
        if m > max_m:
            raise HTTPException(
                status_code=400,
                detail=f"Marks for question {qid.upper()} cannot exceed maximum of {max_m} (entered: {m})."
            )
        validated_marks[qid] = round(m, 2)
        total += validated_marks[qid]

    if not entry:
        resolved_name = (payload.student_name or "").strip()
        if not resolved_name:
            user = db.query(Password).filter(
                func.upper(func.trim(Password.roll_number)) == clean_roll
            ).first()
            resolved_name = user.student_name if user else f"Student {clean_roll}"
        entry = ExamMarksEntry(
            exam_session_id=session.id,
            roll_number=clean_roll,
            student_name=resolved_name,
            question_marks=validated_marks,
            total_marks=round(total, 2),
            is_locked=False
        )
        db.add(entry)
    else:
        if payload.student_name and payload.student_name.strip():
            entry.student_name = payload.student_name.strip()
        entry.question_marks = validated_marks
        entry.total_marks = round(total, 2)
        entry.updated_at = func.now()

    db.commit()
    db.refresh(entry)

    return {
        "success": True,
        "message": "Marks saved successfully!",
        "student_entry": {
            "id": entry.id,
            "roll_number": entry.roll_number,
            "student_name": entry.student_name,
            "question_marks": entry.question_marks,
            "total_marks": float(entry.total_marks),
            "is_locked": entry.is_locked,
            "updated_at": entry.updated_at.isoformat() if entry.updated_at else None
        }
    }


# ----------------- CHRONOLOGICAL SINGLE-SHEET EXCEL EXPORT -----------------

@router.get("/export/excel")
def export_consolidated_excel(
    employee_id: str = Query(...),
    subject_code: str = Query(...),
    session_id: Optional[int] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Single-Sheet Chronological Excel Export (.xlsx):
    - One single worksheet sorted in ascending Roll Number order.
    - ONLY students who actually entered their marks in ExamMarksEntry appear in the sheet.
    - Columns: S.No, Roll Number, Student Name, followed horizontally by conducted exam(s)
      arranged chronologically (created_at ASC), showing each question mark and exam total.
    """
    clean_emp = employee_id.strip()
    clean_subj = subject_code.strip().upper()

    # Query exam sessions for this faculty & subject, ordered by created_at ASC
    query = db.query(ExamSession).filter(
        func.lower(func.trim(ExamSession.employee_id)) == clean_emp.lower(),
        func.upper(func.trim(ExamSession.subject_code)) == clean_subj
    )
    if session_id is not None:
        query = query.filter(ExamSession.id == session_id)
    sessions = query.order_by(ExamSession.created_at.asc()).all()

    if not sessions:
        raise HTTPException(
            status_code=404,
            detail=f"No exam sessions found for Subject Code '{clean_subj}' and Faculty ID '{clean_emp}'."
        )

    # Collect ONLY students who actually entered marks (no CMS roster pre-population)
    session_ids = [s.id for s in sessions]
    entries = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id.in_(session_ids)
    ).all()

    # Map student roll_number -> {student_name, sessions: {session_id: entry}}
    students_map: Dict[str, Dict[str, Any]] = {}
    for e in entries:
        roll = e.roll_number.strip().upper()
        if roll not in students_map:
            students_map[roll] = {
                "roll_number": roll,
                "student_name": e.student_name.strip(),
                "sessions": {}
            }
        students_map[roll]["sessions"][e.exam_session_id] = e

    # Sort students strictly in ascending Roll Number order
    sorted_students = sorted(students_map.values(), key=lambda x: x["roll_number"])

    # Build OpenPyXL Workbook
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = f"{clean_subj} Marks Register"

    # Styling Palettes
    header_font_title = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
    header_font_meta = Font(name="Calibri", size=10, bold=True, color="1E293B")
    exam_header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sub_header_font = Font(name="Calibri", size=9, bold=True, color="0F172A")
    data_font = Font(name="Calibri", size=10, color="000000")
    total_font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")

    fill_title = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")       # Navy Blue
    fill_meta = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")         # Slate 100
    fill_sub = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")          # Slate 200
    fill_total = PatternFill(start_color="EFF6FF", end_color="EFF6FF", fill_type="solid")        # Blue 50

    # Distinct header fills for each chronological exam (cycles gracefully)
    exam_colors = [
        "2563EB",  # Royal Blue
        "059669",  # Emerald Green
        "7C3AED",  # Violet
        "D97706",  # Amber
        "DC2626",  # Red
        "0891B2",  # Cyan
    ]

    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1")
    )

    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left = Alignment(horizontal="left", vertical="center")
    align_right = Alignment(horizontal="right", vertical="center")

    # Determine total columns count
    # Col 1: S.No, Col 2: Roll Number, Col 3: Student Name
    total_cols = 3
    for s in sessions:
        q_count = len(s.questions_schema or [])
        total_cols += q_count + 1  # questions + Exam Total

    # Row 1: Title Banner
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=total_cols)
    title_cell = ws.cell(row=1, column=1)
    title_cell.value = "VELAGAPUDI RAMAKRISHNA SIDDHARTHA ENGINEERING COLLEGE - CONSOLIDATED EXAM MARKS REGISTER"
    title_cell.font = header_font_title
    title_cell.fill = fill_title
    title_cell.alignment = align_center
    ws.row_dimensions[1].height = 28

    # Row 2: Metadata Subheader
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=total_cols)
    meta_cell = ws.cell(row=2, column=1)
    meta_cell.value = (
        f"Subject Code: {clean_subj}   |   Faculty ID: {clean_emp}   |   "
        f"Total Exams: {len(sessions)}   |   Total Students: {len(sorted_students)}   |   "
        f"Generated: {datetime.now().strftime('%d-%b-%Y %I:%M %p')}"
    )
    meta_cell.font = header_font_meta
    meta_cell.fill = fill_meta
    meta_cell.alignment = align_center
    ws.row_dimensions[2].height = 20

    # Row 3 & 4: Headers
    # S.No
    ws.merge_cells(start_row=3, start_column=1, end_row=4, end_column=1)
    c_sno = ws.cell(row=3, column=1, value="S.No")
    c_sno.font = sub_header_font
    c_sno.fill = fill_sub
    c_sno.alignment = align_center
    c_sno.border = thin_border

    # Roll Number
    ws.merge_cells(start_row=3, start_column=2, end_row=4, end_column=2)
    c_roll = ws.cell(row=3, column=2, value="Roll Number")
    c_roll.font = sub_header_font
    c_roll.fill = fill_sub
    c_roll.alignment = align_center
    c_roll.border = thin_border

    # Student Name
    ws.merge_cells(start_row=3, start_column=3, end_row=4, end_column=3)
    c_name = ws.cell(row=3, column=3, value="Student Name")
    c_name.font = sub_header_font
    c_name.fill = fill_sub
    c_name.alignment = align_center
    c_name.border = thin_border

    col_idx = 4
    for idx, s in enumerate(sessions):
        questions = s.questions_schema or []
        span = len(questions) + 1  # questions + Total
        exam_color = exam_colors[idx % len(exam_colors)]
        exam_fill = PatternFill(start_color=exam_color, end_color=exam_color, fill_type="solid")

        # Row 3: Exam Super Header
        ws.merge_cells(start_row=3, start_column=col_idx, end_row=3, end_column=col_idx + span - 1)
        exam_cell = ws.cell(row=3, column=col_idx)
        created_str = s.created_at.strftime('%d/%m') if s.created_at else ""
        exam_cell.value = f"{s.exam_name} ({s.branch}-{s.year}{s.section}) [{created_str}]"
        exam_cell.font = exam_header_font
        exam_cell.fill = exam_fill
        exam_cell.alignment = align_center

        for c in range(col_idx, col_idx + span):
            ws.cell(row=3, column=c).border = thin_border

        # Row 4: Question Subheaders
        sub_col = col_idx
        for q in questions:
            q_cell = ws.cell(row=4, column=sub_col)
            q_cell.value = f"{q.get('label', q.get('id', 'Q'))}\n(Max {q.get('max_marks', '')})"
            q_cell.font = sub_header_font
            q_cell.fill = fill_sub
            q_cell.alignment = align_center
            q_cell.border = thin_border
            sub_col += 1

        # Total column for this exam
        tot_cell = ws.cell(row=4, column=sub_col)
        tot_cell.value = f"{s.exam_name}\nTOTAL"
        tot_cell.font = sub_header_font
        tot_cell.fill = fill_total
        tot_cell.alignment = align_center
        tot_cell.border = thin_border

        col_idx += span

    ws.row_dimensions[3].height = 24
    ws.row_dimensions[4].height = 28

    # Rows 5+: Student Data Rows in ascending Roll Number order
    current_row = 5
    for s_idx, stud in enumerate(sorted_students, start=1):
        ws.row_dimensions[current_row].height = 19

        # S.No
        c_sno = ws.cell(row=current_row, column=1, value=s_idx)
        c_sno.font = data_font
        c_sno.alignment = align_center
        c_sno.border = thin_border

        # Roll Number
        c_roll = ws.cell(row=current_row, column=2, value=stud["roll_number"])
        c_roll.font = data_font
        c_roll.alignment = align_center
        c_roll.border = thin_border

        # Student Name
        c_name = ws.cell(row=current_row, column=3, value=stud["student_name"])
        c_name.font = data_font
        c_name.alignment = align_left
        c_name.border = thin_border

        col_idx = 4
        for s in sessions:
            questions = s.questions_schema or []
            entry: Optional[ExamMarksEntry] = stud["sessions"].get(s.id)
            q_marks = entry.question_marks if entry else {}

            for q in questions:
                qid = q.get("id")
                mark_val = q_marks.get(qid) if entry else None
                c_q = ws.cell(row=current_row, column=col_idx)
                c_q.value = float(mark_val) if mark_val is not None else 0.0
                c_q.font = data_font
                c_q.alignment = align_center
                c_q.border = thin_border
                col_idx += 1

            # Exam Total
            c_tot = ws.cell(row=current_row, column=col_idx)
            tot_val = float(entry.total_marks) if entry and entry.total_marks is not None else 0.0
            c_tot.value = tot_val
            c_tot.font = total_font
            c_tot.fill = fill_total
            c_tot.alignment = align_center
            c_tot.border = thin_border
            col_idx += 1

        current_row += 1

    # Row: Class Average
    avg_row = current_row
    ws.row_dimensions[avg_row].height = 22
    ws.merge_cells(start_row=avg_row, start_column=1, end_row=avg_row, end_column=3)
    c_avg_label = ws.cell(row=avg_row, column=1, value="CLASS AVERAGE")
    c_avg_label.font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")
    c_avg_label.fill = fill_meta
    c_avg_label.alignment = Alignment(horizontal="right", vertical="center")
    for c in range(1, 4):
        ws.cell(row=avg_row, column=c).border = thin_border

    for col in range(4, total_cols + 1):
        col_letter = get_column_letter(col)
        cell = ws.cell(row=avg_row, column=col)
        if len(sorted_students) > 0:
            cell.value = f"=ROUND(AVERAGE({col_letter}5:{col_letter}{current_row - 1}), 2)"
        else:
            cell.value = 0.0
        cell.font = total_font
        cell.fill = fill_meta
        cell.alignment = align_center
        cell.border = thin_border

    # Auto-adjust column widths
    ws.column_dimensions["A"].width = 7    # S.No
    ws.column_dimensions["B"].width = 16   # Roll Number
    ws.column_dimensions["C"].width = 24   # Student Name

    for col in range(4, total_cols + 1):
        col_letter = get_column_letter(col)
        ws.column_dimensions[col_letter].width = 13

    # Save to BytesIO stream
    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    filename = f"Marks_{clean_subj}_{clean_emp}_{datetime.now().strftime('%Y%m%d')}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"}
    )


@router.post("/append-excel")
async def append_exam_to_uploaded_excel(
    file: UploadFile = File(...),
    employee_id: str = Form(...),
    subject_code: str = Form(...),
    session_ids: Optional[str] = Form(None),
    db: Session = Depends(get_db)
):
    """
    Uploads an existing .xlsx workbook containing marks of previous exam(s),
    keeps an exact gap of 4 empty columns after the last populated column,
    and appends the selected exam session(s) horizontally on the SAME worksheet,
    matching students by Roll Number and sorting rows in ascending Roll Number order.
    """
    clean_emp = employee_id.strip()
    clean_subj = subject_code.strip().upper()

    contents = await file.read()
    if not contents:
        raise HTTPException(status_code=400, detail="Uploaded Excel file is empty.")

    try:
        wb = openpyxl.load_workbook(io.BytesIO(contents))
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"Invalid .xlsx Excel file: {str(ex)}")

    ws = wb.active

    # Resolve target sessions to append in chronological order
    query = db.query(ExamSession).filter(
        func.lower(func.trim(ExamSession.employee_id)) == clean_emp.lower(),
        func.upper(func.trim(ExamSession.subject_code)) == clean_subj
    )
    if session_ids and session_ids.strip().lower() != "all":
        try:
            id_list = [int(x.strip()) for x in session_ids.split(",") if x.strip()]
            if id_list:
                query = query.filter(ExamSession.id.in_(id_list))
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid session_ids format.")

    sessions = query.order_by(ExamSession.created_at.asc()).all()
    if not sessions:
        raise HTTPException(status_code=404, detail="No matching exam sessions found to append.")

    target_session_ids = [s.id for s in sessions]
    entries = db.query(ExamMarksEntry).filter(
        ExamMarksEntry.exam_session_id.in_(target_session_ids)
    ).all()

    if not entries:
        raise HTTPException(
            status_code=400,
            detail="No student marks have been entered yet in the selected exam session(s)."
        )

    # 1. Detect header layout in uploaded worksheet
    roll_row = None
    roll_col = None
    name_col = None
    sno_col = None

    for r in range(1, min(ws.max_row + 1, 16)):
        for c in range(1, ws.max_column + 1):
            val = ws.cell(row=r, column=c).value
            if val is None:
                continue
            txt = str(val).strip().lower()
            if txt in ("roll number", "roll no", "roll_number", "rollno", "reg no", "regd no", "htno"):
                roll_row = r
                roll_col = c
                break
        if roll_row is not None:
            break

    if roll_row is None or roll_col is None:
        raise HTTPException(
            status_code=400,
            detail="Could not find a 'Roll Number' column in the uploaded Excel sheet."
        )

    for c in range(1, ws.max_column + 1):
        val = ws.cell(row=roll_row, column=c).value
        if val is None:
            continue
        txt = str(val).strip().lower()
        if "name" in txt and name_col is None:
            name_col = c
        elif txt in ("s.no", "sno", "sl.no", "#") and sno_col is None:
            sno_col = c

    # Determine whether header spans 2 rows (super header + subheader, as in CMS export)
    has_two_row_header = False
    for rng in list(ws.merged_cells.ranges):
        if rng.min_row == roll_row and rng.max_row == roll_row + 1 and rng.min_col <= roll_col <= rng.max_col:
            has_two_row_header = True
            break

    if not has_two_row_header and roll_row >= 3:
        # Check if row+1 looks like question subheaders while row has exam banner
        next_row_vals = [ws.cell(row=roll_row + 1, column=c).value for c in range(roll_col + 1, ws.max_column + 1)]
        if any(v is not None for v in next_row_vals) and ws.cell(row=roll_row + 1, column=roll_col).value is None:
            has_two_row_header = True

    super_header_row = roll_row if has_two_row_header else (roll_row - 1 if roll_row > 1 else None)
    sub_header_row = (roll_row + 1) if has_two_row_header else roll_row
    data_start_row = sub_header_row + 1

    # 2. Find rightmost populated column across header & data rows (ignoring full-width title banners)
    last_used_col = max(roll_col, name_col or roll_col)
    scan_start_row = super_header_row if super_header_row else sub_header_row
    for r in range(scan_start_row, ws.max_row + 1):
        # Ignore footer CLASS AVERAGE row
        c1_val = str(ws.cell(row=r, column=1).value or "").strip().upper()
        if "CLASS AVERAGE" in c1_val:
            continue
        for c in range(1, ws.max_column + 1):
            if ws.cell(row=r, column=c).value is not None and str(ws.cell(row=r, column=c).value).strip() != "":
                if c > last_used_col:
                    last_used_col = c

    # 3. Read all existing student rows cleanly (keeping columns 1..last_used_col and their styles)
    existing_rows_by_roll: Dict[str, Dict[str, Any]] = {}
    for r in range(data_start_row, ws.max_row + 1):
        c1_text = str(ws.cell(row=r, column=1).value or "").strip().upper()
        c_roll_val = ws.cell(row=r, column=roll_col).value
        if "CLASS AVERAGE" in c1_text or "AVERAGE" == c1_text:
            continue
        if c_roll_val is None or str(c_roll_val).strip() == "":
            continue

        roll_key = str(c_roll_val).strip().upper()
        stud_name_val = str(ws.cell(row=r, column=name_col).value or "").strip() if name_col else ""
        row_cells = []
        for c in range(1, last_used_col + 1):
            cell = ws.cell(row=r, column=c)
            row_cells.append({
                "value": cell.value,
                "font": copy(cell.font) if cell.has_style else None,
                "fill": copy(cell.fill) if cell.has_style else None,
                "alignment": copy(cell.alignment) if cell.has_style else None,
                "border": copy(cell.border) if cell.has_style else None,
                "number_format": cell.number_format,
            })

        existing_rows_by_roll[roll_key] = {
            "roll_number": roll_key,
            "student_name": stud_name_val,
            "old_cells": row_cells,
            "sessions": {}
        }

    # 4. Merge in submitted marks entries for target sessions
    for e in entries:
        roll_key = e.roll_number.strip().upper()
        if roll_key not in existing_rows_by_roll:
            existing_rows_by_roll[roll_key] = {
                "roll_number": roll_key,
                "student_name": e.student_name.strip(),
                "old_cells": None,
                "sessions": {}
            }
        elif not existing_rows_by_roll[roll_key]["student_name"] and e.student_name:
            existing_rows_by_roll[roll_key]["student_name"] = e.student_name.strip()
        existing_rows_by_roll[roll_key]["sessions"][e.exam_session_id] = e

    # Sort all rows strictly in ascending Roll Number order
    sorted_students = sorted(existing_rows_by_roll.values(), key=lambda x: x["roll_number"])

    # Unmerge any existing footer or top banner merges that will need to expand or shift
    is_cms_banner = (
        roll_row == 3
        and "VRSEC" in str(ws.cell(row=1, column=1).value or "").upper()
        or "VELAGAPUDI" in str(ws.cell(row=1, column=1).value or "").upper()
    )
    for rng in list(ws.merged_cells.ranges):
        if rng.min_row >= data_start_row or (is_cms_banner and rng.min_row in (1, 2)):
            ws.unmerge_cells(str(rng))

    # Clear old student data + old footer rows in cols 1..last_used_col
    for r in range(data_start_row, ws.max_row + 5):
        for c in range(1, last_used_col + 1):
            cell = ws.cell(row=r, column=c)
            cell.value = None
            cell.fill = PatternFill(fill_type=None)
            cell.border = Border()

    # Styling Palettes for appended columns
    exam_header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sub_header_font = Font(name="Calibri", size=9, bold=True, color="0F172A")
    data_font = Font(name="Calibri", size=10, color="000000")
    total_font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")

    fill_sub = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")
    fill_total = PatternFill(start_color="EFF6FF", end_color="EFF6FF", fill_type="solid")
    fill_meta = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
    fill_title = PatternFill(start_color="1E3A8A", end_color="1E3A8A", fill_type="solid")

    exam_colors = ["059669", "7C3AED", "D97706", "2563EB", "DC2626", "0891B2"]

    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1")
    )
    align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    align_left = Alignment(horizontal="left", vertical="center")

    # 5. Calculate exact 4-column gap after previous exam
    GAP_COLS = 4
    write_col = last_used_col + GAP_COLS + 1

    # Write headers for appended exam session(s), keeping a 4-column gap before each
    exam_start_cols = []
    cur_col = write_col
    for idx, s in enumerate(sessions):
        if idx > 0:
            cur_col += GAP_COLS
        questions = s.questions_schema or []
        span = len(questions) + 1
        exam_start_cols.append((s, cur_col, span))

        exam_color = exam_colors[idx % len(exam_colors)]
        exam_fill = PatternFill(start_color=exam_color, end_color=exam_color, fill_type="solid")
        created_str = s.created_at.strftime('%d/%m') if s.created_at else ""

        if super_header_row is not None:
            ws.merge_cells(start_row=super_header_row, start_column=cur_col, end_row=super_header_row, end_column=cur_col + span - 1)
            eh = ws.cell(row=super_header_row, column=cur_col)
            eh.value = f"{s.exam_name} ({s.branch}-{s.year}{s.section}) [{created_str}]"
            eh.font = exam_header_font
            eh.fill = exam_fill
            eh.alignment = align_center
            for c in range(cur_col, cur_col + span):
                ws.cell(row=super_header_row, column=c).border = thin_border

        sub_col = cur_col
        for q in questions:
            q_cell = ws.cell(row=sub_header_row, column=sub_col)
            prefix = f"{s.exam_name}\n" if super_header_row is None else ""
            q_cell.value = f"{prefix}{q.get('label', q.get('id', 'Q'))}\n(Max {q.get('max_marks', '')})"
            q_cell.font = sub_header_font
            q_cell.fill = fill_sub
            q_cell.alignment = align_center
            q_cell.border = thin_border
            ws.column_dimensions[get_column_letter(sub_col)].width = 13
            sub_col += 1

        tot_cell = ws.cell(row=sub_header_row, column=sub_col)
        tot_cell.value = f"{s.exam_name}\nTOTAL"
        tot_cell.font = sub_header_font
        tot_cell.fill = fill_total
        tot_cell.alignment = align_center
        tot_cell.border = thin_border
        ws.column_dimensions[get_column_letter(sub_col)].width = 14

        cur_col += span

    final_last_col = cur_col - 1

    # Ensure gap columns stay unstyled & blank with readable gap width
    gap_ranges = []
    prev_end = last_used_col
    for _, sc, sp in exam_start_cols:
        for gc in range(prev_end + 1, sc):
            gap_ranges.append(gc)
            ws.column_dimensions[get_column_letter(gc)].width = 4
        prev_end = sc + sp - 1

    # 6. Write sorted student rows
    current_row = data_start_row
    for s_idx, stud in enumerate(sorted_students, start=1):
        ws.row_dimensions[current_row].height = 19

        # Restore old columns 1..last_used_col (or populate basic ID/Name for newly added students)
        if stud["old_cells"]:
            for c_idx, cell_info in enumerate(stud["old_cells"], start=1):
                dest = ws.cell(row=current_row, column=c_idx)
                dest.value = s_idx if (sno_col and c_idx == sno_col) else cell_info["value"]
                if cell_info["font"]:
                    dest.font = cell_info["font"]
                if cell_info["fill"]:
                    dest.fill = cell_info["fill"]
                if cell_info["alignment"]:
                    dest.alignment = cell_info["alignment"]
                if cell_info["border"]:
                    dest.border = cell_info["border"]
                if cell_info["number_format"]:
                    dest.number_format = cell_info["number_format"]
        else:
            for c_idx in range(1, last_used_col + 1):
                dest = ws.cell(row=current_row, column=c_idx)
                if sno_col and c_idx == sno_col:
                    dest.value = s_idx
                    dest.alignment = align_center
                elif c_idx == roll_col:
                    dest.value = stud["roll_number"]
                    dest.alignment = align_center
                elif name_col and c_idx == name_col:
                    dest.value = stud["student_name"]
                    dest.alignment = align_left
                else:
                    dest.value = None
                    dest.alignment = align_center
                dest.font = data_font
                dest.border = thin_border

        # Write appended exam columns after the 4-column gap
        for s, sc, _ in exam_start_cols:
            questions = s.questions_schema or []
            entry: Optional[ExamMarksEntry] = stud["sessions"].get(s.id)
            q_marks = entry.question_marks if entry else {}
            c_ptr = sc

            for q in questions:
                qid = q.get("id")
                c_q = ws.cell(row=current_row, column=c_ptr)
                if entry is not None:
                    mark_val = q_marks.get(qid)
                    c_q.value = float(mark_val) if mark_val is not None else 0.0
                else:
                    c_q.value = None
                c_q.font = data_font
                c_q.alignment = align_center
                c_q.border = thin_border
                c_ptr += 1

            c_tot = ws.cell(row=current_row, column=c_ptr)
            if entry is not None:
                c_tot.value = float(entry.total_marks or 0.0)
            else:
                c_tot.value = None
            c_tot.font = total_font
            c_tot.fill = fill_total
            c_tot.alignment = align_center
            c_tot.border = thin_border

        current_row += 1

    # 7. Update CMS Top Title / Meta banners across full expanded width if present
    if is_cms_banner:
        ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=final_last_col)
        t_cell = ws.cell(row=1, column=1)
        t_cell.font = Font(name="Calibri", size=14, bold=True, color="FFFFFF")
        t_cell.fill = fill_title
        t_cell.alignment = align_center

        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=final_last_col)
        m_cell = ws.cell(row=2, column=1)
        m_cell.value = (
            f"Subject Code: {clean_subj}   |   Faculty ID: {clean_emp}   |   "
            f"Appended Exams: {', '.join(s.exam_name for s in sessions)}   |   "
            f"Total Students: {len(sorted_students)}   |   Updated: {datetime.now().strftime('%d-%b-%Y %I:%M %p')}"
        )
        m_cell.font = Font(name="Calibri", size=10, bold=True, color="1E293B")
        m_cell.fill = fill_meta
        m_cell.alignment = align_center

    # 8. Write CLASS AVERAGE summary footer (leaving the 4 gap columns completely blank)
    if len(sorted_students) > 0:
        avg_row = current_row
        ws.row_dimensions[avg_row].height = 22
        label_end_col = name_col or roll_col
        if label_end_col > 1:
            ws.merge_cells(start_row=avg_row, start_column=1, end_row=avg_row, end_column=label_end_col)
        c_avg = ws.cell(row=avg_row, column=1, value="CLASS AVERAGE")
        c_avg.font = Font(name="Calibri", size=10, bold=True, color="1E3A8A")
        c_avg.fill = fill_meta
        c_avg.alignment = Alignment(horizontal="right", vertical="center")
        for c in range(1, label_end_col + 1):
            ws.cell(row=avg_row, column=c).border = thin_border

        gap_set = set(gap_ranges)
        for col in range(label_end_col + 1, final_last_col + 1):
            if col in gap_set:
                continue
            col_letter = get_column_letter(col)
            cell = ws.cell(row=avg_row, column=col)
            cell.value = f"=ROUND(AVERAGE({col_letter}{data_start_row}:{col_letter}{current_row - 1}), 2)"
            cell.font = total_font
            cell.fill = fill_meta
            cell.alignment = align_center
            cell.border = thin_border

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)

    out_filename = f"Consolidated_{clean_subj}_{clean_emp}_{datetime.now().strftime('%Y%m%d')}.xlsx"
    return StreamingResponse(
        output,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={out_filename}"}
    )
