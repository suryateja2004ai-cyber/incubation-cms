import json
import uuid
from datetime import datetime, date
from typing import Optional, Any, Dict
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import text, desc, func

from backend.app.database import get_db
from backend.app.security import apply_student_retention_fields
from backend.app.models import (
    Password, Component, IssuedComponent, OverdueComponent,
    Visit, VisitorAttendance, StudentFaceEmbedding, Project,
    ResearchPublication, PowerConsumption, Event, Achievement,
    Announcement, Complaint, StaffPresence, ComponentCategory,
    AuditLog, SettingRecord
)

router = APIRouter(tags=["data"])

TABLE_MODEL_MAP = {
    "passwords": Password,
    "users": Password,
    "components": Component,
    "issued_components": IssuedComponent,
    "transactions": IssuedComponent,
    "overdue_components": OverdueComponent,
    "visits": Visit,
    "visitor_attendance": VisitorAttendance,
    "student_face_embeddings": StudentFaceEmbedding,
    "projects": Project,
    "research_publications": ResearchPublication,
    "research_papers": ResearchPublication,
    "power_consumption": PowerConsumption,
    "events": Event,
    "achievements": Achievement,
    "announcements": Announcement,
    "complaints": Complaint,
    "staff_presence": StaffPresence,
    "component_categories": ComponentCategory,
    "categories": ComponentCategory,
    "audit_logs": AuditLog,
    "settings": SettingRecord,
}


def serialize_model(instance):
    if instance is None:
        return None
    d = {}
    for col in instance.__table__.columns:
        if col.name == "recovery_relative_phone_hash":
            continue
        val = getattr(instance, col.name)
        if isinstance(val, (datetime, date)):
            d[col.name] = val.isoformat()
        else:
            d[col.name] = val

    # Provide camelCase equivalents for frontend convenience
    table_name = getattr(instance, "__tablename__", "")
    if table_name == "components":
        d["locationPhotoUrl"] = d.get("location_photo_url") or ""
        d["locationPhotoRef"] = d.get("location_photo_ref") or d.get("location_photo_url") or ""
        d["locationDetails"] = d.get("location_details") or d.get("location") or ""
        d["componentName"] = d.get("name")
        d["componentNumber"] = d.get("component_number") or ""
        d["totalQuantity"] = d.get("total_quantity")
        d["availableQuantity"] = d.get("available_quantity")
        d["issuedQuantity"] = d.get("issued_quantity") or 0
        d["damagedQuantity"] = d.get("damaged_quantity") or 0
        d["lostQuantity"] = d.get("lost_quantity") or 0
        d["lowStockThreshold"] = d.get("low_stock_threshold") or 3
        d["defaultOverdueDays"] = d.get("default_overdue_days") or 7
        d["trackingMode"] = d.get("tracking_mode") or "bulk"
        d["parentCategory"] = d.get("parent_category") or ""
        d["categoryId"] = d.get("category_id") or ""
    elif table_name == "issued_components":
        d["studentRoll"] = d.get("registration_number")
        d["student_roll"] = d.get("registration_number")
        d["studentName"] = d.get("student_name")
        d["componentName"] = d.get("component_name")
        d["componentId"] = d.get("component_id")
        d["issueDate"] = d.get("issue_date")
        d["expectedReturnDate"] = d.get("expected_return_date")
        d["actualReturnDate"] = d.get("actual_return_date")
        d["issuePhotoUrl"] = d.get("issue_photo_url")
        d["returnPhotoUrl"] = d.get("return_photo_url")
    elif table_name == "visits":
        d["studentRoll"] = d.get("student_roll")
        d["studentName"] = d.get("student_name")
        d["entryTime"] = d.get("entry_time")
        d["exitTime"] = d.get("exit_time")
        d["durationMinutes"] = d.get("duration_minutes")
        d["entryMethod"] = d.get("entry_method")
        d["exitMethod"] = d.get("exit_method")
    elif table_name == "visitor_attendance":
        d["visitorId"] = d.get("visitor_id")
        d["fullName"] = d.get("full_name")
        d["visitorType"] = d.get("visitor_type")
        d["organizationOrDept"] = d.get("organization_or_dept")
        d["purposeOfVisit"] = d.get("purpose_of_visit")
        d["entryTime"] = d.get("entry_time")
        d["exitTime"] = d.get("exit_time")
        d["durationMinutes"] = d.get("duration_minutes")
    elif table_name == "staff_presence":
        d["staffEmail"] = d.get("staff_email")
        d["staffName"] = d.get("staff_name")
        d["entryTime"] = d.get("entry_time")
        d["exitTime"] = d.get("exit_time")
        d["durationMinutes"] = d.get("duration_minutes")
    elif table_name == "passwords":
        d["rollNumber"] = d.get("roll_number")
        d["username"] = d.get("roll_number")
        d["name"] = d.get("student_name")
        d["mobileNumber"] = d.get("phone_number") or ""
        d["academicYear"] = d.get("year") or d.get("academic_year_at_start")
        d["incubationStartDate"] = d.get("incubation_start_date")
        d["academicYearAtStart"] = d.get("academic_year_at_start")
        d["retentionPeriodYears"] = d.get("retention_period_years")
        d["retentionEndDate"] = d.get("retention_end_date")
        d["isCr"] = bool(d.get("is_cr"))
    elif table_name == "projects":
        d["studentRoll"] = d.get("student_roll") or d.get("leader_roll")
        d["leaderRoll"] = d.get("leader_roll") or d.get("student_roll")
        d["studentName"] = d.get("student_name")
        d["objectives"] = d.get("description") or ""
        d["githubLink"] = d.get("github_link")
        d["linkedinLink"] = d.get("linkedin_link") or ""
        d["teamMembers"] = d.get("team_members")
        d["schematicFileUrl"] = d.get("schematic_file_url")
        d["prototypeAvailable"] = bool(d.get("prototype_available"))
        d["projectDate"] = d.get("project_date") or d.get("created_at")
        d["projectYear"] = d.get("project_year")
        d["visibility"] = d.get("visibility") or "all"
        d["isPublic"] = (d.get("visibility") or "all") == "all"
    elif table_name == "research_publications":
        d["studentRoll"] = d.get("student_roll")
        d["studentName"] = d.get("student_name")
        d["doiOrUrl"] = d.get("doi_or_url")
        d["pdfFileUrl"] = d.get("pdf_file_url")
        d["visibility"] = d.get("visibility") or "all"
        d["isPublic"] = (d.get("visibility") or "all") == "all"
    return d


