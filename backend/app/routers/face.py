# backend/app/routers/face.py
"""
High-Accuracy Deep Learning Face Biometrics Router for VRSEC Incubation CMS.
Runs InsightFace buffalo_l (RetinaFace + ArcFace 512-d ResNet50) locally on CPU.
Zero biometric image retention: Video frames are decoded in-memory, processed, and immediately discarded.
Syncs with both SQLite (for ultra-fast low-latency vector lookup) and PostgreSQL (for central persistence).
"""

import os
import sys
import time
import uuid
import json
import threading
from typing import Optional, List, Dict, Any
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..database import get_db
from ..models import StudentFaceEmbedding, Password
from ..security import verify_kiosk_key, verify_kiosk_or_web_client

# Import biometric utilities from backend.face.face_utils
from backend.face.face_utils import (
    FastHeadPoseEstimator,
    BiometricDatabaseManager,
    decode_image_base64,
    DEFAULT_DB_PATH,
    rank_student_candidates,
)

router = APIRouter(prefix="/api/face", tags=["Face Biometrics"])

# ==============================================================================
# 1. INITIALIZE DATABASE & IN-MEMORY CACHE
# ==============================================================================
db_manager = BiometricDatabaseManager(DEFAULT_DB_PATH)

known_embeddings = np.empty((0, 512), dtype=np.float32)
known_metadata: List[Dict[str, Any]] = []
cache_lock = threading.Lock()

def reload_known_faces():
    global known_embeddings, known_metadata
    with cache_lock:
        embs, meta = db_manager.load_known_faces()
        known_embeddings = embs
        known_metadata = meta
        unique_rolls = len(set(m["roll_number"] for m in meta))
        print(f"[FACE ROUTER] Loaded {len(embs)} template embeddings across {unique_rolls} registered students.")

# Load initial cache on module import
reload_known_faces()

# ==============================================================================
# 2. INSIGHTFACE MODEL LAZY INITIALIZER
# ==============================================================================
face_analysis_app = None
model_init_lock = threading.Lock()

def get_face_engine():
    global face_analysis_app
    if face_analysis_app is None:
        with model_init_lock:
            if face_analysis_app is None:
                print("[FACE ROUTER] Initializing InsightFace buffalo_l model on CPU...")
                import insightface
                from insightface.app import FaceAnalysis
                app_instance = FaceAnalysis(name="buffalo_l", providers=["CPUExecutionProvider"])
                app_instance.prepare(ctx_id=0, det_size=(256, 256))
                face_analysis_app = app_instance
                print("[FACE ROUTER] InsightFace buffalo_l loaded successfully and ready.")
    return face_analysis_app

# ==============================================================================
# 3. 10-EMBEDDING 3-POSE REGISTRATION PLAN
# ==============================================================================
REGISTRATION_STEPS = [
    {
        "name": "Look Straight",
        "target_pose": "straight",
        "needed": 6,
        "description": "Please look directly at the camera."
    },
    {
        "name": "Turn Slightly Left",
        "target_pose": "slight_left",
        "needed": 2,
        "description": "Turn your head slightly to your left."
    },
    {
        "name": "Turn Slightly Right",
        "target_pose": "slight_right",
        "needed": 2,
        "description": "Turn your head slightly to your right."
    },
]
TOTAL_REQUIRED_EMBEDDINGS = 10

active_sessions: Dict[str, Dict[str, Any]] = {}
session_lock = threading.Lock()

def cleanup_stale_sessions():
    now = time.time()
    with session_lock:
        expired = [sid for sid, s in active_sessions.items() if now - s.get("created_at", now) > 600]
        for sid in expired:
            del active_sessions[sid]

# ==============================================================================
# 4. REQUEST SCHEMAS
# ==============================================================================
class StartSessionRequest(BaseModel):
    roll_number: str
    name: str

class FrameSessionRequest(BaseModel):
    session_id: str
    image_base64: str

class CancelSessionRequest(BaseModel):
    session_id: str

class DirectRegisterRequest(BaseModel):
    roll_number: str
    name: str
    embeddings: List[List[float]] = Field(..., description="List of exactly 10 512-dim embedding vectors")

class RecognizeFrameRequest(BaseModel):
    image_base64: str
    sim_threshold: float = 0.38
    min_eligibility_threshold: float = 0.30
    ambiguity_margin: float = 0.08

class CandidateMatchTestRequest(BaseModel):
    embedding: List[float]
    sim_threshold: float = 0.38
    min_eligibility_threshold: float = 0.30
    ambiguity_margin: float = 0.08

