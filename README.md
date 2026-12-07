# VRSEC Incubation Centre CMS, Smart-Lab & Exam/Proctor Portal

A **100% self-hosted, air-gapped, on-premises college intranet web application** for the **VRSEC Innovation & Incubation Centre** (Velagapudi Ramakrishna Siddhartha Engineering College).

> **Note for Future AI Models & Maintainers:**  
> This `README.md` documents **everything implemented up to now** (`2026-12-07`), the exact architecture, database schema, API routes, frontend workflows, and build/deployment rules. Whenever new features or modifications are completed in future turns, **append an entry to the [Changelog / Future Updates Log](#changelog--future-updates-log)** at the bottom of this file so project state stays synchronized.

---

## Core Architecture & Design Principles

- **Zero Cloud / Zero Internet Requirement:** Runs completely offline on the campus LAN (`http://0.0.0.0:8000` or `http://localhost:8000`). Never introduce external CDNs, cloud databases, or email/SMS OTP dependencies.
- **Unified Single Server:** FastAPI + Uvicorn ([backend/app/main.py](backend/app/main.py)) serves both `/api/*` REST endpoints and the compiled React 19 Single Page Application (SPA) from `backend/static/` (falling back to `frontend/dist/`).
- **Local PostgreSQL Database:** SQLAlchemy 2.0 + Psycopg3 (`postgresql+psycopg://postgres:postgres@localhost:5432/vrsec_incubation`) with idempotent schema creation and column migrations inside `init_db()` ([backend/app/database.py](backend/app/database.py)).
- **Local Biometric Vector Database & AI Engine:** CPU-based InsightFace `buffalo_l` (RetinaFace + 512-d ArcFace embeddings) in [backend/app/routers/face.py](backend/app/routers/face.py) and [backend/face/face_utils.py](backend/face/face_utils.py), storing templates in SQLite (`backend/data/attendance.db`) and syncing to PostgreSQL (`student_face_embeddings`) with **zero image retention**.
- **Local File Storage:** Uploaded images and files save directly to `STORAGE_ROOT` (default `./storage_data`) via [backend/app/storage.py](backend/app/storage.py) with automatic Pillow JPEG resizing/compression.

```
                      COLLEGE INTRANET / WI-FI (LAN)
                                     │
         ┌───────────────────────────┴───────────────────────────┐
         ▼                                                       ▼
  [Web Clients]                                          [Lab Kiosk Terminal]
  (Student / Faculty / Admin / Proctor Diary)             (Face Attendance Station)
         │                                                       │
         └───────────────────────────┬───────────────────────────┘
                                     │ HTTP :8000
                                     ▼
  ┌──────────────────────────────────────────────────────────────────────────┐
  │            UNIFIED INTRANET SERVER (FastAPI + Uvicorn)                   │
  │  • Serves React SPA from backend/static/                                 │
  │  • /api/auth, /api/face, /api/exams, /api/proctor, /api/inventory, ...   │
  │  • In-memory InsightFace buffalo_l (pre-warmed on server startup)        │
  │  • pdfplumber cumulative attendance matrix parser                        │
  │  • openpyxl Exam Excel (.xlsx) generator & multi-exam appender           │
  └──────────────────────┬─────────────────────────────┬─────────────────────┘
                         ▼                             ▼
  ┌────────────────────────────────────┐  ┌──────────────────────────────────┐
  │      POSTGRESQL (vrsec_incubation) │  │  LOCAL DISK & BIOMETRIC SQLITE   │
  │  • 21 tables (models.py)           │  │  • storage_data/ (files/images)  │
  │  • Accounts, exams, proctor diary, │  │  • backend/data/attendance.db    │
  │    inventory, visits, telemetry    │  │    (persons + 512-d vectors)     │
  └────────────────────────────────────┘  └──────────────────────────────────┘
```

---

## Implemented Features (Up to Now)

### 1. Landing Portal, Authentication & Self-Registration
Files: [frontend/src/pages/auth/Login.jsx](frontend/src/pages/auth/Login.jsx), [backend/app/routers/auth.py](backend/app/routers/auth.py), [frontend/src/db/database.js](frontend/src/db/database.js)
- **Dual Landing Switcher:** Switches cleanly between **Incubation-CMS** and **Exam Marks Portal**.
- **Role-Based Portals:** Dedicated Student, Faculty, and Admin login tabs backed by `passwords` table + bcrypt (`passlib`) + local HS256 JWT (`vrsec_auth_token`).
- **Student Direct Self-Registration + Face Enrollment (Login Page):**
  - Validates 10-character Roll Number and official VRSEC domain email matching roll number prefix (`<roll>@vrsiddhartha.ac.in`, `@siddhartha.edu.in`, or `@vrsec.ac.in`).
  - Creates student account in PostgreSQL (`POST /api/auth/signup`) and immediately opens `FaceRegistrationModal` (`autoStart={true}`).
  - **Retry / Resume Support:** If an account already exists (`409 Conflict`) or a student already has an account without face biometrics (or wants to update face scan), entering matching Roll Number + Password via either **"Register & Capture Face"** or **`Already have an account? Enroll / Update Face Scan`** verifies credentials via `/api/auth/login` and launches `FaceRegistrationModal`.
- **Completely Offline Password Recovery (No Email / No Internet OTP):**
  - **Faculty Recovery ([FacultyOfflineRecoveryForm.jsx](frontend/src/components/common/FacultyOfflineRecoveryForm.jsx), [ClosestRelativePhoneField.jsx](frontend/src/components/common/ClosestRelativePhoneField.jsx)):** Uses an immutable, one-way hashed 10-digit Closest Relative Phone Number captured at registration (never readable by Admin, Sub-Admin, or the faculty member).
  - **Admin Recovery ([AdminOfflineRecoveryForm.jsx](frontend/src/components/common/AdminOfflineRecoveryForm.jsx)):** Prompts whether the site is deployed/uploaded (`Uploaded` -> requires/verifies closest relative phone number; `Not Uploaded` -> allows offline local testing reset).

### 2. Face Biometrics & Lab Entrance Kiosk
Files: [backend/app/routers/face.py](backend/app/routers/face.py), [backend/face/face_utils.py](backend/face/face_utils.py), [FaceRegistrationModal.jsx](frontend/src/components/biometrics/FaceRegistrationModal.jsx), [HeadPoseGuide.jsx](frontend/src/components/biometrics/HeadPoseGuide.jsx), [FaceAttendance.jsx](frontend/src/pages/lab/FaceAttendance.jsx), [faceApiService.js](frontend/src/services/biometric/faceApiService.js)
- **In-Memory Processing:** Webcam frames are decoded in RAM via OpenCV and discarded immediately after embedding extraction.
- **Engine Pre-Warming:** `get_face_engine()` (`InsightFace buffalo_l`, CPUExecutionProvider, `det_size=(256, 256)`) pre-warms in a background daemon thread at FastAPI startup and on registration session start so the first webcam frame does not time out (30s frame request timeout in `faceApiService.js`).
- **3-Pose Atomic 10-Embedding Enrollment:** Captures **6 Straight + 2 Slightly Left + 2 Slightly Right** embeddings (`FastHeadPoseEstimator`), then atomically commits 10 normalized 512-d vectors to SQLite (`backend/data/attendance.db`) and PostgreSQL (`student_face_embeddings`).
- **Live Recognition Kiosk (`/api/face/recognize-frame`):** Cosine similarity matching with ambiguity margins (`top_candidate`, `ambiguous_count`, threshold controls) for student lab entry/exit attendance.

### 3. Exam Marks Portal
Files: [backend/app/routers/exams.py](backend/app/routers/exams.py), [ExamPortalCard.jsx](frontend/src/pages/exam-portal/ExamPortalCard.jsx), [FacultyExamDashboard.jsx](frontend/src/pages/exam-portal/FacultyExamDashboard.jsx), [StudentExamEntry.jsx](frontend/src/pages/exam-portal/StudentExamEntry.jsx), [examApi.js](frontend/src/pages/exam-portal/examApi.js)
- **Faculty Exam Manager:** Create exam sessions (`exam_sessions`) by Subject Code, Branch, Year, Section, Exam Name (`Class Test 1`, `Class Test 2`, `Sessional 1`, `Sessional 2`, etc.), custom question schema (`5-Question Preset` / `30M Sessional Preset`), and 4-digit Classroom PIN.
- **Live Marks Register:** Single-row Student PIN verification (`/api/exams/student/verify-session`), guest fallback for unregistered roll numbers, faculty override/locking (`is_locked`), and Excel (`.xlsx`) export & 4-column-gap append onto uploaded sheets (`openpyxl`).

### 4. Proctor Diary Hub & VRSEC Cumulative PDF Parser
Files: [backend/app/routers/proctor.py](backend/app/routers/proctor.py), [ProctorAttendanceUploader.jsx](frontend/src/pages/exam-portal/ProctorAttendanceUploader.jsx), [StudentProctorDiaryView.jsx](frontend/src/pages/exam-portal/StudentProctorDiaryView.jsx), [StudentProctorPortal.jsx](frontend/src/pages/exam-portal/StudentProctorPortal.jsx), [ProctorCrManager.jsx](frontend/src/pages/exam-portal/ProctorCrManager.jsx)
- **Class-Scoped Attendance Upload (`Any Class Student` or `Faculty/Admin`):**
  - Removed the `is_cr`-only upload lock: **any logged-in student in the target `Branch + Year + Section`** (as well as Faculty/Admin) can upload cumulative attendance PDFs for `Month 1`, `Month 2`, `Month 3`, or `Final`.
  - CR assignment (`passwords.is_cr`) remains available in [ProctorCrManager.jsx](frontend/src/pages/exam-portal/ProctorCrManager.jsx) and [Students.jsx](frontend/src/pages/admin/Students.jsx) for badges/roster tracking.
- **VRSEC Cumulative Attendance Matrix Parser (`pdfplumber`):**
  - `_extract_cumulative_pdf()` parses digital PDFs containing multi-course headers (`23EC7301`, `23EC7302`, `23EC7303A`, ..., `TOTAL`, `%`) via bordered table extraction, borderless text-table fallback, and line-level whitespace fallback.
  - Extracts per-subject fractions (e.g., `29/37` -> `attended_classes=29`, `total_classes=37`, `fraction_text="29/37"`, `attendance_percentage=78.38`) plus `TOTAL` fraction (`__OVERALL_TOTAL__`) and overall `%`.
  - Automatically skips `-` (not-enrolled elective cells) and cleans stale un-enrolled records on re-upload, so electives not taken by a student remain hidden.
- **Student "My Proctor Diary" Unified 8-Column View:**
  - Accessible directly from the **Proctor Diary** tab in `ExamPortalCard.jsx`, from `StudentExamEntry.jsx`, and directly via **`Upload Attendance PDF`** right beside **`Refresh`** and **`Print / Save as PDF`** in `StudentProctorDiaryView.jsx`.
  - Lists every active subject for that student's Roll Number across all 8 columns:
    1. `Month 1 Att %` (+ fraction)
    2. `Month 2 Att %` (+ fraction)
    3. `Month 3 Att %` (+ fraction)
    4. `Final Att %` (+ fraction)
    5. `Class Test 1` (auto-pulled from `exam_marks_entries`)
    6. `Class Test 2` (auto-pulled from `exam_marks_entries`)
    7. `Sessional 1` (auto-pulled from `exam_marks_entries`)
    8. `Sessional 2` (auto-pulled from `exam_marks_entries`)
  - Includes summary cards, overall attendance averages, exam totals, and `@media print` styling.

### 5. Incubation CMS, Inventory, Lab Telemetry & Admin Modules
- **Hardware Catalog, Issuing & Overdues ([inventory.py](backend/app/routers/inventory.py)):** Component stock management, issue/return lifecycle, overdue tracking, barcode/QR scanning, and photo compression ([files.py](backend/app/routers/files.py)).
- **Lab Visits, Biometric Attendance & Staff Presence ([visits.py](backend/app/routers/visits.py)):** Student/visitor check-in/out logs and live inside-lab roster.
- **Student Retention & Lifecycle ([Students.jsx](frontend/src/pages/admin/Students.jsx), [BackupRestore.jsx](frontend/src/pages/admin/BackupRestore.jsx)):** Academic journey start verification (`academic_year_at_start`, `incubation_start_date`, `retention_end_date`) preventing accidental pruning.
- **Smart-Lab Zone Power & Monitoring ([zones.py](backend/app/routers/zones.py), [power.py](backend/app/routers/power.py)):** Zone telemetry and energy consumption records (`power_consumption`, `start_zone_monitor.bat`).
- **Projects, Research Publications, Events, Complaints & Audit Logs:** Full CRUD via modular routers ([projects.py](backend/app/routers/projects.py), [publications.py](backend/app/routers/publications.py), [data.py](backend/app/routers/data.py)).

---

## Database Schema Overview

### PostgreSQL (`vrsec_incubation`, 21 tables defined in [backend/app/models.py](backend/app/models.py))
| Table | Purpose |
|---|---|
| `passwords` | All user accounts (`admin`, `substitute_admin`, `staff`, `faculty`, `student`), `is_cr`, branch/year/section, retention dates, hashed passwords, faculty `recovery_relative_phone_hash` |
| `student_face_embeddings` | Synced 512-d face vectors per roll number |
| `exam_sessions` | Faculty exam definitions, 4-digit classroom PINs, question schemas |
| `exam_marks_entries` | Per-student question scores, total marks, and lock state |
| `student_attendance` | Course-level attendance percentages + `attended_classes`, `total_classes`, `fraction_text` per `month_slot` (`Month 1`, `Month 2`, `Month 3`, `Final`) + `__OVERALL_TOTAL__` |
| `components` | Hardware & equipment inventory catalog |
| `component_categories` | Hierarchical component categories |
| `issued_components` | Borrow/loan transactions |
| `overdue_components` | Tracked overdue borrow alerts |
| `visits` / `visitor_attendance` | Student & guest lab entry/exit logs |
| `staff_presence` | Staff inside/exited presence tracking |
| `projects` | Student incubation hardware/software projects |
| `research_publications` | Research papers, domains, visibility scopes |
| `power_consumption` | Smart-lab zone electrical telemetry |
| `events` / `achievements` / `announcements` / `complaints` | Portal notices, achievements, and student complaints |
| `audit_logs` | System-wide action trail |
| `settings` | Center settings key/value records |

### SQLite (`backend/data/attendance.db`)
- Managed by `BiometricDatabaseManager` in [backend/face/face_utils.py](backend/face/face_utils.py): `persons`, `face_embeddings`, `attendance` for fast local vector recognition.

---

## Directory Structure

```
VRSEC-INCUBATION-CMS/
├── backend/
│   ├── app/
│   │   ├── config.py          # .env loader, PORT=8000, STORAGE_ROOT, STATIC_DIR, JWT/Kiosk keys
│   │   ├── database.py        # SQLAlchemy engine, init_db() auto-migrations & initial seeds
│   │   ├── models.py          # 21 SQLAlchemy ORM tables
│   │   ├── schemas.py         # Pydantic validation schemas
│   │   ├── security.py        # Bcrypt / legacy verification, JWT & Kiosk/Web client guards
│   │   ├── storage.py         # Local disk / SMB storage + Pillow image compression
│   │   ├── ssl_utils.py       # Self-signed local intranet HTTPS cert generator (--https / ENABLE_HTTPS)
│   │   ├── main.py            # FastAPI lifespan (init_db + face engine warmup), routers, SPA serving
│   │   └── routers/
│   │       ├── auth.py        # Login, signup, password recovery, account sync
│   │       ├── face.py        # InsightFace health, 3-pose enrollment sessions, /recognize-frame
│   │       ├── exams.py       # Faculty exam sessions, Student PIN entry, Excel export/append
│   │       ├── proctor.py     # Cumulative PDF parser (pdfplumber), CR assignment, 8-col Proctor Diary
│   │       ├── inventory.py   # Components & borrow records
│   │       ├── visits.py      # Lab visits & visitor check-in/out
│   │       ├── projects.py    # Incubation projects
│   │       ├── publications.py# Research publications
│   │       ├── power.py       # Energy & power telemetry
│   │       ├── zones.py       # Smart-lab zone telemetry
│   │       ├── hardware.py    # Dynamic PC COM / USB-Serial port scanner & LAN environment API
│   │       ├── files.py       # Multipart file upload & streaming
│   │       └── data.py        # Generic query/mutation & schema reconciliation
│   ├── face/
│   │   └── face_utils.py      # FastHeadPoseEstimator, BiometricDatabaseManager, cosine ranker
│   ├── data/attendance.db     # SQLite biometric template database
│   ├── static/                # Compiled frontend SPA served directly on port 8000
│   ├── test_offline_system.py # End-to-end 8-part intranet verification suite
│   ├── test_exam_portal.py    # Exam Portal tests
│   ├── check_schema.py        # DB inspection helper
│   ├── requirements.txt       # Core Python package list
│   └── main.py                # Uvicorn entry point
├── frontend/
│   ├── src/
│   │   ├── app/App.jsx        # Top-level app router & state coordinator
│   │   ├── db/                # database.js (API/local state store), schemaMapper.js
│   │   ├── services/          # faceApiService.js, storage services, ESP32/zone services
│   │   ├── components/        # biometrics/, common/, layout/, search/, tour/, zones/
│   │   ├── utils/             # apiConfig.js (VITE_API_URL + fetch wrapper), cameraDevices.js, yearFilter.js
│   │   └── pages/             # admin/, auth/, exam-portal/, lab/, projects/, research/, student/
│   ├── dist/                  # Vite production output (copied into backend/static/)
│   ├── .env.example           # Documents VITE_API_URL for Vercel builds
│   ├── vercel.json            # SPA rewrite rules for Vercel hosting
│   ├── package.json           # React 19 + Vite 8 + lucide-react + recharts + barcode/QR libs
│   └── vite.config.js         # Dev proxy (/api, /storage -> :8000)
├── storage_data/              # Active runtime upload storage root
├── deployment/                # NSSM Windows background service scripts
├── DEPLOYMENT_VERCEL_CLOUDFLARE.md # Hybrid Vercel + Cloudflare Tunnel deployment guide
├── start_intranet_server.bat  # One-click Windows offline intranet launcher
├── start_tunnel_server.bat    # One-click Local Backend + Cloudflare Quick Tunnel launcher
└── README.md                  # This living project documentation
```

---

## Development, Build & Deployment Workflow (Critical Rules for AI & Devs)

1. **Always Rebuild & Copy Frontend After React Edits:**
   FastAPI serves the compiled bundle from `backend/static/` (not live `frontend/src/`). After **any** edit in `frontend/`:
   ```powershell
   npm --prefix frontend run build
   Remove-Item -Path "backend\static\assets\*" -Recurse -Force -ErrorAction SilentlyContinue
   Copy-Item -Path "frontend\dist\*" -Destination "backend\static\" -Recurse -Force
   ```
2. **Start / Restart Backend Server:**
   - Double-click `start_intranet_server.bat`, or run:
     ```powershell
     $env:PYTHONPATH="."
     python backend/main.py
     ```
   - Restart the backend whenever `backend/` Python files are modified so the running Uvicorn process loads the new code and pre-warms `InsightFace`.
3. **Run Offline Verification Suite After Changes:**
   ```powershell
   $env:PYTHONPATH="."
   python backend/test_offline_system.py
   ```
   > When running synthetic FastAPI `TestClient(app)` scripts against PostgreSQL, always clean up temporary test records inside `finally:` blocks so production data in `vrsec_incubation` stays untouched.
4. **Camera & PC Hardware Notes (PC USB Webcams, Phone Cameras & COM Ports):**
   - **Multi-Camera PC & Phone Selector:** [cameraDevices.js](frontend/src/utils/cameraDevices.js) + [CameraDeviceSelector.jsx](frontend/src/components/biometrics/CameraDeviceSelector.jsx) auto-detect all connected PC built-in and external USB webcams (`enumerateDevices()`) and let mobile users switch between Front (`facing:user`) and Back (`facing:environment`) cameras inside `FaceRegistrationModal.jsx`, `FaceAttendance.jsx`, and `CameraZoneLightFanMonitor.jsx`.
   - **Phone Cameras over Campus Wi-Fi (`HTTPS`):** Mobile browsers block `navigator.mediaDevices.getUserMedia()` on plain non-localhost HTTP (`http://<LAN-IP>:8000`). Launch with `python backend/main.py --https` (or set `ENABLE_HTTPS=true`) to auto-generate local SAN SSL certificates via [ssl_utils.py](backend/app/ssl_utils.py) and serve `https://<LAN-IP>:8000`.
   - **Dynamic PC Serial / COM Ports (`pyserial`):** Attached USB-Serial devices (ESP32, Arduino, RFID/Fingerprint readers) assigned varying Windows `COM3`/`COM4`/`COM7` ports are discovered dynamically via `GET /api/hardware/com-ports` ([hardware.py](backend/app/routers/hardware.py)) and shown in the Admin `CameraZoneLightFanMonitor` panel.
5. **Default Initial Seed Accounts** ([backend/app/database.py](backend/app/database.py)):
   - Super Admin: `admin` / `admin123`
   - Sub-Admin: `subadmin` / `subadmin123`
   - Seed Students (`238W1A0477`, `238W1A0481`, etc.): default password `student123`

---

## Technical Stack

- **Backend:** Python 3.11+, FastAPI, Uvicorn, SQLAlchemy 2.0, Psycopg 3 (`psycopg[binary]`), Passlib (`bcrypt`), `python-jose`, `pdfplumber`, `openpyxl`, Pillow, NumPy, OpenCV (`cv2`), InsightFace (`buffalo_l`), ONNX Runtime.
- **Database:** PostgreSQL (`localhost:5432/vrsec_incubation`) + SQLite (`backend/data/attendance.db`).
- **Frontend:** React 19, Vite 8, Lucide React, Recharts, `@ericblade/quagga2`, `html5-qrcode`, `zxing-wasm`, `tesseract.js`.

---

## Changelog / Future Updates Log

> **Rule for Future Updates:** Every time a feature, bugfix, schema change, or UI update is implemented in future sessions, add a new dated bullet entry right below at the top of this list.

- **2026-12-07 — Flexible Student Roll Number Validation & Roll Number Editing:**
  - Removed the strict 10-character student roll number requirement across [backend/app/routers/auth.py](backend/app/routers/auth.py), [backend/app/routers/face.py](backend/app/routers/face.py), [backend/face/face_utils.py](backend/face/face_utils.py), [backend/face/face_server.py](backend/face/face_server.py), [backend/postgres_service.js](backend/postgres_service.js), [frontend/src/utils/rollNumberPrefixHelper.js](frontend/src/utils/rollNumberPrefixHelper.js), [frontend/src/db/database.js](frontend/src/db/database.js), [frontend/src/pages/auth/Login.jsx](frontend/src/pages/auth/Login.jsx), [frontend/src/pages/admin/Students.jsx](frontend/src/pages/admin/Students.jsx), [frontend/src/pages/lab/LabEntryExit.jsx](frontend/src/pages/lab/LabEntryExit.jsx), [frontend/src/pages/lab/StudentsInside.jsx](frontend/src/pages/lab/StudentsInside.jsx), and [frontend/src/services/tour/TutorialRegistry.js](frontend/src/services/tour/TutorialRegistry.js) so any numeric or alphanumeric roll number (1–50 characters) is accepted everywhere.
  - Added editable `Student Roll Number` support inside the Edit Student modal in [frontend/src/pages/admin/Students.jsx](frontend/src/pages/admin/Students.jsx) (`new_roll_number` in [backend/app/schemas.py](backend/app/schemas.py) and `/api/auth/update-account` in [backend/app/routers/auth.py](backend/app/routers/auth.py)) with duplicate checking and cross-table + SQLite biometric cascade renaming so administrators can fix any roll number typo directly via Edit.
- **2026-12-07 — Hybrid Deployment Support (Vercel Frontend + Local PC Backend via Cloudflare Tunnel):**
  - Added [frontend/src/utils/apiConfig.js](frontend/src/utils/apiConfig.js) (`import.meta.env.VITE_API_URL`, `apiUrl()`, and `installGlobalApiFetchInterceptor()` in `main.jsx`) and updated API/storage URL helpers (`examApi.js`, `faceApiService.js`, `database.js`, `componentPhotoStorageService.js`, `storageService.js`, `biometricService.js`, `CameraZoneLightFanMonitor.jsx`) so local hosting still works untouched while Vercel builds point to the Cloudflare Tunnel URL.
  - Added `frontend/.env.example`, `frontend/vercel.json` (SPA rewrites), `start_tunnel_server.bat` (checks `cloudflared`, launches Uvicorn using `.venv` if present, starts Quick Tunnel), and [DEPLOYMENT_VERCEL_CLOUDFLARE.md](DEPLOYMENT_VERCEL_CLOUDFLARE.md).
  - Updated CORS in [backend/app/main.py](backend/app/main.py) & [backend/app/config.py](backend/app/config.py) to explicitly allow `http://localhost:5173`, `http://localhost:8000`, `https://*.vercel.app` (`allow_origin_regex`), and optional `CORS_ORIGINS` with `allow_credentials=True`.
  - Added `frontend/.vercelignore`, updated `frontend/vite.config.js` to load `../backend/postgres_service.js` dynamically only during local dev (`serve`) so standalone Vercel frontend builds succeed cleanly, and added `Program Files` fallback discovery for `cloudflared.exe` in `start_tunnel_server.bat`.
- **2026-12-07 — Primary Admin Student Account Deletion (`Students.jsx` & `auth.py`):**
  - Added `deleteStudentAccount` (sharing `deleteAccountById` with `deleteFacultyAccount` in `frontend/src/db/database.js`) and a Primary-Admin-only **Delete** button in [Students.jsx](frontend/src/pages/admin/Students.jsx).
  - Updated `DELETE /api/auth/accounts/{roll_number}` in [backend/app/routers/auth.py](backend/app/routers/auth.py) to block deletion when active unreturned hardware loans exist (`IssuedComponent`) and clean up the deleted student's PostgreSQL & SQLite face embeddings, `student_attendance`, and `exam_marks_entries` records.
- **2026-12-07 — Multi-Camera Selector (PC USB + Phone Front/Back), Dynamic PC COM Port Scanner & Local HTTPS:**
  - Added shared camera detection/switching (`frontend/src/utils/cameraDevices.js` & `CameraDeviceSelector.jsx`) wired into `FaceRegistrationModal.jsx`, `FaceAttendance.jsx`, and `CameraZoneLightFanMonitor.jsx` with `devicechange` hot-plug detection, persisted camera preference, and automatic non-mirrored bounding-box handling for phone rear cameras.
  - Added dynamic PC COM/USB-Serial port auto-detection via `pyserial` (`backend/app/routers/hardware.py`: `GET /api/hardware/com-ports`, `GET /api/hardware/environment`) surfaced in `CameraZoneLightFanMonitor.jsx`.
  - Added local intranet self-signed HTTPS support (`backend/app/ssl_utils.py`, `ENABLE_HTTPS` in `config.py`, and `--https` flag in `backend/main.py`) so mobile phones can use front/back cameras over campus Wi-Fi.
- **2026-12-07 — Student Self-Registration Face Enrollment Fixes & Living Handoff README:**
  - Pre-warmed InsightFace `buffalo_l` at FastAPI startup (`backend/app/main.py`) and session start (`backend/app/routers/face.py`), and increased registration frame timeout from 12s to 30s (`faceApiService.js`).
  - Fixed `FaceRegistrationModal.jsx` lifecycle bugs: `navigator.mediaDevices` guard, waiting for status check before `autoStart`, safe error handling around `updateStudentAccount`, accurate status banner text, and clean `404` session stop.
  - Added retry/resume flow on `Login.jsx` when student accounts already exist (`409` fallback + `"Already have an account? Enroll / Update Face Scan"` verifying Roll Number + Password without mutating active session state).
  - Updated `README.md` with full system documentation for future maintainers and AI models.
- **2026-12-02 — Proctor Diary Hub & VRSEC Cumulative Attendance PDF Parser:**
  - Added `student_attendance` (`attended_classes`, `total_classes`, `fraction_text`) and `passwords.is_cr`.
  - Updated `backend/app/routers/proctor.py` (`pdfplumber`) to parse multi-subject VRSEC Cumulative Attendance PDFs (`23EC7301`, `23EC7302`, `23EC7303A`..., `TOTAL`, `%`), omit `-` elective subjects per student, and merge `Class Test 1/2` and `Sessional 1/2` scores from `exam_marks_entries` into the unified 8-column **My Proctor Diary** view with `Print / Save as PDF`.
  - Enabled attendance PDF uploads for **any logged-in student in that `Branch + Year + Section`** (and Faculty/Admin), adding an `Upload Attendance PDF` button directly in the `StudentProctorDiaryView.jsx` header.
- **2026-12-01 — Offline Password Recovery & Intranet Hardening:**
  - Replaced email OTP recovery with 100% offline **Closest Relative Phone Number** recovery for Faculty (`FacultyOfflineRecoveryForm.jsx`) and server-upload-aware Admin recovery (`AdminOfflineRecoveryForm.jsx`).
  - Persisted student academic start verification (`Students.jsx`) and stabilized Exam Marks Portal Excel export/append (`exams.py`).
