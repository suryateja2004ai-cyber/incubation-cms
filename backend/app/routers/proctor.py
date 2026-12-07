import io
import re
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
import pdfplumber

from backend.app.database import get_db
from backend.app.models import Password, StudentAttendance, ExamSession, ExamMarksEntry
from backend.app.security import verify_password, create_access_token

router = APIRouter(prefix="/api/proctor", tags=["Proctor Diary Hub"])

VALID_MONTH_SLOTS = ("Month 1", "Month 2", "Month 3", "Final")
OVERALL_TOTAL_CODE = "__OVERALL_TOTAL__"
ROLL_PATTERN = re.compile(r"\b(\d{2}[A-Z0-9]{2}\d[A-Z][A-Z0-9]{3,5})\b", re.IGNORECASE)
COURSE_CODE_PATTERN = re.compile(r"\b(\d{2}[A-Z]{1,4}\d[A-Z0-9]{1,6}|[A-Z]{2,5}\d{3,4}[A-Z]?)\b", re.IGNORECASE)
PERCENT_TOKEN_PATTERN = re.compile(r"(\d{1,3}(?:\.\d+)?)\s*%?")
NON_COURSE_WORDS = {
    "TOTAL", "TOT", "ROLL", "ROLLNO", "REGD", "REGNO", "HTNO", "SLNO", "SNO",
    "NAME", "PERCENT", "PERCENTAGE", "ATT", "ATTENDANCE", "MAX", "YEAR", "SEM",
    "BRANCH", "SEC", "SECTION", "PAGE", "DATE", "ROOM", "BATCH", "VRSEC",
}
MONTH_PREFIX_PATTERN = re.compile(r"^(\d{1,2})?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)\d{2,4}$", re.IGNORECASE)


def _normalize_branch(raw: Optional[str]) -> str:
    b = re.sub(r"\s+", " ", (raw or "ECE").strip()).upper()
    if "ELECTRONICS & COMMUNICATION" in b or "ELECTRONICS AND COMMUNICATION" in b or b == "ECE":
        return "ECE"
    if "COMPUTER SCIENCE" in b or b == "CSE":
        return "CSE"
    if "INFORMATION TECHNOLOGY" in b or b == "IT":
        return "IT"
    if "MECHANICAL" in b or b == "MECH":
        return "MECH"
    if "CIVIL" in b:
        return "CIVIL"
    if "ELECTRICAL" in b or b == "EEE":
        return "EEE"
    return b


class StudentProctorLoginRequest(BaseModel):
    roll_number: str
    password: str


class CrAssignmentRequest(BaseModel):
    roll_number: str
    is_cr: bool
    actor_role: Optional[str] = "faculty"
    actor_id: Optional[str] = None


class SubjectMeta(BaseModel):
    subject_code: str
    subject_name: Optional[str] = None


class SubjectCellValue(BaseModel):
    fraction: Optional[str] = None
    attended: Optional[int] = None
    total: Optional[int] = None
    percentage: float


class AttendancePublishRow(BaseModel):
    roll_number: str
    student_name: Optional[str] = None
    attendance_percentage: Optional[float] = None
    fraction: Optional[str] = None
    attended: Optional[int] = None
    total: Optional[int] = None
    subjects: Optional[Dict[str, Optional[SubjectCellValue]]] = None
    total_fraction: Optional[str] = None
    total_attended: Optional[int] = None
    total_classes: Optional[int] = None
    overall_percentage: Optional[float] = None


class AttendancePublishRequest(BaseModel):
    branch: str
    year: int
    section: str
    subject_code: Optional[str] = None
    subject_name: Optional[str] = None
    month_slot: str
    uploaded_by: str
    uploader_role: Optional[str] = "student"
    subjects: Optional[List[SubjectMeta]] = None
    rows: List[AttendancePublishRow]


def _normalize_month_slot(slot: str) -> str:
    clean = re.sub(r"\s+", " ", (slot or "").strip()).lower()
    mapping = {
        "month 1": "Month 1",
        "month1": "Month 1",
        "m1": "Month 1",
        "month 2": "Month 2",
        "month2": "Month 2",
        "m2": "Month 2",
        "month 3": "Month 3",
        "month3": "Month 3",
        "m3": "Month 3",
        "final": "Final",
        "final attendance": "Final",
    }
    if clean not in mapping:
        raise HTTPException(
            status_code=400,
            detail="Invalid period. Must be one of: Month 1, Month 2, Month 3, or Final.",
        )
    return mapping[clean]


def _verify_uploader_authorized(
    db: Session,
    uploader_id: str,
    uploader_role: str,
    target_branch: Optional[str] = None,
    target_year: Optional[int] = None,
    target_section: Optional[str] = None,
) -> Password:
    """Allows any logged-in student in the target Branch+Year+Section or any Faculty/Admin to upload PDFs."""
    clean_id = (uploader_id or "").strip().upper()
    if not clean_id:
        raise HTTPException(status_code=401, detail="Uploader identity is required.")

    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_id
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail="Uploader account not found.")

    db_role = (user.role or "student").strip().lower()
    is_fac_or_admin = db_role in ("faculty", "mentor", "teacher", "admin", "substitute_admin", "sir")
    if is_fac_or_admin:
        return user

    # Any logged-in student in the same Branch + Year + Section is permitted to upload their class PDF
    user_branch = _normalize_branch(user.branch or user.department or "ECE")
    user_year = int(user.year or user.academic_year_at_start or 2)
    user_section = (user.section or "A").strip().upper()
    norm_target_branch = _normalize_branch(target_branch) if target_branch else None
    if (
        (norm_target_branch and norm_target_branch != user_branch)
        or (target_year is not None and int(target_year) != user_year)
        or (target_section and target_section.strip().upper() != user_section)
    ):
        raise HTTPException(
            status_code=403,
            detail=f"Student uploads are scoped to your class ({user_branch} Year {user_year} Sec {user_section}).",
        )
    return user


