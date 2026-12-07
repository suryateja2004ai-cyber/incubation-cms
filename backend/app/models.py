# backend/app/models.py
from datetime import datetime, date
from typing import Optional, List, Any
from sqlalchemy import (
    Column, Integer, String, Text, Float, Numeric, Boolean, Date, DateTime, JSON, ForeignKey, func, UniqueConstraint
)
from sqlalchemy.orm import declarative_base, relationship

Base = declarative_base()

class Password(Base):
    __tablename__ = "passwords"

    id = Column(Integer, primary_key=True, autoincrement=True)
    roll_number = Column(String(50), unique=True, index=True, nullable=False)
    password = Column(String(255), nullable=False)
    student_name = Column(String(150), nullable=False)
    email = Column(String(150), nullable=True)
    role = Column(String(50), default="student")  # 'student', 'faculty', 'substitute_admin', 'admin', 'staff'
    department = Column(String(100), default="ECE")
    branch = Column(String(50), nullable=True, default="ECE")
    year = Column(Integer, nullable=True)
    section = Column(String(10), nullable=True)
    phone_number = Column(String(50), nullable=True)
    academic_year_at_start = Column(Integer, nullable=True)
    incubation_start_date = Column(Date, nullable=True)
    retention_period_years = Column(Integer, nullable=True)
    retention_end_date = Column(Date, nullable=True)
    recovery_relative_phone_hash = Column(String(255), nullable=True)  # Bcrypt hash of closest relative 10-digit phone (unretrievable)
    is_cr = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class Component(Base):
    __tablename__ = "components"

    id = Column(String(100), primary_key=True)
    name = Column(String(150), nullable=False)
    category = Column(String(100), nullable=False)
    parent_category = Column(String(100), nullable=True)
    category_id = Column(String(100), nullable=True)
    component_number = Column(String(100), nullable=True)
    total_quantity = Column(Integer, default=1)
    available_quantity = Column(Integer, default=1)
    issued_quantity = Column(Integer, default=0)
    damaged_quantity = Column(Integer, default=0)
    lost_quantity = Column(Integer, default=0)
    low_stock_threshold = Column(Integer, default=3)
    default_overdue_days = Column(Integer, default=7)
    tracking_mode = Column(String(50), default="bulk")
    location = Column(String(200), nullable=True)
    location_details = Column(String(200), nullable=True)
    location_photo_url = Column(String(500), nullable=True)
    location_photo_ref = Column(String(500), nullable=True)
    individual_ids = Column(JSON, nullable=True)
    description = Column(Text, nullable=True)
    specifications = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class IssuedComponent(Base):
    __tablename__ = "issued_components"

    id = Column(String(100), primary_key=True)
    component_id = Column(String(100), nullable=True)
    component_name = Column(String(150), nullable=False)
    registration_number = Column(String(50), nullable=False, index=True)
    student_name = Column(String(150), nullable=False)
    phone_number = Column(String(50), nullable=True)
    issue_date = Column(DateTime(timezone=True), server_default=func.now())
    expected_return_date = Column(DateTime(timezone=True), nullable=True)
    actual_return_date = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(50), default="issued")  # 'issued', 'returned', 'partially_returned', 'overdue'
    condition_at_issue = Column(String(100), default="good")
    condition_at_return = Column(String(100), nullable=True)
    issue_photo_url = Column(String(500), nullable=True)  # Relative local storage path
    return_photo_url = Column(String(500), nullable=True)  # Relative local storage path
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class OverdueComponent(Base):
    __tablename__ = "overdue_components"

    id = Column(String(100), primary_key=True)
    transaction_id = Column(String(100), nullable=True)
    registration_number = Column(String(50), nullable=False, index=True)
    student_name = Column(String(150), nullable=False)
    component_name = Column(String(150), nullable=False)
    days_overdue = Column(Integer, default=1)
    penalty_amount = Column(Float, default=0.0)
    status = Column(String(50), default="pending")  # 'pending', 'waived', 'settled'
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class Visit(Base):
    __tablename__ = "visits"

    id = Column(String(100), primary_key=True)
    student_roll = Column(String(50), nullable=False, index=True)
    student_name = Column(String(150), nullable=True)
    entry_time = Column(DateTime(timezone=True), server_default=func.now())
    exit_time = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    status = Column(String(50), default="inside")  # 'inside', 'completed'
    entry_method = Column(String(50), default="face")  # 'face', 'barcode', 'manual'
    exit_method = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class VisitorAttendance(Base):
    __tablename__ = "visitor_attendance"

    id = Column(Integer, primary_key=True, autoincrement=True)
    visitor_id = Column(String(100), unique=True, index=True, nullable=False)
    full_name = Column(String(150), nullable=False)
    visitor_type = Column(String(100), default="Visiting Faculty")
    organization_or_dept = Column(String(200), nullable=True)
    phone_number = Column(String(50), nullable=True)
    email = Column(String(150), nullable=True)
    purpose_of_visit = Column(Text, nullable=True)
    host_or_accompanied_by = Column(String(150), nullable=True)
    entry_time = Column(DateTime(timezone=True), server_default=func.now())
    exit_time = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, nullable=True)
    status = Column(String(50), default="inside")  # 'inside', 'completed'
    remarks = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class StudentFaceEmbedding(Base):
    __tablename__ = "student_face_embeddings"

    id = Column(String(100), primary_key=True)
    roll_number = Column(String(50), nullable=False, index=True)
    student_name = Column(String(150), nullable=True)
    embedding_vector = Column(JSON, nullable=False)  # List[float] length 128
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class Project(Base):
    __tablename__ = "projects"

    id = Column(String(100), primary_key=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    domain = Column(String(100), nullable=True)
    leader_roll = Column(String(50), nullable=True)
    student_roll = Column(String(50), nullable=True)
    student_name = Column(String(150), nullable=True)
    team_members = Column(JSON, nullable=True)  # List of member dicts
    status = Column(String(50), default="active")  # 'active', 'completed', 'archived'
    github_link = Column(String(300), nullable=True)
    linkedin_link = Column(String(300), nullable=True)
    schematic_file_url = Column(String(500), nullable=True)  # Relative local storage path
    budget = Column(Integer, nullable=True, default=0)
    prototype_available = Column(Boolean, nullable=True, default=False)
    project_date = Column(Date, nullable=True)
    project_year = Column(Integer, nullable=True)
    visibility = Column(String(50), nullable=False, default="all")  # 'all' | 'faculty_admin'
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class ResearchPublication(Base):
    __tablename__ = "research_publications"

    id = Column(String(100), primary_key=True)
    title = Column(String(300), nullable=False)
    authors = Column(Text, nullable=True)
    student_roll = Column(String(50), nullable=True)
    student_name = Column(String(150), nullable=True)
    domain = Column(String(120), nullable=True, default="IoT & Embedded Systems")
    paper_type = Column(String(60), nullable=True, default="conference")
    journal_or_conference = Column(String(200), nullable=True)
    publication_date = Column(Date, nullable=True)
    doi_or_url = Column(String(300), nullable=True)
    pdf_file_url = Column(String(500), nullable=True)  # Relative local storage path
    visibility = Column(String(50), nullable=False, default="all")  # 'all' | 'faculty_admin'
    status = Column(String(50), default="published")
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class PowerConsumption(Base):
    __tablename__ = "power_consumption"

    id = Column(Integer, primary_key=True, autoincrement=True)
    device_name = Column(String(100), nullable=False)
    location_or_zone = Column(String(100), nullable=False)
    power_watts = Column(Float, default=0.0)
    voltage_volts = Column(Float, default=230.0)
    current_amps = Column(Float, default=0.0)
    energy_kwh = Column(Float, default=0.0)
    status = Column(String(50), default="active")
    recorded_at = Column(DateTime(timezone=True), server_default=func.now())

class Event(Base):
    __tablename__ = "events"

    id = Column(String(100), primary_key=True)
    title = Column(String(200), nullable=False)
    event_type = Column(String(100), nullable=True)
    date = Column(String(100), nullable=True)
    location = Column(String(150), nullable=True)
    description = Column(Text, nullable=True)
    registration_link = Column(String(300), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class Achievement(Base):
    __tablename__ = "achievements"

    id = Column(String(100), primary_key=True)
    title = Column(String(200), nullable=False)
    student_name = Column(String(150), nullable=True)
    student_roll = Column(String(50), nullable=True)
    award = Column(String(150), nullable=True)
    year = Column(String(50), nullable=True)
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class Announcement(Base):
    __tablename__ = "announcements"

    id = Column(String(100), primary_key=True)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=True)
    priority = Column(String(50), default="normal")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class Complaint(Base):
    __tablename__ = "complaints"

    id = Column(String(100), primary_key=True)
    student_roll = Column(String(50), nullable=True)
    student_name = Column(String(150), nullable=True)
    subject = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(String(50), default="open")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class StaffPresence(Base):
    __tablename__ = "staff_presence"

    id = Column(String(100), primary_key=True)
    staff_email = Column(String(150), nullable=True)
    staff_name = Column(String(150), nullable=False)
    role = Column(String(50), default="staff")
    status = Column(String(50), default="inside")  # 'inside', 'exited'
    entry_time = Column(DateTime(timezone=True), server_default=func.now())
    exit_time = Column(DateTime(timezone=True), nullable=True)
    duration_minutes = Column(Integer, default=0)
    date = Column(Date, default=date.today)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class ComponentCategory(Base):
    __tablename__ = "component_categories"

    id = Column(String(100), primary_key=True)
    name = Column(String(150), nullable=False)
    parent_id = Column(String(100), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(String(100), primary_key=True)
    user_roll = Column(String(50), nullable=True)
    user_name = Column(String(150), nullable=True)
    role = Column(String(50), nullable=True)
    action = Column(String(100), nullable=False)
    details = Column(Text, nullable=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now())
    created_at = Column(DateTime(timezone=True), server_default=func.now())

class SettingRecord(Base):
    __tablename__ = "settings"

    id = Column(String(100), primary_key=True)
    key = Column(String(100), unique=True, nullable=True)
    value = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

# ==============================================================================
# Exam Marks Portal Models
# ==============================================================================

class ExamSession(Base):
    __tablename__ = "exam_sessions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    employee_id = Column(String(50), nullable=False, index=True)
    subject_code = Column(String(50), nullable=False, index=True)
    branch = Column(String(50), nullable=False)
    year = Column(Integer, nullable=False)
    section = Column(String(10), nullable=False)
    exam_name = Column(String(100), nullable=False)
    questions_schema = Column(JSON, nullable=False, default=list)  # [{"id": "q1a", "label": "Q1A", "max_marks": 5}, ...]
    classroom_pin = Column(String(4), nullable=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    marks_entries = relationship(
        "ExamMarksEntry",
        back_populates="exam_session",
        cascade="all, delete-orphan",
        order_by="ExamMarksEntry.roll_number"
    )

class ExamMarksEntry(Base):
    __tablename__ = "exam_marks_entries"

    id = Column(Integer, primary_key=True, autoincrement=True)
    exam_session_id = Column(Integer, ForeignKey("exam_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    roll_number = Column(String(50), nullable=False, index=True)
    student_name = Column(String(255), nullable=False)
    question_marks = Column(JSON, nullable=False, default=dict)  # {"q1a": 4, "q1b": 5}
    total_marks = Column(Float, default=0.0)
    is_locked = Column(Boolean, default=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("exam_session_id", "roll_number", name="uq_session_student"),
    )

    exam_session = relationship("ExamSession", back_populates="marks_entries")


class StudentAttendance(Base):
    __tablename__ = "student_attendance"

    id = Column(Integer, primary_key=True, autoincrement=True)
    branch = Column(String(50), nullable=False)
    year = Column(Integer, nullable=False)
    section = Column(String(10), nullable=False)
    subject_code = Column(String(50), nullable=False, index=True)
    subject_name = Column(String(150), nullable=False)
    month_slot = Column(String(30), nullable=False)  # 'Month 1', 'Month 2', 'Month 3', 'Final'
    roll_number = Column(String(50), nullable=False, index=True)
    student_name = Column(String(150), nullable=True)
    attendance_percentage = Column(Numeric(5, 2), nullable=False)
    attended_classes = Column(Integer, nullable=True)
    total_classes = Column(Integer, nullable=True)
    fraction_text = Column(String(30), nullable=True)
    uploaded_by = Column(String(100), nullable=False)
    uploaded_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("subject_code", "month_slot", "roll_number", name="uq_subject_month_roll"),
    )

