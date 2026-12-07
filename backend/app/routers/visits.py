import uuid
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.database import get_db
from backend.app.models import VisitorAttendance, Visit

router = APIRouter(prefix="/api", tags=["visits"])


# ----------------- Visitor Attendance Schemas -----------------
class VisitorEntryRequest(BaseModel):
    full_name: str
    visitor_type: Optional[str] = "Visiting Faculty"
    organization_or_dept: Optional[str] = ""
    phone_number: Optional[str] = ""
    email: Optional[str] = ""
    purpose_of_visit: Optional[str] = ""
    host_or_accompanied_by: Optional[str] = ""
    remarks: Optional[str] = ""


class VisitorExitRequest(BaseModel):
    visitor_id: str


class VisitRequest(BaseModel):
    id: Optional[str] = None
    student_roll: Optional[str] = ""
    student_name: Optional[str] = ""
    entry_time: Optional[str] = None
    exit_time: Optional[str] = None
    duration_minutes: Optional[int] = None
    status: Optional[str] = "inside"
    entry_method: Optional[str] = "face"
    exit_method: Optional[str] = None


# ----------------- Visitor Routes -----------------
@router.post("/visitors/entry")
def record_visitor_entry(req: VisitorEntryRequest, db: Session = Depends(get_db)):
    visitor_id = f"VIS-{uuid.uuid4().hex[:8].upper()}"
    now = datetime.now()

    attendance = VisitorAttendance(
        visitor_id=visitor_id,
        full_name=req.full_name.strip(),
        visitor_type=req.visitor_type or "Guest",
        organization_or_dept=req.organization_or_dept or "",
        phone_number=req.phone_number or "",
        email=req.email or "",
        purpose_of_visit=req.purpose_of_visit or "",
        host_or_accompanied_by=req.host_or_accompanied_by or "",
        entry_time=now,
        status="inside",
        remarks=req.remarks or ""
    )
    db.add(attendance)
    db.commit()
    db.refresh(attendance)

    return {
        "success": True,
        "message": f"Visitor {attendance.full_name} entry recorded.",
        "visitor": {
            "id": attendance.id,
            "visitor_id": attendance.visitor_id,
            "full_name": attendance.full_name,
            "visitor_type": attendance.visitor_type,
            "organization_or_dept": attendance.organization_or_dept,
            "phone_number": attendance.phone_number,
            "purpose_of_visit": attendance.purpose_of_visit,
            "entry_time": attendance.entry_time.isoformat() if attendance.entry_time else None,
            "status": attendance.status
        }
    }


@router.post("/visitors/exit")
def record_visitor_exit(req: VisitorExitRequest, db: Session = Depends(get_db)):
    from sqlalchemy import or_
    filters = [VisitorAttendance.visitor_id == req.visitor_id]
    if req.visitor_id.isdigit():
        filters.append(VisitorAttendance.id == int(req.visitor_id))

    attendance = (
        db.query(VisitorAttendance)
        .filter(
            or_(*filters),
            VisitorAttendance.status == "inside"
        )
        .order_by(desc(VisitorAttendance.entry_time))
        .first()
    )

    if not attendance:
        # Check if record exists even if already checked out
        attendance = (
            db.query(VisitorAttendance)
            .filter(or_(*filters))
            .first()
        )
        if not attendance:
            raise HTTPException(status_code=404, detail="Visitor entry record not found.")

    now = datetime.now()
    attendance.exit_time = now
    if attendance.entry_time:
        duration = int((now - attendance.entry_time.replace(tzinfo=None)).total_seconds() / 60)
        attendance.duration_minutes = max(1, duration)
    attendance.status = "completed"

    db.commit()
    db.refresh(attendance)

    return {
        "success": True,
        "message": f"Visitor {attendance.full_name} checked out.",
        "visitor": {
            "id": attendance.id,
            "visitor_id": attendance.visitor_id,
            "full_name": attendance.full_name,
            "status": attendance.status,
            "duration_minutes": attendance.duration_minutes,
            "exit_time": attendance.exit_time.isoformat() if attendance.exit_time else None
        }
    }


@router.get("/visitors/active")
def get_active_visitors(db: Session = Depends(get_db)):
    visitors = (
        db.query(VisitorAttendance)
        .filter(VisitorAttendance.status == "inside")
        .order_by(desc(VisitorAttendance.entry_time))
        .all()
    )
    return {
        "success": True,
        "count": len(visitors),
        "visitors": [
            {
                "id": v.id,
                "visitor_id": v.visitor_id,
                "full_name": v.full_name,
                "visitor_type": v.visitor_type,
                "organization_or_dept": v.organization_or_dept,
                "phone_number": v.phone_number,
                "email": v.email,
                "purpose_of_visit": v.purpose_of_visit,
                "host_or_accompanied_by": v.host_or_accompanied_by,
                "entry_time": v.entry_time.isoformat() if v.entry_time else None,
                "status": v.status,
                "remarks": v.remarks
            }
            for v in visitors
        ]
    }