def _parse_pct_from_cell(cell_text: str) -> Optional[float]:
    if not cell_text:
        return None
    s = str(cell_text).strip().replace(",", "")
    m = re.fullmatch(r"(\d{1,3}(?:\.\d+)?)\s*%?", s)
    if not m:
        return None
    val = float(m.group(1))
    if 0.0 <= val <= 100.0:
        return round(val, 2)
    return None


def _extract_course_code(cell_text: str) -> Optional[str]:
    if not cell_text:
        return None
    s = re.sub(r"\s+", " ", str(cell_text).strip()).upper()
    if not s or ROLL_PATTERN.search(s):
        return None
    for m in COURSE_CODE_PATTERN.finditer(s):
        cand = m.group(1).upper()
        if cand in NON_COURSE_WORDS or MONTH_PREFIX_PATTERN.match(cand) or ROLL_PATTERN.fullmatch(cand):
            continue
        if any(ch.isdigit() for ch in cand) and any(ch.isalpha() for ch in cand):
            return cand
    return None


def _parse_fraction_or_pct_cell(cell_text: str) -> Tuple[str, Optional[Dict[str, Any]]]:
    """Parses cells like '29/37', '18/20', '-', or '84.5%'. Returns (kind, value_dict)."""
    s = re.sub(r"\s+", " ", str(cell_text or "").strip())
    if not s or re.fullmatch(r"[-–—]+|N/?A|NIL|ABS", s, re.IGNORECASE):
        return ("dash", None)

    frac_match = re.search(r"(\d+)\s*/\s*(\d+)", s)
    if frac_match:
        att = int(frac_match.group(1))
        tot = int(frac_match.group(2))
        pct = round(min(100.0, max(0.0, (att / tot) * 100.0)), 2) if tot > 0 else 0.0
        return ("fraction", {
            "fraction": f"{att}/{tot}",
            "attended": att,
            "total": tot,
            "percentage": pct,
        })

    pct_only = _parse_pct_from_cell(s)
    if pct_only is not None:
        return ("pct", {
            "fraction": None,
            "attended": None,
            "total": None,
            "percentage": pct_only,
        })

    return ("other", None)


def _scan_subject_names_from_text(all_text: str) -> Dict[str, str]:
    """Finds optional course legend entries like '23EC7301 - Digital Signal Processing' in the PDF."""
    names: Dict[str, str] = {}
    for line in (all_text or "").splitlines():
        m = re.match(r"^\s*([A-Z0-9]{5,12})\s*[-–:]\s*([A-Za-z][A-Za-z0-9\s,&()./-]{3,90})\s*$", line.strip())
        if m:
            code = _extract_course_code(m.group(1))
            title = re.sub(r"\s+", " ", m.group(2)).strip()
            if code and title and not ROLL_PATTERN.search(code):
                names[code] = title
    return names


def _detect_cumulative_header(cells: List[str]) -> Optional[Dict[str, Any]]:
    """Detects a cumulative attendance header row containing course code columns + TOTAL + %."""
    course_cols: List[Tuple[int, str]] = []
    seen_codes = set()
    total_col: Optional[int] = None
    pct_col: Optional[int] = None
    name_col: Optional[int] = None

    for idx, cell in enumerate(cells):
        c_up = re.sub(r"\s+", " ", str(cell or "").strip()).upper()
        if not c_up:
            continue
        code = _extract_course_code(c_up)
        if code and code not in seen_codes:
            course_cols.append((idx, code))
            seen_codes.add(code)
            continue
        if "TOTAL" in c_up or c_up in ("TOT", "OVERALL"):
            total_col = idx
        elif "%" in c_up or "PERCENT" in c_up or "ATT%" in c_up or c_up == "PER":
            pct_col = idx
        elif "NAME" in c_up and "ROLL" not in c_up:
            name_col = idx

    if len(course_cols) >= 2 or (len(course_cols) == 1 and (total_col is not None or pct_col is not None)):
        return {
            "course_cols": course_cols,
            "total_col": total_col,
            "pct_col": pct_col,
            "name_col": name_col,
        }
    return None


