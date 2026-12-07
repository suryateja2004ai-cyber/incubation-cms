import uuid
from datetime import datetime, date
from typing import Optional, List, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.database import get_db
from backend.app.models import Project, Password
from backend.app.security import (
    get_current_user_optional,
    normalize_visibility,
    can_view_by_visibility,
)

router = APIRouter(prefix="/api/projects", tags=["projects"])


class ProjectCreateRequest(BaseModel):
    id: Optional[str] = None
    title: str
    description: Optional[str] = ""
    objectives: Optional[str] = None
    domain: Optional[str] = "IoT & Embedded Systems"
    leader_roll: Optional[str] = None
    student_roll: Optional[str] = None
    student_name: Optional[str] = None
    team_members: Optional[Any] = None
    status: Optional[str] = "active"
    github_link: Optional[str] = None
    linkedin_link: Optional[str] = None
    schematic_file_url: Optional[str] = None
    budget: Optional[int] = 0
    prototype_available: Optional[bool] = False
    project_date: Optional[str] = None
    project_year: Optional[int] = None
    visibility: Optional[str] = "all"


def _resolve_project_date_and_year(project_date_str: Optional[str], project_year_val: Optional[int]):
    parsed_date = None
    if project_date_str:
        try:
            parsed_date = datetime.fromisoformat(project_date_str.split("T")[0]).date()
        except Exception:
            parsed_date = None
    resolved_year = project_year_val or (parsed_date.year if parsed_date else date.today().year)
    if not parsed_date:
        parsed_date = date.today() if resolved_year == date.today().year else date(resolved_year, 1, 1)
    return parsed_date, resolved_year


@router.get("")
def list_projects(
    viewer_role: Optional[str] = Query(None),
    current_user: Optional[Password] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    projects = db.query(Project).order_by(desc(Project.created_at)).all()
    results = []
    for p in projects:
        vis = normalize_visibility(getattr(p, "visibility", "all"))
        owner_roll = p.leader_roll or p.student_roll
        if not can_view_by_visibility(vis, viewer_role, current_user, owner_roll):
            continue
        p_date = getattr(p, "project_date", None)
        p_year = getattr(p, "project_year", None) or (p_date.year if p_date else (p.created_at.year if p.created_at else date.today().year))
        date_iso = p_date.isoformat() if p_date else (p.created_at.isoformat() if p.created_at else None)
        results.append({
            "id": p.id,
            "title": p.title,
            "description": p.description,
            "objectives": p.description or "",
            "domain": p.domain,
            "leader_roll": p.leader_roll,
            "student_roll": p.student_roll,
            "student_name": p.student_name,
            "team_members": p.team_members,
            "status": p.status,
            "github_link": p.github_link,
            "linkedin_link": getattr(p, "linkedin_link", None) or "",
            "schematic_file_url": p.schematic_file_url,
            "budget": getattr(p, "budget", 0) or 0,
            "prototype_available": bool(getattr(p, "prototype_available", False)),
            "project_date": date_iso,
            "project_year": p_year,
            "visibility": vis,
            "is_public": vis == "all",
            "created_at": p.created_at.isoformat() if p.created_at else None,
            "updated_at": p.updated_at.isoformat() if p.updated_at else None,
        })
    return {"success": True, "data": results}


@router.post("")
def create_or_update_project(req: ProjectCreateRequest, db: Session = Depends(get_db)):
    proj_id = req.id or f"PROJ-{uuid.uuid4().hex[:8].upper()}"
    vis = normalize_visibility(req.visibility)
    desc_val = req.objectives if req.objectives is not None else (req.description or "")
    resolved_date, resolved_year = _resolve_project_date_and_year(req.project_date, req.project_year)

    existing = db.query(Project).filter(Project.id == proj_id).first()
    if existing:
        existing.title = req.title
        existing.description = desc_val or existing.description
        existing.domain = req.domain or existing.domain
        existing.leader_roll = req.leader_roll or existing.leader_roll
        existing.student_roll = req.student_roll or req.leader_roll or existing.student_roll
        existing.student_name = req.student_name or existing.student_name
        existing.status = req.status or existing.status
        existing.github_link = req.github_link if req.github_link is not None else existing.github_link
        existing.linkedin_link = req.linkedin_link if req.linkedin_link is not None else existing.linkedin_link
        existing.schematic_file_url = req.schematic_file_url or existing.schematic_file_url
        if req.budget is not None:
            existing.budget = int(req.budget)
        if req.prototype_available is not None:
            existing.prototype_available = bool(req.prototype_available)
        if req.project_date is not None or req.project_year is not None:
            existing.project_date = resolved_date
            existing.project_year = resolved_year
        existing.visibility = vis
        if req.team_members is not None:
            existing.team_members = req.team_members
        db.commit()
        db.refresh(existing)
        return {
            "success": True,
            "message": "Project updated",
            "data": {
                "id": existing.id,
                "title": existing.title,
                "visibility": existing.visibility,
                "project_year": existing.project_year,
            },
        }

    new_proj = Project(
        id=proj_id,
        title=req.title,
        description=desc_val,
        domain=req.domain or "IoT & Embedded Systems",
        leader_roll=req.leader_roll or req.student_roll,
        student_roll=req.student_roll or req.leader_roll,
        student_name=req.student_name,
        team_members=req.team_members or [],
        status=req.status or "active",
        github_link=req.github_link,
        linkedin_link=req.linkedin_link,
        schematic_file_url=req.schematic_file_url,
        budget=int(req.budget or 0),
        prototype_available=bool(req.prototype_available),
        project_date=resolved_date,
        project_year=resolved_year,
        visibility=vis,
    )
    db.add(new_proj)
    db.commit()
    db.refresh(new_proj)

    return {
        "success": True,
        "message": "Project created",
        "data": {
            "id": new_proj.id,
            "title": new_proj.title,
            "visibility": new_proj.visibility,
            "project_year": new_proj.project_year,
        },
    }


@router.delete("/{project_id}")
def delete_project(project_id: str, db: Session = Depends(get_db)):
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(proj)
    db.commit()
    return {"success": True, "message": f"Project {project_id} deleted"}
