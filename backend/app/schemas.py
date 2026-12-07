# backend/app/schemas.py
from datetime import datetime, date
from typing import Optional, List, Dict, Any, Union
from pydantic import BaseModel, Field

# ----------------- AUTH SCHEMAS -----------------
class LoginRequest(BaseModel):
    identifier: Optional[str] = None
    username: Optional[str] = None
    password: str

class UserProfile(BaseModel):
    id: Union[int, str]
    username: str
    rollNumber: Optional[str] = ""
    name: str
    role: str = "student"
    department: Optional[str] = "ECE"
    branch: Optional[str] = "ECE"
    year: Optional[int] = None
    section: Optional[str] = None
    mobileNumber: Optional[str] = ""
    email: Optional[str] = ""
    faceRegistered: Optional[bool] = False
    hasRecoveryRelativePhone: Optional[bool] = False
    isCr: Optional[bool] = False

class LoginResponse(BaseModel):
    success: bool
    user: Optional[UserProfile] = None
    token: Optional[str] = None
    message: Optional[str] = None
    error: Optional[str] = None

class SignupRequest(BaseModel):
    roll_number: str
    password: str
    student_name: str
    email: Optional[str] = None
    department: Optional[str] = "ECE"
    branch: Optional[str] = "ECE"
    year: Optional[int] = None
    section: Optional[str] = None
    phone_number: Optional[str] = ""
    role: Optional[str] = "student"
    academic_year_at_start: Optional[int] = None
    relative_phone: Optional[str] = None

class UpdateAccountRequest(BaseModel):
    roll_number: str
    new_roll_number: Optional[str] = None
    student_name: Optional[str] = None
    email: Optional[str] = None
    department: Optional[str] = None
    branch: Optional[str] = None
    year: Optional[int] = None
    section: Optional[str] = None
    phone_number: Optional[str] = None
    password: Optional[str] = None
    role: Optional[str] = None
    academic_year_at_start: Optional[int] = None
    incubation_start_date: Optional[str] = None
    relative_phone: Optional[str] = None
    is_cr: Optional[bool] = None

# ----------------- BIOMETRIC FACE SCHEMAS -----------------
class FaceEnrollRequest(BaseModel):
    roll_number: str
    student_name: Optional[str] = None
    embedding_vector: List[float]

# ----------------- INVENTORY SCHEMAS -----------------
class IssueComponentRequest(BaseModel):
    id: Optional[str] = None
    component_id: Optional[str] = None
    component_name: str
    registration_number: str
    student_name: str
    phone_number: Optional[str] = ""
    expected_return_date: Optional[str] = None
    condition_at_issue: Optional[str] = "good"
    issue_photo_url: Optional[str] = None
    remarks: Optional[str] = None

class ReturnComponentRequest(BaseModel):
    id: str  # Transaction ID
    condition_at_return: Optional[str] = "good"
    return_photo_url: Optional[str] = None
    remarks: Optional[str] = None

# ----------------- VISITS & ATTENDANCE -----------------
class VisitorEntryRequest(BaseModel):
    full_name: str
    visitor_type: Optional[str] = "Visiting Faculty"
    organization_or_dept: Optional[str] = ""
    phone_number: Optional[str] = ""
    email: Optional[str] = ""
    purpose_of_visit: Optional[str] = ""
    host_or_accompanied_by: Optional[str] = ""

class VisitorExitRequest(BaseModel):
    visitor_id: str
    remarks: Optional[str] = None

class VisitRecordRequest(BaseModel):
    id: Optional[str] = None
    student_roll: str
    student_name: Optional[str] = None
    entry_time: Optional[str] = None
    exit_time: Optional[str] = None
    duration_minutes: Optional[int] = None
    status: Optional[str] = "inside"
    entry_method: Optional[str] = "face"
    exit_method: Optional[str] = None