def _extract_cumulative_pdf(pdf_bytes: bytes, db: Session) -> Optional[Dict[str, Any]]:
    """
    Extracts VRSEC Cumulative Attendance matrix from digital PDF tables (and whitespace text fallback):
      - Detects all course code columns across the header row (e.g., 23EC7301, 23EC7302, 23EC7303A...) + TOTAL + %
      - Extracts each student's per-subject fraction ('29/37') and computed %, omitting '-' (unenrolled electives)
      - Extracts TOTAL fraction ('210/250') and overall % column
    """
    extracted_rows: Dict[str, Dict[str, Any]] = {}
    ordered_codes: List[str] = []
    seen_codes = set()
    all_page_texts: List[str] = []
    active_schema: Optional[Dict[str, Any]] = None

    def register_code(c: str):
        if c not in seen_codes:
            seen_codes.add(c)
            ordered_codes.append(c)

    def process_table(table: List[List[Any]]) -> int:
        nonlocal active_schema
        rows_added = 0
        for row in table:
            if not row:
                continue
            cells = [re.sub(r"\s+", " ", str(c or "").strip()) for c in row]
            header = _detect_cumulative_header(cells)
            if header:
                active_schema = header
                for _, code in header["course_cols"]:
                    register_code(code)
                continue

            if not active_schema:
                continue

            roll_found = None
            roll_col = -1
            for idx, cell in enumerate(cells):
                m = ROLL_PATTERN.search(cell.upper())
                if m:
                    roll_found = m.group(1).upper()
                    roll_col = idx
                    break
            if not roll_found:
                continue

            subj_map: Dict[str, Optional[Dict[str, Any]]] = {}
            for col_idx, code in active_schema["course_cols"]:
                register_code(code)
                if 0 <= col_idx < len(cells):
                    kind, parsed = _parse_fraction_or_pct_cell(cells[col_idx])
                    if kind in ("fraction", "pct") and parsed:
                        subj_map[code] = parsed
                    elif kind == "dash":
                        subj_map[code] = None

            total_fraction = None
            total_attended = None
            total_classes = None
            if active_schema["total_col"] is not None and 0 <= active_schema["total_col"] < len(cells):
                kind, t_parsed = _parse_fraction_or_pct_cell(cells[active_schema["total_col"]])
                if kind == "fraction" and t_parsed:
                    total_fraction = t_parsed["fraction"]
                    total_attended = t_parsed["attended"]
                    total_classes = t_parsed["total"]

            overall_pct = None
            if active_schema["pct_col"] is not None and 0 <= active_schema["pct_col"] < len(cells):
                overall_pct = _parse_pct_from_cell(cells[active_schema["pct_col"]])

            if overall_pct is None and total_attended is not None and total_classes:
                overall_pct = round(min(100.0, max(0.0, (total_attended / total_classes) * 100.0)), 2)

            if total_fraction is None:
                att_vals = [v["attended"] for v in subj_map.values() if v and v.get("attended") is not None]
                tot_vals = [v["total"] for v in subj_map.values() if v and v.get("total") is not None]
                if tot_vals and sum(tot_vals) > 0:
                    total_attended = sum(att_vals)
                    total_classes = sum(tot_vals)
                    total_fraction = f"{total_attended}/{total_classes}"
                    if overall_pct is None:
                        overall_pct = round(min(100.0, max(0.0, (total_attended / total_classes) * 100.0)), 2)

            # Need at least one enrolled subject OR overall total/% to accept row
            if not any(v is not None for v in subj_map.values()) and overall_pct is None and total_fraction is None:
                continue

            parsed_name = ""
            name_col = active_schema.get("name_col")
            if name_col is not None and 0 <= name_col < len(cells):
                cand = cells[name_col]
                if cand and not ROLL_PATTERN.search(cand.upper()) and _parse_pct_from_cell(cand) is None:
                    parsed_name = cand
            if not parsed_name:
                for idx, cand in enumerate(cells):
                    if idx == roll_col or idx >= active_schema["course_cols"][0][0]:
                        continue
                    if re.search(r"[A-Za-z]{2,}", cand) and not ROLL_PATTERN.search(cand.upper()) and _parse_pct_from_cell(cand) is None:
                        parsed_name = cand
                        break

            extracted_rows[roll_found] = {
                "roll_number": roll_found,
                "student_name": parsed_name,
                "subjects": subj_map,
                "total_fraction": total_fraction,
                "total_attended": total_attended,
                "total_classes": total_classes,
                "overall_percentage": overall_pct,
            }
            rows_added += 1
        return rows_added

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            raw_text = page.extract_text() or ""
            all_page_texts.append(raw_text)

            found_on_page = 0
            for table in (page.extract_tables() or []):
                found_on_page += process_table(table)

            if found_on_page == 0:
                for table in (page.extract_tables({"vertical_strategy": "text", "horizontal_strategy": "text"}) or []):
                    found_on_page += process_table(table)

        # Tier 3 whitespace text fallback across full document text if table extraction yielded no cumulative rows
        if not extracted_rows:
            header_codes: List[str] = []
            has_total = False
            has_pct = False
            for line in "\n".join(all_page_texts).splitlines():
                tokens = line.split()
                codes_in_line: List[str] = []
                for tok in tokens:
                    c = _extract_course_code(tok)
                    if c and c not in codes_in_line:
                        codes_in_line.append(c)
                if len(codes_in_line) >= 2:
                    header_codes = codes_in_line
                    for c in header_codes:
                        register_code(c)
                    up_line = line.upper()
                    has_total = "TOTAL" in up_line or "TOT" in up_line
                    has_pct = "%" in up_line or "PERCENT" in up_line
                    continue

                if not header_codes:
                    continue
                m_roll = ROLL_PATTERN.search(line.upper())
                if not m_roll:
                    continue
                roll_found = m_roll.group(1).upper()
                tail = line[m_roll.end():].strip()

                # Separate leading student name from data tokens ('29/37', '-', '84.5%')
                first_data = re.search(r"(\d+\s*/\s*\d+|(?<=\s)-(?=\s|$))", tail)
                if not first_data:
                    continue
                parsed_name = tail[:first_data.start()].strip()
                data_part = re.sub(r"\s*/\s*", "/", tail[first_data.start():])
                raw_tokens = re.findall(r"\d+/\d+|\d+(?:\.\d+)?%?|-+", data_part)
                if len(raw_tokens) < len(header_codes):
                    continue

                subj_map: Dict[str, Optional[Dict[str, Any]]] = {}
                for i, code in enumerate(header_codes):
                    kind, parsed = _parse_fraction_or_pct_cell(raw_tokens[i])
                    subj_map[code] = parsed if kind in ("fraction", "pct") else None

                extra = raw_tokens[len(header_codes):]
                total_fraction = None
                total_attended = None
                total_classes = None
                overall_pct = None
                if has_total and extra:
                    kind, t_parsed = _parse_fraction_or_pct_cell(extra[0])
                    if kind == "fraction" and t_parsed:
                        total_fraction = t_parsed["fraction"]
                        total_attended = t_parsed["attended"]
                        total_classes = t_parsed["total"]
                    extra = extra[1:]
                if extra:
                    overall_pct = _parse_pct_from_cell(extra[-1])
                if overall_pct is None and total_attended is not None and total_classes:
                    overall_pct = round(min(100.0, max(0.0, (total_attended / total_classes) * 100.0)), 2)

                extracted_rows[roll_found] = {
                    "roll_number": roll_found,
                    "student_name": parsed_name,
                    "subjects": subj_map,
                    "total_fraction": total_fraction,
                    "total_attended": total_attended,
                    "total_classes": total_classes,
                    "overall_percentage": overall_pct,
                }

    if not extracted_rows or not ordered_codes:
        return None

    # Cross-fill official student names from PostgreSQL where available
    rolls = list(extracted_rows.keys())
    known_students = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)).in_(rolls)
    ).all()
    name_map = {
        (s.roll_number or "").strip().upper(): s.student_name
        for s in known_students
        if s.student_name
    }

    legend_names = _scan_subject_names_from_text("\n".join(all_page_texts))
    subjects_meta = [
        {"subject_code": c, "subject_name": legend_names.get(c, c)}
        for c in ordered_codes
    ]

    final_rows = []
    for r in sorted(rolls):
        item = extracted_rows[r]
        if name_map.get(r):
            item["student_name"] = name_map[r]
        final_rows.append(item)

    return {
        "mode": "cumulative",
        "subjects": subjects_meta,
        "rows": final_rows,
    }