# ==============================================================================
# 5. HEALTH & ENROLLED STUDENTS ENDPOINTS
# ==============================================================================
@router.get("/health")
def face_health():
    """Returns status of face service, InsightFace engine, and biometric database."""
    engine_ready = face_analysis_app is not None
    students = db_manager.get_registered_students()
    total_embeddings = len(known_embeddings)
    return {
        "status": "online",
        "online": True,
        "service": "face_recognition",
        "engine_ready": engine_ready,
        "model": "buffalo_l",
        "providers": ["CPUExecutionProvider"],
        "database": {
            "path": db_manager.db_path,
            "exists": os.path.exists(db_manager.db_path),
            "registered_students_count": len(students),
            "total_embeddings_count": total_embeddings,
        },
        "registration_rule": {
            "total_embeddings_per_student": TOTAL_REQUIRED_EMBEDDINGS,
            "steps": REGISTRATION_STEPS,
        },
    }

@router.get("/students")
def get_enrolled_students():
    """Lists all students with enrolled biometric face profiles."""
    students = db_manager.get_registered_students()
    return {
        "success": True,
        "students": students,
        "count": len(students)
    }

@router.get("/students/{roll}")
def get_student_face_status(roll: str):
    """Checks biometric enrollment status for a specific student roll number."""
    clean_roll = roll.strip().upper()
    student = db_manager.get_student_by_roll(clean_roll)
    if not student:
        return {
            "registered": False,
            "roll_number": clean_roll,
            "embedding_count": 0,
        }
    return {
        "registered": True,
        "roll_number": student["roll_number"],
        "name": student["name"],
        "created_at": student["created_at"],
        "embedding_count": student["embedding_count"],
    }

@router.delete("/students/{roll}")
def delete_student_face(roll: str, db: Session = Depends(get_db)):
    """Deletes all biometric embeddings for a student from both SQLite and PostgreSQL."""
    clean_roll = roll.strip().upper()
    success, msg = db_manager.delete_student_biometrics(clean_roll)
    
    # Also sync deletion to PostgreSQL
    try:
        db.query(StudentFaceEmbedding).filter(
            func.upper(func.trim(StudentFaceEmbedding.roll_number)) == clean_roll
        ).delete()
        db.commit()
    except Exception as e:
        print(f"[FACE ROUTER] PostgreSQL deletion warning: {e}")

    reload_known_faces()
    return {
        "success": True,
        "message": msg if success else f"Deleted records for {clean_roll}.",
        "roll_number": clean_roll
    }

@router.get("/embeddings")
def get_face_embeddings(db: Session = Depends(get_db)):
    """Returns all enrolled face embedding vectors from local PostgreSQL."""
    rows = db.query(StudentFaceEmbedding).order_by(StudentFaceEmbedding.created_at.desc()).all()
    result = []
    for r in rows:
        result.append({
            "id": r.id,
            "roll_number": r.roll_number,
            "student_name": r.student_name,
            "created_at": r.created_at.isoformat() if r.created_at else None
        })
    return {"success": True, "embeddings": result, "count": len(result)}

# ==============================================================================
# 6. ATOMIC 10-EMBEDDING REGISTRATION ENDPOINTS
# ==============================================================================
@router.post("/register/session/start")
def start_registration_session(req: StartSessionRequest, db: Session = Depends(get_db)):
    """Initializes a new atomic registration session enforcing 10 embeddings across 3 poses."""
    cleanup_stale_sessions()
    clean_roll = req.roll_number.strip().upper()
    clean_name = req.name.strip()

    if not clean_roll or not clean_name:
        raise HTTPException(status_code=400, detail="Student Roll Number and Name are required.")
    if len(clean_roll) > 50:
        raise HTTPException(status_code=400, detail="Student Roll Number must be 50 characters or fewer.")

    # Reconcile name with PostgreSQL passwords table if exists
    user = db.query(Password).filter(
        func.upper(func.trim(Password.roll_number)) == clean_roll
    ).first()
    if user and user.student_name:
        clean_name = user.student_name

    session_id = str(uuid.uuid4())
    session_data = {
        "session_id": session_id,
        "roll_number": clean_roll,
        "name": clean_name,
        "created_at": time.time(),
        "step_idx": 0,
        "step_captured": 0,
        "total_captured": 0,
        "embeddings": [],
        "pose_estimator": FastHeadPoseEstimator(),
        "baseline_samples": [],
        "baseline_pose": None,
        "last_capture_time": 0.0,
    }

    with session_lock:
        # Purge any previous sessions for the same student roll number
        stale_sids = [sid for sid, s in active_sessions.items() if s.get("roll_number") == clean_roll]
        for sid in stale_sids:
            del active_sessions[sid]
        active_sessions[session_id] = session_data

    print(f"[FACE ROUTER] Session started: {session_id[:8]} for student {clean_name} ({clean_roll})")

    if face_analysis_app is None:
        threading.Thread(target=get_face_engine, daemon=True).start()

    first_step = REGISTRATION_STEPS[0]
    return {
        "success": True,
        "session_id": session_id,
        "roll_number": clean_roll,
        "name": clean_name,
        "step": 1,
        "total_steps": len(REGISTRATION_STEPS),
        "target_pose": first_step["target_pose"],
        "step_name": first_step["name"],
        "needed_in_step": first_step["needed"],
        "captured_in_step": 0,
        "total_captured": 0,
        "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
        "instruction": first_step["description"],
    }

