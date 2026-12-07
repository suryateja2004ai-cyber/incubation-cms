# backend/app/routers/inventory.py
import time
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..models import Component, IssuedComponent, OverdueComponent, Password
from ..schemas import IssueComponentRequest, ReturnComponentRequest

router = APIRouter(prefix="/api", tags=["Inventory & Component Loans"])

@router.get("/components")
def get_components(category: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(Component)
    if category and category != "all":
        query = query.filter(Component.category == category)
    items = query.order_by(Component.name.asc()).all()
    serialized = [
        {
            "id": c.id,
            "component_id": c.id,
            "name": c.name,
            "component_name": c.name,
            "category": c.category,
            "parent_category": c.parent_category,
            "category_id": c.category_id,
            "component_number": c.component_number,
            "total_quantity": c.total_quantity,
            "available_quantity": c.available_quantity,
            "quantity_available": c.available_quantity,
            "issued_quantity": c.issued_quantity or 0,
            "damaged_quantity": c.damaged_quantity or 0,
            "lost_quantity": c.lost_quantity or 0,
            "low_stock_threshold": c.low_stock_threshold or 3,
            "default_overdue_days": c.default_overdue_days or 7,
            "tracking_mode": c.tracking_mode or "bulk",
            "location": c.location or c.location_details or "",
            "location_details": c.location_details or c.location or "",
            "location_photo_url": c.location_photo_url or "",
            "location_photo_ref": c.location_photo_ref or "",
            "description": c.description,
            "specifications": c.specifications or {}
        }
        for c in items
    ]
    return {"success": True, "components": serialized, "data": serialized}

@router.post("/components")
def create_component(payload: Dict[str, Any], db: Session = Depends(get_db)):
    comp_id = payload.get("id") or f"COMP-{int(time.time()*1000)}"
    loc_photo = payload.get("location_photo_url") or payload.get("locationPhotoUrl") or ""
    loc_ref = payload.get("location_photo_ref") or payload.get("locationPhotoRef") or loc_photo
    loc_val = payload.get("location") or payload.get("location_details") or payload.get("locationDetails") or ""

    existing = db.query(Component).filter(Component.id == comp_id).first()
    if existing:
        existing.name = payload.get("name", existing.name)
        existing.category = payload.get("category", existing.category)
        existing.parent_category = payload.get("parent_category") or payload.get("parentCategory", existing.parent_category)
        existing.category_id = payload.get("category_id") or payload.get("categoryId", existing.category_id)
        existing.component_number = payload.get("component_number") or payload.get("componentNumber", existing.component_number)
        existing.total_quantity = int(payload.get("total_quantity", payload.get("totalQuantity", existing.total_quantity)))
        existing.available_quantity = int(payload.get("available_quantity", payload.get("availableQuantity", existing.available_quantity)))
        if loc_photo:
            existing.location_photo_url = loc_photo
            existing.location_photo_ref = loc_ref
        if loc_val:
            existing.location = loc_val
            existing.location_details = loc_val
        existing.description = payload.get("description", existing.description)
        existing.specifications = payload.get("specifications", existing.specifications)
    else:
        new_comp = Component(
            id=comp_id,
            name=payload.get("name", "New Component"),
            category=payload.get("category", "microcontrollers"),
            parent_category=payload.get("parent_category") or payload.get("parentCategory", ""),
            category_id=payload.get("category_id") or payload.get("categoryId", ""),
            component_number=payload.get("component_number") or payload.get("componentNumber", ""),
            total_quantity=int(payload.get("total_quantity", payload.get("totalQuantity", 1))),
            available_quantity=int(payload.get("available_quantity", payload.get("availableQuantity", 1))),
            location=loc_val,
            location_details=loc_val,
            location_photo_url=loc_photo,
            location_photo_ref=loc_ref,
            description=payload.get("description", ""),
            specifications=payload.get("specifications", {})
        )
        db.add(new_comp)
    db.commit()
    return {"success": True, "message": "Component saved successfully in local inventory."}

@router.get("/issued-components")
def get_issued_components(status: Optional[str] = None, db: Session = Depends(get_db)):
    query = db.query(IssuedComponent)
    if status and status != "all":
        query = query.filter(IssuedComponent.status == status)
    records = query.order_by(IssuedComponent.issue_date.desc()).limit(200).all()
    return {"success": True, "issued": records, "transactions": records}

@router.post("/issued-components")
def issue_component(payload: IssueComponentRequest, db: Session = Depends(get_db)):
    txn_id = payload.id or f"TXN-{datetime.now().strftime('%Y%m%d')}-{int(time.time()%10000):04d}"
    clean_reg = payload.registration_number.strip().upper()

    # Decrement component stock if linked
    if payload.component_id:
        comp = db.query(Component).filter(Component.id == payload.component_id).first()
        if comp and comp.available_quantity > 0:
            comp.available_quantity -= 1

    expected_dt = None
    if payload.expected_return_date:
        try:
            expected_dt = datetime.fromisoformat(payload.expected_return_date.replace("Z", "+00:00"))
        except Exception:
            expected_dt = None

    new_issue = IssuedComponent(
        id=txn_id,
        component_id=payload.component_id,
        component_name=payload.component_name,
        registration_number=clean_reg,
        student_name=payload.student_name,
        phone_number=payload.phone_number,
        expected_return_date=expected_dt,
        status="issued",
        condition_at_issue=payload.condition_at_issue or "good",
        issue_photo_url=payload.issue_photo_url,
        remarks=payload.remarks
    )
    db.add(new_issue)
    db.commit()

    return {"success": True, "message": "Component issued successfully.", "transaction_id": txn_id}

@router.post("/return-components")
def return_component(payload: ReturnComponentRequest, db: Session = Depends(get_db)):
    txn = db.query(IssuedComponent).filter(IssuedComponent.id == payload.id).first()
    if not txn:
        raise HTTPException(status_code=404, detail="Transaction not found.")

    txn.status = "returned"
    txn.actual_return_date = datetime.now(timezone.utc)
    if payload.condition_at_return:
        txn.condition_at_return = payload.condition_at_return
    if payload.return_photo_url:
        txn.return_photo_url = payload.return_photo_url
    if payload.remarks:
        txn.remarks = (txn.remarks or "") + " | Return: " + payload.remarks

    # Restore inventory stock
    if txn.component_id:
        comp = db.query(Component).filter(Component.id == txn.component_id).first()
        if comp:
            comp.available_quantity = min(comp.total_quantity, comp.available_quantity + 1)

    # Remove from overdue if marked
    db.query(OverdueComponent).filter(OverdueComponent.transaction_id == payload.id).delete()

    db.commit()
    return {"success": True, "message": "Component returned successfully."}

@router.get("/overdue-components")
def get_overdue_components(db: Session = Depends(get_db)):
    records = db.query(OverdueComponent).order_by(OverdueComponent.days_overdue.desc()).all()
    return {"success": True, "overdue": records}

@router.post("/check-overdues")
def check_overdues(db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    active_issues = db.query(IssuedComponent).filter(
        IssuedComponent.status == "issued",
        IssuedComponent.expected_return_date < now
    ).all()

    count = 0
    for issue in active_issues:
        days = (now - issue.expected_return_date.replace(tzinfo=timezone.utc)).days
        if days > 0:
            od = db.query(OverdueComponent).filter(OverdueComponent.transaction_id == issue.id).first()
            if od:
                od.days_overdue = days
            else:
                db.add(OverdueComponent(
                    id=f"OD-{issue.id}",
                    transaction_id=issue.id,
                    registration_number=issue.registration_number,
                    student_name=issue.student_name,
                    component_name=issue.component_name,
                    days_overdue=days,
                    penalty_amount=float(days * 10),
                    status="pending"
                ))
            count += 1
    db.commit()
    return {"success": True, "scanned": len(active_issues), "overdue_count": count}