def _extract_attendance_rows_from_pdf(pdf_bytes: bytes, db: Session) -> List[Dict[str, Any]]:
    extracted: Dict[str, Dict[str, Any]] = {}

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            tables = page.extract_tables() or []
            for table in tables:
                pct_col_idx = None
                name_col_idx = None

                for row in table:
                    if not row:
                        continue
                    cells = [re.sub(r"\s+", " ", str(c or "").strip()) for c in row]
                    joined_lower = " ".join(cells).lower()

                    # Detect column indices from header rows
                    if any(k in joined_lower for k in ("roll", "regd", "reg no", "htno", "hall ticket")) and (
                        "%" in joined_lower or "att" in joined_lower or "percent" in joined_lower
                    ):
                        for idx, h in enumerate(cells):
                            hl = h.lower()
                            if "%" in hl or "percent" in hl or "att%" in hl or hl == "attendance":
                                pct_col_idx = idx
                            elif "name" in hl:
                                name_col_idx = idx
                        continue

                    roll_found = None
                    roll_col = -1
                    for idx, cell in enumerate(cells):
                        m = ROLL_PATTERN.search(cell.upper())
                        if m:
                            roll_found = m.group(1).upper()
                            roll_col = idx
                            break
                    if not roll_found:
                        continue

                    pct_val = None
                    if pct_col_idx is not None and 0 <= pct_col_idx < len(cells):
                        pct_val = _parse_pct_from_cell(cells[pct_col_idx])

                    # Fallback: check explicit '%' cell first, then last numeric 0..100 cell
                    if pct_val is None:
                        for idx in range(len(cells) - 1, -1, -1):
                            if idx == roll_col or "%" not in cells[idx]:
                                continue
                            parsed = _parse_pct_from_cell(cells[idx])
                            if parsed is not None:
                                pct_val = parsed
                                break

                    if pct_val is None:
                        for idx in range(len(cells) - 1, -1, -1):
                            if idx == roll_col:
                                continue
                            # Avoid picking S.No at col 0 if row starts with serial integer
                            if idx == 0 and roll_col > 0:
                                continue
                            parsed = _parse_pct_from_cell(cells[idx])
                            if parsed is not None:
                                pct_val = parsed
                                break

                    if pct_val is None:
                        continue

                    parsed_name = ""
                    if name_col_idx is not None and 0 <= name_col_idx < len(cells):
                        cand = cells[name_col_idx]
                        if cand and not ROLL_PATTERN.search(cand.upper()) and _parse_pct_from_cell(cand) is None:
                            parsed_name = cand
                    if not parsed_name:
                        for idx, cand in enumerate(cells):
                            if idx == roll_col:
                                continue
                            if re.search(r"[A-Za-z]{2,}", cand) and not ROLL_PATTERN.search(cand.upper()) and _parse_pct_from_cell(cand) is None:
                                parsed_name = cand
                                break

                    extracted[roll_found] = {
                        "roll_number": roll_found,
                        "student_name": parsed_name,
                        "attendance_percentage": pct_val,
                    }

            # Text fallback for PDFs where lines do not form drawn table borders
            raw_text = page.extract_text() or ""
            for line in raw_text.splitlines():
                m = ROLL_PATTERN.search(line.upper())
                if not m:
                    continue
                roll_found = m.group(1).upper()
                if roll_found in extracted:
                    continue
                tail = line[m.end():].strip()
                pct_val = None
                pct_matches = re.findall(r"(\d{1,3}(?:\.\d+)?)\s*%", tail)
                if pct_matches:
                    v = float(pct_matches[-1])
                    if 0.0 <= v <= 100.0:
                        pct_val = round(v, 2)
                if pct_val is None:
                    num_tokens = re.findall(r"\b(\d{1,3}(?:\.\d+)?)\b", tail)
                    for tok in reversed(num_tokens):
                        v = float(tok)
                        if 0.0 <= v <= 100.0:
                            pct_val = round(v, 2)
                            break
                if pct_val is None:
                    continue

                # Extract alpha text between roll and numeric columns as name guess
                alpha_match = re.search(r"^([A-Za-z.\s]{2,50}?)(?=\d|$)", tail)
                parsed_name = alpha_match.group(1).strip() if alpha_match else ""
                extracted[roll_found] = {
                    "roll_number": roll_found,
                    "student_name": parsed_name,
                    "attendance_percentage": pct_val,
                }

    if not extracted:
        return []

    # Cross-fill official student names from PostgreSQL where available
    rolls = list(extracted.keys())
    known_students = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)).in_(rolls)
    ).all()
    name_map = {
        (s.roll_number or "").strip().upper(): s.student_name
        for s in known_students
        if s.student_name
    }

    rows = []
    for r in sorted(rolls):
        item = extracted[r]
        if name_map.get(r):
            item["student_name"] = name_map[r]
        rows.append(item)
    return rows


def _map_exam_name_to_slot(exam_name: str) -> Optional[str]:
    norm = re.sub(r"[\s_\-]+", " ", (exam_name or "").strip().lower())
    if any(k in norm for k in ("class test 1", "classtest 1", "ct 1", "ct1", "test 1")):
        return "class_test_1"
    if any(k in norm for k in ("class test 2", "classtest 2", "ct 2", "ct2", "test 2")):
        return "class_test_2"
    if any(k in norm for k in ("sessional 1", "sess 1", "s1", "mid 1")):
        return "sessional_1"
    if any(k in norm for k in ("sessional 2", "sess 2", "s2", "mid 2")):
        return "sessional_2"
    return None