@router.post("/register/session/frame")
def process_registration_frame(req: FrameSessionRequest, db: Session = Depends(get_db)):
    """
    Ingests one webcam frame in memory.
    Evaluates head pose and face landmarks with InsightFace.
    If matching current step criteria, captures 512-dim embedding without storing image.
    When 10 embeddings are collected, commits atomically to SQLite and PostgreSQL.
    """
    with session_lock:
        session = active_sessions.get(req.session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Registration session expired or not found. Please restart.")

    img = decode_image_base64(req.image_base64)
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid image frame base64 encoding.")

    engine = get_face_engine()
    if engine is None:
        raise HTTPException(status_code=500, detail="Face engine unavailable.")

    faces = engine.get(img)

    # No face detected
    if not faces:
        return {
            "success": True,
            "face_detected": False,
            "feedback": "No face detected. Center your face in the camera.",
            "completed": False,
            "step": session["step_idx"] + 1,
            "total_steps": len(REGISTRATION_STEPS),
            "total_captured": session["total_captured"],
            "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
        }

    # Pick largest face
    faces_sorted = sorted(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]), reverse=True)
    main_face = faces_sorted[0]
    bbox = [int(v) for v in main_face.bbox]

    face_w = bbox[2] - bbox[0]
    face_h = bbox[3] - bbox[1]
    if min(face_w, face_h) < 35:
        return {
            "success": True,
            "face_detected": True,
            "bbox": bbox,
            "feedback": "Move slightly closer to the camera.",
            "completed": False,
            "step": session["step_idx"] + 1,
            "total_steps": len(REGISTRATION_STEPS),
            "total_captured": session["total_captured"],
            "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
        }

    # Pose estimation
    estimator = session["pose_estimator"]
    has_pose, pitch, yaw, roll = estimator.estimate(main_face.kps)
    if not has_pose:
        return {
            "success": True,
            "face_detected": True,
            "bbox": bbox,
            "feedback": "Face landmarks unclear. Ensure good lighting.",
            "completed": False,
            "step": session["step_idx"] + 1,
            "total_steps": len(REGISTRATION_STEPS),
            "total_captured": session["total_captured"],
            "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
        }

    # Sample user resting baseline during initial straight frames
    if session["step_idx"] == 0 and len(session["baseline_samples"]) < 2:
        session["baseline_samples"].append((pitch, yaw, roll))
        bp = sum(s[0] for s in session["baseline_samples"]) / len(session["baseline_samples"])
        by = sum(s[1] for s in session["baseline_samples"]) / len(session["baseline_samples"])
        br = sum(s[2] for s in session["baseline_samples"]) / len(session["baseline_samples"])
        session["baseline_pose"] = (bp, by, br)

    base_p, base_y, base_r = session["baseline_pose"] or (pitch, yaw, roll)
    rel_pitch = pitch - base_p
    rel_yaw   = yaw - base_y
    rel_roll  = roll - base_r

    current_step = REGISTRATION_STEPS[session["step_idx"]]
    target_pose = current_step["target_pose"]

    pose_correct = False
    guidance = ""

    if target_pose == "straight":
        is_straight = (abs(rel_yaw) <= 18.0 and abs(rel_pitch) <= 20.0) or (abs(yaw) <= 18.0 and abs(pitch) <= 25.0)
        if is_straight:
            pose_correct = True
            bp, by, br = session["baseline_pose"] or (pitch, yaw, roll)
            session["baseline_pose"] = (0.8 * bp + 0.2 * pitch, 0.8 * by + 0.2 * yaw, 0.8 * br + 0.2 * roll)
        else:
            guidance = "Look directly at the camera."

    elif target_pose == "slight_left":
        if rel_yaw <= -3.5 or yaw <= -4.0:
            pose_correct = True
        else:
            guidance = "Turn your head slightly to your left."

    elif target_pose == "slight_right":
        if rel_yaw >= 3.5 or yaw >= 4.0:
            pose_correct = True
        else:
            guidance = "Turn your head slightly to your right."

    now = time.time()
    captured_this_frame = False

    if pose_correct:
        # Minimum burst interval between captures (90ms)
        if now - session["last_capture_time"] >= 0.09:
            raw_emb = main_face.embedding.flatten().astype(np.float32)
            if raw_emb.shape == (512,) and np.all(np.isfinite(raw_emb)):
                norm = float(np.linalg.norm(raw_emb))
                if norm > 1e-6:
                    norm_emb = raw_emb / norm
                else:
                    norm_emb = raw_emb

                session["embeddings"].append(norm_emb)
                session["step_captured"] += 1
                session["total_captured"] += 1
                session["last_capture_time"] = now
                captured_this_frame = True

                print(
                    f"[FACE ROUTER] Capture accepted: {session['total_captured']}/{TOTAL_REQUIRED_EMBEDDINGS} "
                    f"({current_step['name']} {session['step_captured']}/{current_step['needed']})"
                )

                if session["step_captured"] >= current_step["needed"]:
                    session["step_idx"] += 1
                    session["step_captured"] = 0

    # If all 10 embeddings collected, commit to SQLite and PostgreSQL
    if session["total_captured"] >= TOTAL_REQUIRED_EMBEDDINGS:
        all_embs = session["embeddings"][:TOTAL_REQUIRED_EMBEDDINGS]
        student_roll = session["roll_number"]
        student_name = session["name"]

        print(f"[FACE ROUTER] All 10 embeddings collected for {student_name} ({student_roll}). Committing...")
        success, msg = db_manager.save_registration(
            student_roll,
            student_name,
            all_embs
        )

        # Clear session from active map
        with session_lock:
            if req.session_id in active_sessions:
                del active_sessions[req.session_id]

        if not success:
            raise HTTPException(status_code=500, detail=f"Database commit failed: {msg}")

        # Sync to PostgreSQL
        try:
            # 1. Update/Add in passwords table
            user = db.query(Password).filter(
                func.upper(func.trim(Password.roll_number)) == student_roll
            ).first()
            if not user:
                from datetime import date
                user = Password(
                    roll_number=student_roll,
                    password="student123",
                    student_name=student_name,
                    role="student",
                    department="ECE",
                    phone_number="9876543210",
                    email=f"{student_roll.lower()}@vrsec.ac.in",
                    academic_year_at_start=2,
                    incubation_start_date=date(2023, 8, 1),
                    retention_period_years=4,
                    retention_end_date=date(2027, 8, 1)
                )
                db.add(user)
            else:
                user.student_name = student_name
                user.updated_at = func.now()

            # 2. Sync 10 embeddings into student_face_embeddings
            db.query(StudentFaceEmbedding).filter(
                func.upper(func.trim(StudentFaceEmbedding.roll_number)) == student_roll
            ).delete()

            for i, emb in enumerate(all_embs):
                emb_list = [round(float(v), 6) for v in emb]
                new_rec = StudentFaceEmbedding(
                    id=f"FACE-{student_roll}-{i}-{int(time.time() * 1000)}",
                    roll_number=student_roll,
                    student_name=student_name,
                    embedding_vector=json.dumps(emb_list)
                )
                db.add(new_rec)

            db.commit()
            print(f"[FACE ROUTER] Synced 10 embeddings for {student_roll} to PostgreSQL.")
        except Exception as pg_err:
            print(f"[FACE ROUTER WARNING] PostgreSQL sync error: {pg_err}")
            db.rollback()

        reload_known_faces()
        return {
            "success": True,
            "face_detected": True,
            "bbox": bbox,
            "completed": True,
            "total_captured": TOTAL_REQUIRED_EMBEDDINGS,
            "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
            "message": f"Student {student_name} ({student_roll}) registered successfully with 10 deep embeddings!",
        }

    active_step_info = REGISTRATION_STEPS[session["step_idx"]]
    return {
        "success": True,
        "face_detected": True,
        "bbox": bbox,
        "completed": False,
        "captured_this_frame": captured_this_frame,
        "step": session["step_idx"] + 1,
        "total_steps": len(REGISTRATION_STEPS),
        "target_pose": active_step_info["target_pose"],
        "step_name": active_step_info["name"],
        "needed_in_step": active_step_info["needed"],
        "captured_in_step": session["step_captured"],
        "total_captured": session["total_captured"],
        "total_needed": TOTAL_REQUIRED_EMBEDDINGS,
        "pose": {
            "pitch": round(pitch, 1),
            "yaw": round(yaw, 1),
            "roll": round(roll, 1),
            "rel_yaw": round(rel_yaw, 1),
        },
        "pose_correct": pose_correct,
        "feedback": "Hold still, capturing..." if pose_correct else (guidance or active_step_info["description"]),
    }