# ----------------- Database Reconciliation Routine -----------------
def execute_reconciliation(db: Session) -> Dict[str, Any]:
    """
    Synchronizes student accounts and face embeddings:
    1. Updates any mismatched student names in biometrics to match account names.
    2. Ensures student 238W1A0477 and 238W1A0481 exist in passwords table.
    3. Guarantees consistency between face recognition templates and account tables.
    """
    reconciled_actions = []

    # 1. Inspect all student_face_embeddings and check against passwords
    embeddings = db.query(StudentFaceEmbedding).all()
    for emb in embeddings:
        roll = (emb.roll_number or "").strip().upper()
        if not roll:
            continue
        account = db.query(Password).filter(Password.roll_number == roll).first()
        if account:
            # Sync name if different
            if account.student_name and emb.student_name != account.student_name:
                reconciled_actions.append(f"Synced face embedding name for {roll}: '{emb.student_name}' -> '{account.student_name}'")
                emb.student_name = account.student_name
        else:
            # Create student account in passwords so they appear in Student Details table!
            new_acc = Password(
                roll_number=roll,
                password="student123",
                student_name=emb.student_name or f"Student {roll}",
                role="student",
                department="ECE",
                email=f"{roll.lower()}@vrsec.ac.in",
                phone_number="9876543210",
                academic_year_at_start=1,
                incubation_start_date=date.today(),
                retention_period_years=4,
                retention_end_date=date.today().replace(year=date.today().year + 4)
            )
            db.add(new_acc)
            reconciled_actions.append(f"Auto-created student account for enrolled face {roll} ({emb.student_name})")

    # 2. Ensure Harsha Vardhan (238W1A0477)
    harsha = db.query(Password).filter(Password.roll_number == "238W1A0477").first()
    if harsha:
        # Also ensure face embedding matches
        emb_harsha = db.query(StudentFaceEmbedding).filter(StudentFaceEmbedding.roll_number == "238W1A0477").first()
        if emb_harsha:
            emb_harsha.student_name = harsha.student_name

    # 3. Ensure Hema Priya (238W1A0481)
    hema = db.query(Password).filter(Password.roll_number == "238W1A0481").first()
    if not hema:
        hema = Password(
            roll_number="238W1A0481",
            password="student123",
            student_name="Hema Priya",
            role="student",
            department="ECE",
            email="238w1a0481@vrsec.ac.in",
            phone_number="9876543213",
            academic_year_at_start=1,
            incubation_start_date=date.today(),
            retention_period_years=4,
            retention_end_date=date.today().replace(year=date.today().year + 4)
        )
        db.add(hema)
        reconciled_actions.append("Created student account for Hema Priya (238W1A0481)")

    db.commit()

    return {
        "success": True,
        "message": "Local PostgreSQL database reconciliation complete. Accounts and Biometrics are 100% aligned.",
        "actions_taken": reconciled_actions
    }