@router.post("/student-auth")
def student_proctor_login(payload: StudentProctorLoginRequest, db: Session = Depends(get_db)):
    """Authenticates a registered student (or CR) for the Exam Marks Portal Proctor Diary Hub."""
    clean_roll = (payload.roll_number or "").strip().upper()
    clean_pwd = (payload.password or "").strip()
    if not clean_roll or not clean_pwd:
        raise HTTPException(status_code=400, detail="Student Roll Number and Password are required.")

    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()
    if not user:
        raise HTTPException(status_code=404, detail=f"Student account '{clean_roll}' not found.")

    role = (user.role or "student").strip().lower()
    if role != "student":
        raise HTTPException(status_code=403, detail="Please use Faculty Login for faculty accounts.")

    if not verify_password(clean_pwd, user.password):
        raise HTTPException(status_code=401, detail="Invalid password for this Student Roll Number.")

    token = create_access_token({
        "sub": user.roll_number,
        "roll_number": user.roll_number,
        "role": "student",
        "name": user.student_name,
        "is_cr": bool(getattr(user, "is_cr", False)),
    })

    return {
        "success": True,
        "token": token,
        "student": {
            "roll_number": user.roll_number.strip().upper(),
            "student_name": user.student_name,
            "branch": _normalize_branch(user.branch or user.department or "ECE"),
            "year": int(user.year or user.academic_year_at_start or 2),
            "section": (user.section or "A").strip().upper(),
            "is_cr": bool(getattr(user, "is_cr", False)),
        },
    }