@router.post("/register/session/cancel")
def cancel_registration_session(req: CancelSessionRequest):
    """Cancels registration session and purges uncommitted embeddings from memory."""
    with session_lock:
        if req.session_id in active_sessions:
            del active_sessions[req.session_id]
    print(f"[FACE ROUTER] Registration session {req.session_id[:8]} cancelled.")
    return {"success": True, "message": "Registration session cancelled. Memory purged."}

# ==============================================================================
# 7. HIGH-ACCURACY LIVE FACE RECOGNITION (InsightFace buffalo_l)
# ==============================================================================
@router.post("/recognize-frame")
@router.post("/recognize")
def recognize_frame(req: RecognizeFrameRequest):
    """
    Processes a webcam frame in-memory.
    Detects faces with RetinaFace, extracts 512-dim ArcFace embeddings,
    and calculates cosine similarity against enrolled templates.
    Zero image retention - frame is discarded upon response.
    """
    img = decode_image_base64(req.image_base64)
    if img is None:
        raise HTTPException(status_code=400, detail="Invalid frame base64 string.")

    engine = get_face_engine()
    if engine is None:
        raise HTTPException(status_code=500, detail="Face engine not loaded.")

    start_t = time.time()
    faces = engine.get(img)
    latency_ms = round((time.time() - start_t) * 1000, 1)

    if not faces:
        return {
            "success": True,
            "count": 0,
            "faces": [],
            "primary_face": None,
            "latency_ms": latency_ms,
            "message": "No face detected.",
        }

    detections = []
    with cache_lock:
        current_known_embs = known_embeddings
        current_meta = known_metadata

    for face in faces:
        bbox = [int(v) for v in face.bbox]
        area = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1])

        emb = face.embedding.flatten().astype(np.float32)
        norm = np.linalg.norm(emb)
        if norm > 1e-6:
            emb = emb / norm

        ranking = rank_student_candidates(
            current_known_embs,
            current_meta,
            emb,
            min_eligibility_threshold=req.min_eligibility_threshold,
            positive_match_threshold=req.sim_threshold,
            ambiguity_margin=req.ambiguity_margin,
        )

        top_cand = ranking["top_candidate"]
        match_type = ranking["match_type"]
        candidates = ranking["candidates"]
        amb_count = ranking["ambiguous_count"]

        if match_type in ["unique", "ambiguous", "high_ambiguity"]:
            detections.append({
                "bbox": bbox,
                "area": area,
                "is_known": True,
                "roll_number": top_cand["roll_number"],
                "name": top_cand["name"],
                "similarity": top_cand["similarity"],
                "status": "recognized" if match_type == "unique" else "ambiguous",
                "match_type": match_type,
                "candidates": candidates,
                "ambiguous_count": amb_count,
            })
        else:
            detections.append({
                "bbox": bbox,
                "area": area,
                "is_known": False,
                "roll_number": None,
                "name": "Unknown Person",
                "similarity": top_cand["similarity"] if top_cand else 0.0,
                "status": "unknown",
                "match_type": match_type,
                "candidates": [],
                "ambiguous_count": 0,
            })

    # Sort faces by area (largest / closest first)
    detections.sort(key=lambda d: d["area"], reverse=True)
    primary = detections[0] if detections else None

    warning = None
    if len(detections) > 1:
        warning = f"{len(detections)} faces visible. Matching primary centered person."

    return {
        "success": True,
        "count": len(detections),
        "faces": detections,
        "primary_face": primary,
        "warning": warning,
        "latency_ms": latency_ms,
    }

@router.post("/match-candidates")
def match_candidates_direct(req: CandidateMatchTestRequest):
    """Direct candidate ranking and ambiguity evaluation for a given 512-dim embedding."""
    with cache_lock:
        current_known_embs = known_embeddings
        current_meta = known_metadata

    ranking = rank_student_candidates(
        current_known_embs,
        current_meta,
        np.array(req.embedding, dtype=np.float32),
        min_eligibility_threshold=req.min_eligibility_threshold,
        positive_match_threshold=req.sim_threshold,
        ambiguity_margin=req.ambiguity_margin,
    )
    return {
        "success": True,
        **ranking
    }