@router.get("/visitors/history")
def get_visitor_history(limit: int = Query(5000, ge=1, le=50000), db: Session = Depends(get_db)):
    history = (
        db.query(VisitorAttendance)
        .order_by(desc(VisitorAttendance.entry_time))
        .limit(limit)
        .all()
    )
    return {
        "success": True,
        "count": len(history),
        "history": [
            {
                "id": v.id,
                "visitor_id": v.visitor_id,
                "full_name": v.full_name,
                "visitor_type": v.visitor_type,
                "organization_or_dept": v.organization_or_dept,
                "phone_number": v.phone_number,
                "email": v.email,
                "purpose_of_visit": v.purpose_of_visit,
                "entry_time": v.entry_time.isoformat() if v.entry_time else None,
                "exit_time": v.exit_time.isoformat() if v.exit_time else None,
                "duration_minutes": v.duration_minutes,
                "status": v.status,
                "remarks": v.remarks
            }
            for v in history
        ]
    }


# ----------------- Student Lab Attendance Visits -----------------
@router.get("/visits")
def get_student_visits(limit: int = Query(5000, ge=1, le=50000), db: Session = Depends(get_db)):
    visits = (
        db.query(Visit)
        .order_by(desc(Visit.entry_time))
        .limit(limit)
        .all()
    )
    return {
        "success": True,
        "data": [
            {
                "id": v.id,
                "student_roll": v.student_roll,
                "student_name": v.student_name,
                "entry_time": v.entry_time.isoformat() if v.entry_time else None,
                "exit_time": v.exit_time.isoformat() if v.exit_time else None,
                "duration_minutes": v.duration_minutes,
                "status": v.status,
                "entry_method": v.entry_method,
                "exit_method": v.exit_method
            }
            for v in visits
        ]
    }


@router.post("/visits")
def create_student_visit(req: VisitRequest, db: Session = Depends(get_db)):
    visit_id = req.id or f"VISIT-{int(datetime.now().timestamp() * 1000)}"
    entry_dt = datetime.fromisoformat(req.entry_time.replace("Z", "+00:00")) if req.entry_time else datetime.now()

    # Check if existing
    existing = db.query(Visit).filter(Visit.id == visit_id).first()
    if existing:
        existing.status = req.status or existing.status
        if req.exit_time:
            existing.exit_time = datetime.fromisoformat(req.exit_time.replace("Z", "+00:00"))
        if req.duration_minutes is not None:
            existing.duration_minutes = req.duration_minutes
        db.commit()
        db.refresh(existing)
        return {"success": True, "data": {"id": existing.id, "status": existing.status}}

    visit = Visit(
        id=visit_id,
        student_roll=req.student_roll,
        student_name=req.student_name,
        entry_time=entry_dt,
        status=req.status or "inside",
        entry_method=req.entry_method or "face"
    )
    db.add(visit)
    db.commit()
    db.refresh(visit)
    return {
        "success": True,
        "data": {
            "id": visit.id,
            "student_roll": visit.student_roll,
            "student_name": visit.student_name,
            "entry_time": visit.entry_time.isoformat(),
            "status": visit.status
        }
    }


@router.put("/visits")
def update_student_visit(payload: dict, db: Session = Depends(get_db)):
    visit_id = payload.get("id")
    data = payload.get("data", payload)
    if not visit_id:
        raise HTTPException(status_code=400, detail="Visit ID required")

    visit = db.query(Visit).filter(Visit.id == visit_id).first()
    if not visit:
        raise HTTPException(status_code=404, detail="Visit record not found")

    exit_time_str = data.get("exit_time") or data.get("exitTime")
    if exit_time_str:
        visit.exit_time = datetime.fromisoformat(exit_time_str.replace("Z", "+00:00"))
    else:
        visit.exit_time = datetime.now()

    duration = data.get("duration_minutes") or data.get("durationMinutes")
    if duration is not None:
        visit.duration_minutes = duration
    elif visit.entry_time:
        diff = int((visit.exit_time.replace(tzinfo=None) - visit.entry_time.replace(tzinfo=None)).total_seconds() / 60)
        visit.duration_minutes = max(1, diff)

    visit.status = data.get("status", "completed")
    visit.exit_method = data.get("exit_method") or data.get("exitMethod") or "manual"

    db.commit()
    db.refresh(visit)

    return {
        "success": True,
        "data": {
            "id": visit.id,
            "student_roll": visit.student_roll,
            "status": visit.status,
            "duration_minutes": visit.duration_minutes,
            "exit_time": visit.exit_time.isoformat() if visit.exit_time else None
        }
    }
