import uuid
import json
from datetime import datetime, date
from typing import Optional, List, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc

from backend.app.database import get_db
from backend.app.models import ResearchPublication, Password
from backend.app.security import (
    get_current_user_optional,
    normalize_visibility,
    can_view_by_visibility,
)

router = APIRouter(prefix="/api/publications", tags=["publications"])


class PublicationCreateRequest(BaseModel):
    id: Optional[str] = None
    title: str
    abstract: Optional[str] = ""
    domain: Optional[str] = "IoT & Embedded Systems"
    paper_type: Optional[str] = "conference"
    journal_conference_name: Optional[str] = None
    journal_or_conference: Optional[str] = None
    student_roll: Optional[str] = None
    student_name: Optional[str] = None
    authors: Optional[Any] = None
    doi: Optional[str] = None
    external_url: Optional[str] = None
    doi_or_url: Optional[str] = None
    publication_date: Optional[str] = None
    pdf_file_url: Optional[str] = None
    visibility: Optional[str] = "all"
    status: Optional[str] = "published"


@router.get("")
def list_publications(
    viewer_role: Optional[str] = Query(None),
    current_user: Optional[Password] = Depends(get_current_user_optional),
    db: Session = Depends(get_db),
):
    pubs = db.query(ResearchPublication).order_by(desc(ResearchPublication.created_at)).all()

    results = []
    for p in pubs:
        vis = normalize_visibility(getattr(p, "visibility", "all"))
        if not can_view_by_visibility(vis, viewer_role, current_user, p.student_roll):
            continue

        # Authors parsing
        authors_val = p.authors
        if isinstance(authors_val, str) and authors_val.startswith("["):
            try:
                authors_val = json.loads(authors_val)
            except Exception:
                authors_val = [authors_val]
        elif isinstance(authors_val, str):
            authors_val = [a.strip() for a in authors_val.split(",") if a.strip()]

        pub_year = p.publication_date.year if p.publication_date else (p.created_at.year if p.created_at else date.today().year)
        results.append({
            "id": p.id,
            "title": p.title,
            "abstract": "",
            "domain": getattr(p, "domain", None) or "IoT & Embedded Systems",
            "paper_type": getattr(p, "paper_type", None) or "conference",
            "journal_conference_name": p.journal_or_conference or "",
            "venue": p.journal_or_conference or "",
            "student_roll": p.student_roll or "",
            "student_name": p.student_name or "",
            "authors": authors_val or [p.student_name or "Author"],
            "doi": p.doi_or_url or "",
            "external_url": p.doi_or_url or "",
            "pdf_file_url": p.pdf_file_url,
            "publication_date": p.publication_date.isoformat() if p.publication_date else (p.created_at.isoformat() if p.created_at else None),
            "publication_year": pub_year,
            "visibility": vis,
            "is_public": vis == "all",
            "status": p.status,
            "created_at": p.created_at.isoformat() if p.created_at else None
        })

    return {"success": True, "data": results}


@router.post("")
def create_or_update_publication(req: PublicationCreateRequest, db: Session = Depends(get_db)):
    pub_id = req.id or f"PUB-{uuid.uuid4().hex[:8].upper()}"

    venue = req.journal_conference_name or req.journal_or_conference or ""
    doi_url = req.doi or req.external_url or req.doi_or_url or ""
    vis = normalize_visibility(req.visibility)
    domain_val = (req.domain or "").strip() or "IoT & Embedded Systems"
    paper_type_val = (req.paper_type or "").strip() or "conference"
    
    # Process authors into string
    authors_str = ""
    if isinstance(req.authors, list):
        authors_str = ", ".join(str(a) for a in req.authors)
    elif isinstance(req.authors, str):
        authors_str = req.authors
    else:
        authors_str = req.student_name or ""

    # Parse date
    pub_date = None
    if req.publication_date:
        try:
            pub_date = datetime.fromisoformat(req.publication_date.split("T")[0]).date()
        except Exception:
            pub_date = date.today()

    existing = db.query(ResearchPublication).filter(ResearchPublication.id == pub_id).first()
    if existing:
        existing.title = req.title
        existing.authors = authors_str or existing.authors
        existing.student_roll = req.student_roll or existing.student_roll
        existing.student_name = req.student_name or existing.student_name
        existing.domain = domain_val
        existing.paper_type = paper_type_val
        existing.journal_or_conference = venue or existing.journal_or_conference
        if pub_date:
            existing.publication_date = pub_date
        existing.doi_or_url = doi_url or existing.doi_or_url
        existing.pdf_file_url = req.pdf_file_url or existing.pdf_file_url
        existing.visibility = vis
        existing.status = req.status or existing.status
        db.commit()
        db.refresh(existing)
        return {"success": True, "message": "Publication updated", "data": {"id": existing.id, "title": existing.title, "visibility": existing.visibility}}

    new_pub = ResearchPublication(
        id=pub_id,
        title=req.title,
        authors=authors_str,
        student_roll=req.student_roll,
        student_name=req.student_name,
        domain=domain_val,
        paper_type=paper_type_val,
        journal_or_conference=venue,
        publication_date=pub_date or date.today(),
        doi_or_url=doi_url,
        pdf_file_url=req.pdf_file_url,
        visibility=vis,
        status=req.status or "published"
    )
    db.add(new_pub)
    db.commit()
    db.refresh(new_pub)

    return {"success": True, "message": "Publication registered", "data": {"id": new_pub.id, "title": new_pub.title, "visibility": new_pub.visibility}}


@router.delete("/{pub_id}")
def delete_publication(pub_id: str, db: Session = Depends(get_db)):
    pub = db.query(ResearchPublication).filter(ResearchPublication.id == pub_id).first()
    if not pub:
        raise HTTPException(status_code=404, detail="Publication not found")
    db.delete(pub)
    db.commit()
    return {"success": True, "message": f"Publication {pub_id} deleted"}