@router.get("/cr-students")
def list_cr_candidates(
    branch: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    section: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Lists student accounts filtered by Branch + Year + Section for Faculty/Admin CR designation."""
    query = db.query(Password).filter(
        or_(Password.role == "student", Password.role == None)
    )
    if branch and branch.strip().upper() != "ALL":
        b = branch.strip().upper()
        query = query.filter(func.upper(func.coalesce(Password.branch, Password.department, "ECE")) == b)
    if year is not None:
        query = query.filter(func.coalesce(Password.year, Password.academic_year_at_start, 2) == int(year))
    if section and section.strip().upper() != "ALL":
        query = query.filter(func.upper(func.coalesce(Password.section, "A")) == section.strip().upper())

    students = query.order_by(Password.roll_number.asc()).all()
    q_clean = (search or "").strip().lower()
    rows = []
    for s in students:
        if q_clean:
            if q_clean not in (s.roll_number or "").lower() and q_clean not in (s.student_name or "").lower():
                continue
        rows.append({
            "roll_number": (s.roll_number or "").strip().upper(),
            "student_name": s.student_name,
            "branch": (s.branch or s.department or "ECE").strip().upper(),
            "year": int(s.year or s.academic_year_at_start or 2),
            "section": (s.section or "A").strip().upper(),
            "is_cr": bool(getattr(s, "is_cr", False)),
        })
    return {"success": True, "students": rows}


@router.put("/cr-assignment")
def assign_class_representative(payload: CrAssignmentRequest, db: Session = Depends(get_db)):
    """Allows Faculty, Admin, or Sub-Admin to assign or revoke Class Representative (CR) status."""
    actor_role = (payload.actor_role or "").strip().lower()
    if actor_role not in ("faculty", "mentor", "teacher", "admin", "substitute_admin", "sir"):
        raise HTTPException(
            status_code=403,
            detail="Access Denied: Only Faculty or Admin can assign Class Representatives (CRs).",
        )

    clean_roll = (payload.roll_number or "").strip().upper()
    if not clean_roll:
        raise HTTPException(status_code=400, detail="Student Roll Number is required.")

    student = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()
    if not student:
        raise HTTPException(status_code=404, detail=f"Student {clean_roll} not found.")
    if (student.role or "student").strip().lower() != "student":
        raise HTTPException(status_code=400, detail="CR designation applies strictly to student accounts.")

    student.is_cr = bool(payload.is_cr)
    db.commit()
    db.refresh(student)

    return {
        "success": True,
        "roll_number": student.roll_number,
        "student_name": student.student_name,
        "branch": (student.branch or student.department or "ECE").strip().upper(),
        "year": int(student.year or student.academic_year_at_start or 2),
        "section": (student.section or "A").strip().upper(),
        "is_cr": bool(student.is_cr),
        "message": f"{student.student_name} ({student.roll_number}) {'designated as CR' if student.is_cr else 'removed from CR role'}.",
    }


@router.post("/attendance/parse-pdf")
async def parse_attendance_pdf(
    file: UploadFile = File(...),
    branch: str = Form(...),
    year: int = Form(...),
    section: str = Form(...),
    month_slot: str = Form(...),
    uploader_id: str = Form(...),
    uploader_role: str = Form("student"),
    subject_code: Optional[str] = Form(None),
    subject_name: Optional[str] = Form(None),
    db: Session = Depends(get_db),
):
    """
    Extracts VRSEC Cumulative Attendance (multi-subject course columns + TOTAL + %) via pdfplumber,
    or falls back to single-subject parsing if optional Subject Code is provided.
    """
    clean_branch = _normalize_branch(branch)
    clean_section = section.strip().upper()
    clean_subj_code = (subject_code or "").strip().upper()
    clean_subj_name = (subject_name or "").strip()
    slot = _normalize_month_slot(month_slot)

    _verify_uploader_authorized(
        db,
        uploader_id=uploader_id,
        uploader_role=uploader_role,
        target_branch=clean_branch,
        target_year=year,
        target_section=clean_section,
    )

    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a valid digital .pdf attendance file.")

    pdf_bytes = await file.read()
    if not pdf_bytes:
        raise HTTPException(status_code=400, detail="Uploaded PDF file is empty.")

    try:
        cumulative = _extract_cumulative_pdf(pdf_bytes, db)
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"Could not read PDF file: {str(ex)}")

    if cumulative:
        return {
            "success": True,
            "mode": "cumulative",
            "branch": clean_branch,
            "year": int(year),
            "section": clean_section,
            "month_slot": slot,
            "subjects": cumulative["subjects"],
            "rows": cumulative["rows"],
            "count": len(cumulative["rows"]),
        }

    # Fallback for legacy single-subject PDF sheets
    if not clean_subj_code:
        raise HTTPException(
            status_code=400,
            detail="Could not detect course code columns (e.g. 23EC7301, 23EC7302) in this PDF. Ensure it is the computer-generated VRSEC Cumulative Attendance PDF, or provide a Subject Code for a single-subject sheet.",
        )

    try:
        single_rows = _extract_attendance_rows_from_pdf(pdf_bytes, db)
    except Exception as ex:
        raise HTTPException(status_code=400, detail=f"Could not read PDF file: {str(ex)}")

    if not single_rows:
        raise HTTPException(
            status_code=400,
            detail="No roll numbers and attendance percentages were found in this PDF. Please ensure it is a computer-generated digital PDF (not a scanned photo).",
        )

    effective_name = clean_subj_name or clean_subj_code
    unified_rows = [
        {
            "roll_number": r["roll_number"],
            "student_name": r.get("student_name", ""),
            "attendance_percentage": r["attendance_percentage"],
            "subjects": {
                clean_subj_code: {
                    "fraction": None,
                    "attended": None,
                    "total": None,
                    "percentage": r["attendance_percentage"],
                }
            },
            "total_fraction": None,
            "total_attended": None,
            "total_classes": None,
            "overall_percentage": r["attendance_percentage"],
        }
        for r in single_rows
    ]
    return {
        "success": True,
        "mode": "single",
        "branch": clean_branch,
        "year": int(year),
        "section": clean_section,
        "subject_code": clean_subj_code,
        "subject_name": effective_name,
        "month_slot": slot,
        "subjects": [{"subject_code": clean_subj_code, "subject_name": effective_name}],
        "rows": unified_rows,
        "count": len(unified_rows),
    }


@router.post("/attendance/publish")
def publish_attendance_rows(payload: AttendancePublishRequest, db: Session = Depends(get_db)):
    """Upserts previewed cumulative or single-subject PDF attendance rows into PostgreSQL."""
    clean_branch = _normalize_branch(payload.branch)
    clean_section = payload.section.strip().upper()
    slot = _normalize_month_slot(payload.month_slot)

    if not payload.rows:
        raise HTTPException(status_code=400, detail="No attendance rows to publish.")

    uploader = _verify_uploader_authorized(
        db,
        uploader_id=payload.uploaded_by,
        uploader_role=payload.uploader_role or "student",
        target_branch=clean_branch,
        target_year=payload.year,
        target_section=clean_section,
    )

    def upsert_record(
        clean_roll: str,
        student_name: Optional[str],
        subj_code: str,
        subj_name: str,
        pct: float,
        attended: Optional[int] = None,
        total: Optional[int] = None,
        fraction_text: Optional[str] = None,
    ):
        clean_pct = max(0.0, min(100.0, round(float(pct), 2)))
        existing = db.query(StudentAttendance).filter(
            func.upper(func.trim(StudentAttendance.subject_code)) == subj_code,
            StudentAttendance.month_slot == slot,
            func.upper(func.trim(StudentAttendance.roll_number)) == clean_roll,
        ).first()

        if existing:
            existing.branch = clean_branch
            existing.year = int(payload.year)
            existing.section = clean_section
            existing.subject_name = subj_name
            if student_name:
                existing.student_name = student_name.strip()
            existing.attendance_percentage = clean_pct
            existing.attended_classes = attended
            existing.total_classes = total
            existing.fraction_text = fraction_text
            existing.uploaded_by = uploader.roll_number
        else:
            db.add(
                StudentAttendance(
                    branch=clean_branch,
                    year=int(payload.year),
                    section=clean_section,
                    subject_code=subj_code,
                    subject_name=subj_name,
                    month_slot=slot,
                    roll_number=clean_roll,
                    student_name=(student_name or "").strip() or None,
                    attendance_percentage=clean_pct,
                    attended_classes=attended,
                    total_classes=total,
                    fraction_text=fraction_text,
                    uploaded_by=uploader.roll_number,
                )
            )

    is_cumulative = bool(payload.subjects) or any(r.subjects is not None for r in payload.rows)
    saved_count = 0
    student_count = 0
    subject_codes_saved = set()

    if is_cumulative:
        subj_name_map: Dict[str, str] = {}
        for s in (payload.subjects or []):
            c = (s.subject_code or "").strip().upper()
            if c and c != OVERALL_TOTAL_CODE:
                subj_name_map[c] = (s.subject_name or c).strip() or c
        for r in payload.rows:
            for code in (r.subjects or {}).keys():
                cu = code.strip().upper()
                if cu and cu != OVERALL_TOTAL_CODE and cu not in subj_name_map:
                    subj_name_map[cu] = cu

        all_uploaded_codes = set(subj_name_map.keys())
        if not all_uploaded_codes:
            raise HTTPException(status_code=400, detail="No subject columns found to publish.")

        for row in payload.rows:
            clean_roll = (row.roll_number or "").strip().upper()
            if not clean_roll:
                continue
            student_count += 1
            enrolled_codes = set()

            for code, cell in (row.subjects or {}).items():
                cu = code.strip().upper()
                if not cu or cu == OVERALL_TOTAL_CODE or cell is None:
                    continue
                enrolled_codes.add(cu)
                subject_codes_saved.add(cu)
                upsert_record(
                    clean_roll=clean_roll,
                    student_name=row.student_name,
                    subj_code=cu,
                    subj_name=subj_name_map.get(cu, cu),
                    pct=cell.percentage,
                    attended=cell.attended,
                    total=cell.total,
                    fraction_text=cell.fraction,
                )
                saved_count += 1

            # Ensure electives marked '-' for this student remain absent even on re-uploads
            dropped_codes = all_uploaded_codes - enrolled_codes
            if dropped_codes:
                db.query(StudentAttendance).filter(
                    func.upper(func.trim(StudentAttendance.roll_number)) == clean_roll,
                    StudentAttendance.month_slot == slot,
                    func.upper(func.trim(StudentAttendance.subject_code)).in_(list(dropped_codes)),
                ).delete(synchronize_session=False)

            if row.overall_percentage is not None or row.total_fraction:
                overall_pct = row.overall_percentage
                if overall_pct is None and row.total_attended is not None and row.total_classes:
                    overall_pct = round((row.total_attended / row.total_classes) * 100.0, 2)
                if overall_pct is not None:
                    upsert_record(
                        clean_roll=clean_roll,
                        student_name=row.student_name,
                        subj_code=OVERALL_TOTAL_CODE,
                        subj_name="TOTAL",
                        pct=overall_pct,
                        attended=row.total_attended,
                        total=row.total_classes,
                        fraction_text=row.total_fraction,
                    )

        db.commit()
        return {
            "success": True,
            "mode": "cumulative",
            "saved_count": saved_count,
            "student_count": student_count,
            "subject_count": len(subject_codes_saved),
            "subjects": sorted(subject_codes_saved),
            "month_slot": slot,
            "message": f"Published {slot} cumulative attendance for {student_count} students across {len(subject_codes_saved)} courses.",
        }

    # Legacy single-subject publish path
    clean_subj_code = (payload.subject_code or "").strip().upper()
    clean_subj_name = (payload.subject_name or clean_subj_code).strip()
    if not clean_subj_code or not clean_subj_name:
        raise HTTPException(status_code=400, detail="Subject Code and Subject Name are required.")

    for row in payload.rows:
        clean_roll = (row.roll_number or "").strip().upper()
        if not clean_roll or row.attendance_percentage is None:
            continue
        upsert_record(
            clean_roll=clean_roll,
            student_name=row.student_name,
            subj_code=clean_subj_code,
            subj_name=clean_subj_name,
            pct=row.attendance_percentage,
            attended=row.attended,
            total=row.total,
            fraction_text=row.fraction,
        )
        saved_count += 1

    db.commit()
    return {
        "success": True,
        "mode": "single",
        "saved_count": saved_count,
        "student_count": saved_count,
        "subject_count": 1,
        "subject_code": clean_subj_code,
        "subject_name": clean_subj_name,
        "month_slot": slot,
        "message": f"Published {saved_count} attendance records for {clean_subj_code} ({slot}).",
    }


@router.get("/attendance/records")
def get_published_attendance(
    branch: Optional[str] = Query(None),
    year: Optional[int] = Query(None),
    section: Optional[str] = Query(None),
    subject_code: Optional[str] = Query(None),
    month_slot: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    """Returns uploaded student_attendance rows for verification by class students and Faculty."""
    query = db.query(StudentAttendance).filter(StudentAttendance.subject_code != OVERALL_TOTAL_CODE)
    if branch:
        query = query.filter(func.upper(StudentAttendance.branch) == _normalize_branch(branch))
    if year is not None:
        query = query.filter(StudentAttendance.year == int(year))
    if section:
        query = query.filter(func.upper(StudentAttendance.section) == section.strip().upper())
    if subject_code:
        query = query.filter(func.upper(StudentAttendance.subject_code) == subject_code.strip().upper())
    if month_slot:
        query = query.filter(StudentAttendance.month_slot == _normalize_month_slot(month_slot))

    rows = query.order_by(StudentAttendance.subject_code.asc(), StudentAttendance.roll_number.asc()).all()
    return {
        "success": True,
        "records": [
            {
                "id": r.id,
                "branch": r.branch,
                "year": r.year,
                "section": r.section,
                "subject_code": r.subject_code,
                "subject_name": r.subject_name,
                "month_slot": r.month_slot,
                "roll_number": r.roll_number,
                "student_name": r.student_name or "",
                "attendance_percentage": float(r.attendance_percentage),
                "fraction_text": r.fraction_text,
                "attended_classes": r.attended_classes,
                "total_classes": r.total_classes,
                "uploaded_by": r.uploaded_by,
                "uploaded_at": r.uploaded_at.isoformat() if r.uploaded_at else None,
            }
            for r in rows
        ],
    }


@router.get("/student-diary/{roll_number}")
def get_student_proctor_diary(roll_number: str, db: Session = Depends(get_db)):
    """
    Returns the unified 8-column Proctor Diary for a student.
    Subject rows are populated directly from the active course codes present for this student's
    Roll Number in the uploaded cumulative attendance PDFs (automatically hiding '-' electives),
    and merged with Class Test 1/2 & Sessional 1/2 marks from exam_marks_entries.
    """
    clean_roll = (roll_number or "").strip().upper()
    if not clean_roll:
        raise HTTPException(status_code=400, detail="Student Roll Number is required.")

    student = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()

    if student:
        branch = _normalize_branch(student.branch or student.department or "ECE")
        year = int(student.year or student.academic_year_at_start or 2)
        section = (student.section or "A").strip().upper()
        student_name = student.student_name
        is_cr = bool(getattr(student, "is_cr", False))
    else:
        branch = "ECE"
        year = 2
        section = "A"
        student_name = f"Student {clean_roll}"
        is_cr = False

    subjects: Dict[str, Dict[str, Any]] = {}

    def ensure_subject(code: str, name: Optional[str] = None):
        c = (code or "").strip().upper()
        if not c or c == OVERALL_TOTAL_CODE:
            return None
        if c not in subjects:
            subjects[c] = {
                "subject_code": c,
                "subject_name": (name or c).strip(),
                "month_1": None,
                "month_1_fraction": None,
                "month_2": None,
                "month_2_fraction": None,
                "month_3": None,
                "month_3_fraction": None,
                "final_attendance": None,
                "final_attendance_fraction": None,
                "class_test_1": None,
                "class_test_1_max": None,
                "class_test_2": None,
                "class_test_2_max": None,
                "sessional_1": None,
                "sessional_1_max": None,
                "sessional_2": None,
                "sessional_2_max": None,
            }
        elif name and subjects[c]["subject_name"] == c:
            subjects[c]["subject_name"] = name.strip()
        return subjects[c]

    # 1. Pull attendance rows specifically uploaded for this student's Roll Number
    all_student_att = db.query(StudentAttendance).filter(
        func.upper(func.trim(StudentAttendance.roll_number)) == clean_roll
    ).all()

    slot_key_map = {
        "Month 1": "month_1",
        "Month 2": "month_2",
        "Month 3": "month_3",
        "Final": "final_attendance",
    }
    total_att_map: Dict[str, StudentAttendance] = {}
    student_subject_att_rows: List[StudentAttendance] = []

    for att in all_student_att:
        subj_u = (att.subject_code or "").strip().upper()
        if subj_u == OVERALL_TOTAL_CODE:
            total_att_map[att.month_slot] = att
        else:
            student_subject_att_rows.append(att)

    for att in student_subject_att_rows:
        row_dict = ensure_subject(att.subject_code, att.subject_name)
        if not row_dict:
            continue
        key = slot_key_map.get(att.month_slot)
        if key:
            row_dict[key] = float(att.attendance_percentage)
            row_dict[f"{key}_fraction"] = att.fraction_text

    # 2. Only if no attendance rows exist yet for this student, fall back to class exam sessions
    if not student_subject_att_rows:
        class_sessions = db.query(ExamSession).filter(
            func.upper(ExamSession.branch) == branch,
            ExamSession.year == year,
            func.upper(ExamSession.section) == section,
        ).all()
        for sess in class_sessions:
            ensure_subject(sess.subject_code, None)

    # 3. Auto-pull Class Test 1/2 & Sessional 1/2 marks submitted for this student's Roll Number
    exam_rows = (
        db.query(ExamMarksEntry, ExamSession)
        .join(ExamSession, ExamMarksEntry.exam_session_id == ExamSession.id)
        .filter(func.upper(func.trim(ExamMarksEntry.roll_number)) == clean_roll)
        .order_by(ExamSession.id.asc())
        .all()
    )
    for entry, sess in exam_rows:
        row_dict = ensure_subject(sess.subject_code, None)
        if not row_dict:
            continue
        exam_key = _map_exam_name_to_slot(sess.exam_name)
        if not exam_key:
            continue
        max_total = round(sum(float(q.get("max_marks", 0) or 0) for q in (sess.questions_schema or [])), 2)
        row_dict[exam_key] = round(float(entry.total_marks or 0.0), 2)
        row_dict[f"{exam_key}_max"] = max_total if max_total > 0 else None

    subject_list = sorted(subjects.values(), key=lambda x: x["subject_code"])

    # 4. Compute column averages & totals (preferring PDF TOTAL / % when present)
    def col_avg(key: str) -> Optional[float]:
        vals = [s[key] for s in subject_list if s[key] is not None]
        return round(sum(vals) / len(vals), 2) if vals else None

    def col_sum(key: str) -> Optional[float]:
        vals = [s[key] for s in subject_list if s[key] is not None]
        return round(sum(vals), 2) if vals else None

    def col_max_sum(key: str) -> Optional[float]:
        vals = [s[f"{key}_max"] for s in subject_list if s[key] is not None and s[f"{key}_max"] is not None]
        return round(sum(vals), 2) if vals else None

    slot_avgs: Dict[str, Optional[float]] = {}
    slot_fracs: Dict[str, Optional[str]] = {}
    for slot_label, key in slot_key_map.items():
        tot_rec = total_att_map.get(slot_label)
        if tot_rec is not None:
            slot_avgs[key] = float(tot_rec.attendance_percentage)
            slot_fracs[key] = tot_rec.fraction_text
        else:
            slot_avgs[key] = col_avg(key)
            slot_fracs[key] = None

    overall_attendance_avg = None
    for k in ("final_attendance", "month_3", "month_2", "month_1"):
        if slot_avgs.get(k) is not None:
            overall_attendance_avg = slot_avgs[k]
            break

    if overall_attendance_avg is None:
        subject_latest_att = []
        for s in subject_list:
            for k in ("final_attendance", "month_3", "month_2", "month_1"):
                if s[k] is not None:
                    subject_latest_att.append(s[k])
                    break
        if subject_latest_att:
            overall_attendance_avg = round(sum(subject_latest_att) / len(subject_latest_att), 2)

    summary = {
        "subject_count": len(subject_list),
        "month_1_avg": slot_avgs["month_1"],
        "month_1_total_fraction": slot_fracs["month_1"],
        "month_2_avg": slot_avgs["month_2"],
        "month_2_total_fraction": slot_fracs["month_2"],
        "month_3_avg": slot_avgs["month_3"],
        "month_3_total_fraction": slot_fracs["month_3"],
        "final_attendance_avg": slot_avgs["final_attendance"],
        "final_attendance_total_fraction": slot_fracs["final_attendance"],
        "overall_attendance_avg": overall_attendance_avg,
        "class_test_1_total": col_sum("class_test_1"),
        "class_test_1_max_total": col_max_sum("class_test_1"),
        "class_test_2_total": col_sum("class_test_2"),
        "class_test_2_max_total": col_max_sum("class_test_2"),
        "sessional_1_total": col_sum("sessional_1"),
        "sessional_1_max_total": col_max_sum("sessional_1"),
        "sessional_2_total": col_sum("sessional_2"),
        "sessional_2_max_total": col_max_sum("sessional_2"),
    }

    return {
        "success": True,
        "student": {
            "roll_number": clean_roll,
            "student_name": student_name,
            "branch": branch,
            "year": year,
            "section": section,
            "is_cr": is_cr,
        },
        "subjects": subject_list,
        "summary": summary,
    }