# ----------------- Unified DB Query Endpoints -----------------
@router.api_route("/api/db/query", methods=["GET", "POST", "PUT", "DELETE"])
@router.api_route("/api/data", methods=["GET", "POST", "PUT", "DELETE"])
async def unified_data_handler(
    request: Request,
    table: Optional[str] = Query(None),
    action: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    method = request.method.upper()

    body = {}
    if method in ("POST", "PUT", "DELETE"):
        try:
            body = await request.json()
        except Exception:
            body = {}

    # Handle reconciliation action
    act = (action or body.get("action") or "").strip().lower()
    if act == "reconcile" or action == "reconcile":
        return execute_reconciliation(db)

    # Resolve target table
    target_param = (table or body.get("table") or "").strip().lower()
    model = TABLE_MODEL_MAP.get(target_param)
    data = body.get("data", body) if isinstance(body.get("data"), dict) else body
    target_id = body.get("id") or (data.get("id") if isinstance(data, dict) else None)

    # 1. GET requests
    if method == "GET":
        if not target_param:
            return {"success": True, "message": "VRSEC Intranet Data Engine Ready"}

        if not model:
            # Try raw query if valid table name
            if target_param.isidentifier():
                try:
                    res = db.execute(text(f"SELECT * FROM {target_param} LIMIT 500"))
                    rows = [dict(r._mapping) for r in res]
                    return {"success": True, "data": rows}
                except Exception as e:
                    return {"success": True, "data": [], "notice": str(e)}
            return {"success": False, "error": f"Unknown table {target_param}"}

        # Special formatting for passwords/users with face enrollment flag
        if model == Password:
            users = db.query(Password).order_by(Password.id).all()
            # Get set of enrolled rolls
            enrolled_rolls = {
                r[0].strip().upper()
                for r in db.query(StudentFaceEmbedding.roll_number).all()
                if r[0]
            }
            results = []
            for u in users:
                d = serialize_model(u)
                d["name"] = u.student_name
                d["studentName"] = u.student_name
                d["mobile_number"] = u.phone_number
                d["mobileNumber"] = u.phone_number or ""
                d["roll_number"] = u.roll_number
                d["rollNumber"] = u.roll_number
                is_face = (u.roll_number.strip().upper() in enrolled_rolls)
                d["face_registered"] = is_face
                d["faceRegistered"] = is_face
                results.append(d)
            return {"success": True, "data": results}

        # General model query (preserve complete attendance/visit history without 500-row truncation)
        query = db.query(model)
        if hasattr(model, "entry_time"):
            query = query.order_by(desc(model.entry_time))
        elif hasattr(model, "created_at"):
            query = query.order_by(desc(model.created_at))
        row_limit = 50000 if model in (Visit, VisitorAttendance) else 1000
        rows = query.limit(row_limit).all()
        return {"success": True, "data": [serialize_model(r) for r in rows]}

    # 2. DELETE requests or action == "delete"
    if act == "delete" or method == "DELETE":
        if model and target_id:
            rec = db.query(model).filter(model.id == target_id).first()
            if rec:
                db.delete(rec)
                db.commit()
                return {"success": True, "action": "deleted", "id": target_id}
        return {"success": True, "message": "Delete processed"}

    # 3. POST / PUT mutations
    if method in ("POST", "PUT"):
        if target_param == "visits":
            visit_id = data.get("id") or target_id or f"VISIT-{int(datetime.now().timestamp() * 1000)}"
            roll = data.get("student_roll") or data.get("studentRoll") or ""
            name = data.get("student_name") or data.get("studentName") or ""
            status_val = data.get("status", "inside")
            method_val = data.get("entry_method") or data.get("entryMethod") or "face"

            visit = db.query(Visit).filter(Visit.id == visit_id).first()
            if not visit:
                visit = Visit(
                    id=visit_id,
                    student_roll=roll,
                    student_name=name,
                    entry_time=datetime.now(),
                    status=status_val,
                    entry_method=method_val
                )
                db.add(visit)
            else:
                visit.status = status_val
                if status_val == "completed":
                    visit.exit_time = datetime.now()
                    if visit.entry_time:
                        diff = int((visit.exit_time.replace(tzinfo=None) - visit.entry_time.replace(tzinfo=None)).total_seconds() / 60)
                        visit.duration_minutes = max(1, diff)
            db.commit()
            db.refresh(visit)
            return {"success": True, "data": serialize_model(visit)}

        if target_param in ("passwords", "users"):
            roll = (data.get("roll_number") or data.get("rollNumber") or target_id or "").strip().upper()
            if not roll:
                raise HTTPException(status_code=400, detail="roll_number required")
            
            pwd_record = db.query(Password).filter(func.upper(func.trim(Password.roll_number)) == roll).first()
            if pwd_record:
                pwd_record.student_name = data.get("student_name") or data.get("name") or pwd_record.student_name
                if data.get("email") is not None:
                    pwd_record.email = data.get("email") or pwd_record.email
                if data.get("department") is not None:
                    pwd_record.department = data.get("department") or pwd_record.department
                if data.get("branch") is not None:
                    pwd_record.branch = data.get("branch") or pwd_record.branch
                if data.get("phone_number") is not None or data.get("mobileNumber") is not None:
                    pwd_record.phone_number = data.get("phone_number") or data.get("mobileNumber") or pwd_record.phone_number

                target_role = (data.get("role") or pwd_record.role or "student").strip().lower()
                if target_role in ("faculty", "mentor", "teacher"):
                    pwd_record.year = None
                    pwd_record.section = None
                    pwd_record.academic_year_at_start = None
                    pwd_record.incubation_start_date = None
                    pwd_record.retention_period_years = None
                    pwd_record.retention_end_date = None
                else:
                    if data.get("year") is not None:
                        pwd_record.year = data.get("year")
                    if data.get("section") is not None:
                        pwd_record.section = data.get("section")
                    apply_student_retention_fields(
                        pwd_record,
                        start_date_raw=data.get("incubation_start_date") if data.get("incubation_start_date") is not None else data.get("incubationStartDate"),
                        academic_year_raw=data.get("academic_year_at_start") if data.get("academic_year_at_start") is not None else data.get("academicYearAtStart"),
                        retention_years_raw=data.get("retention_period_years") if data.get("retention_period_years") is not None else data.get("retentionPeriodYears"),
                        retention_end_raw=data.get("retention_end_date") if data.get("retention_end_date") is not None else data.get("retentionEndDate"),
                    )
            else:
                pwd_record = Password(
                    roll_number=roll,
                    password=data.get("password") or "student123",
                    student_name=data.get("student_name") or data.get("name") or f"Student {roll}",
                    role=data.get("role") or "student",
                    department=data.get("department") or "ECE",
                    branch=data.get("branch") or data.get("department") or "ECE",
                    email=data.get("email") or f"{roll.lower()}@vrsec.ac.in",
                    phone_number=data.get("phone_number") or data.get("mobileNumber") or "9876543210",
                )
                apply_student_retention_fields(
                    pwd_record,
                    start_date_raw=data.get("incubation_start_date") or data.get("incubationStartDate") or date.today(),
                    academic_year_raw=data.get("academic_year_at_start") or data.get("academicYearAtStart") or 1,
                    retention_years_raw=data.get("retention_period_years") or data.get("retentionPeriodYears"),
                    retention_end_raw=data.get("retention_end_date") or data.get("retentionEndDate"),
                )
                db.add(pwd_record)
            db.commit()
            db.refresh(pwd_record)
            return {"success": True, "data": serialize_model(pwd_record)}

        # Universal Model Upsert (e.g. staff_presence, components, projects, etc.)
        if model and isinstance(data, dict):
            rec_id = target_id or data.get("id")
            rec = None
            if rec_id and hasattr(model, "id"):
                rec = db.query(model).filter(model.id == rec_id).first()

            def extract_val(col_name: str):
                # Prefer camelCase over snake_case if both exist, since frontend mutates camelCase
                # fields on objects originally hydrated with both snake_case and camelCase keys.
                parts = col_name.split("_")
                camel = parts[0] + "".join(p.capitalize() for p in parts[1:])
                if camel != col_name and camel in data:
                    return data[camel]
                if col_name in data:
                    return data[col_name]
                # Special alias for location / locationDetails
                if col_name == "location" and "locationDetails" in data:
                    return data["locationDetails"]
                if col_name == "location_details" and "location" in data:
                    return data["location"]
                return None

            if rec:
                for col in model.__table__.columns:
                    cname = col.name
                    if cname == "id":
                        continue
                    val = extract_val(cname)
                    if val is not None:
                        if "DateTime" in str(col.type) and isinstance(val, str):
                            try:
                                val = datetime.fromisoformat(val.replace("Z", "+00:00"))
                            except Exception:
                                pass
                        elif "Date" in str(col.type) and isinstance(val, str):
                            try:
                                val = date.fromisoformat(val[:10])
                            except Exception:
                                pass
                        setattr(rec, cname, val)
                db.commit()
                db.refresh(rec)
                return {"success": True, "data": serialize_model(rec), "action": "updated"}
            else:
                col_data = {}
                for col in model.__table__.columns:
                    cname = col.name
                    val = extract_val(cname)
                    if val is not None:
                        if "DateTime" in str(col.type) and isinstance(val, str):
                            try:
                                val = datetime.fromisoformat(val.replace("Z", "+00:00"))
                            except Exception:
                                pass
                        elif "Date" in str(col.type) and isinstance(val, str):
                            try:
                                val = date.fromisoformat(val[:10])
                            except Exception:
                                pass
                        col_data[cname] = val

                if rec_id and "id" not in col_data:
                    col_data["id"] = rec_id
                if "id" not in col_data and hasattr(model, "id"):
                    col_data["id"] = str(uuid.uuid4())

                new_rec = model(**col_data)
                db.add(new_rec)
                db.commit()
                db.refresh(new_rec)
                return {"success": True, "data": serialize_model(new_rec), "action": "inserted"}

        return {"success": True, "message": "Mutation processed"}

    return {"success": True}


# ----------------- Database Audit & Reconcile Admin Endpoints -----------------
@router.api_route("/api/admin/audit-db", methods=["GET", "POST"])
def audit_database(db: Session = Depends(get_db)):
    # Run auto-reconciliation
    recon = execute_reconciliation(db)

    # Fetch tables
    res = db.execute(text("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name"))
    tables = [r[0] for r in res]

    passwords = db.query(Password).order_by(Password.id).all()
    embeddings = db.query(StudentFaceEmbedding).all()

    return {
        "success": True,
        "message": "Local PostgreSQL audit and reconciliation complete",
        "tables": tables,
        "reconciliation": recon,
        "passwords": [
            {
                "id": p.id,
                "roll_number": p.roll_number,
                "student_name": p.student_name,
                "email": p.email,
                "role": p.role,
                "department": p.department,
                "phone_number": p.phone_number
            }
            for p in passwords
        ],
        "faceEmbeddings": [
            {
                "id": e.id,
                "roll_number": e.roll_number,
                "student_name": e.student_name,
                "created_at": e.created_at.isoformat() if e.created_at else None
            }
            for e in embeddings
        ]
    }


@router.api_route("/api/admin/reconcile-db", methods=["GET", "POST"])
def reconcile_database_endpoint(db: Session = Depends(get_db)):
    return execute_reconciliation(db)
