# VRSEC Incubation Centre CMS & Smart-Lab — System Architecture

## Architectural Tenet: 100% On-Premises & Air-Gapped College Intranet

The system has been refactored from a multi-cloud (Vercel + Neon + Supabase + Cloudflare) architecture into a **100% self-hosted, on-premises intranet application**. It requires **zero external cloud services and zero internet connectivity** to function.

```
                      [College LAN / Wi-Fi: 10.208.x.x]
                                       │
                ┌──────────────────────┴──────────────────────┐
                │                                             │
      [Web Clients / Laptops]                      [Kiosk Camera Terminal]
      - Hardware Inventory                         - Real-time Face Attendance
      - Student Account Portal                     - X-Kiosk-Key Header Check
      - Project & Research Hub                     - Local Vector Matching
                │                                             │
                └──────────────────────┬──────────────────────┘
                                       │ Port 8000
                                       ▼
 ┌──────────────────────────────────────────────────────────────────────────┐
 │               UNIFIED FASTAPI BACKEND (Python 3.11 + Uvicorn)            │
 │                                                                          │
 │  ┌─────────────────────────────────┐  ┌───────────────────────────────┐  │
 │  │      STATIC ASSET DELIVERY      │  │        REST API ROUTERS       │  │
 │  │  • Serves frontend/dist         │  │  • /api/auth/ (JWT Auth)      │  │
 │  │  • SPA HTML fallback routing    │  │  • /api/face/ (Kiosk Biometr.)│  │
 │  │  • Zero CDN dependencies        │  │  • /api/components/ (Loans)   │  │
 │  │  • Native offline fonts/assets  │  │  • /api/visitors/ (Attendance)│  │
 │  └─────────────────────────────────┘  │  • /api/projects/ & pub.     │  │
 │                                       │  • /api/upload/ (Pillow Opt.) │  │
 │                                       │  • /api/data/ (DB Reconcile)  │  │
 │                                       └───────────────────────────────┘  │
 └───────────────────────┬───────────────────────────────┬──────────────────┘
                         │                               │
                         ▼                               ▼
       ┌──────────────────────────────────┐   ┌──────────────────────────────┐
       │     ON-PREMISES POSTGRESQL 18    │   │   LOCAL / SMB FILE STORAGE   │
       │  • Connection: postgresql+psycopg│   │  • Configurable STORAGE_ROOT │
       │  • Connection pool: 10-20 conns  │   │  • Pillow JPEG (85% quality) │
       │  • Auto-table creation on startup│   │  • Relative paths in DB      │
       │  • Multi-user concurrent access  │   │  • Traversal protection      │
       └──────────────────────────────────┘   └──────────────────────────────┘
```

---

## Key Refactoring Pillars

### 1. Database Migration: Neon Cloud -> Local PostgreSQL
- Replaced cloud serverless neon-http / websocket drivers with standard connection-pooled SQLAlchemy 2.0 + Psycopg3.
- All 14 database models (`passwords`, `components`, `issued_components`, `overdue_components`, `visits`, `visitor_attendance`, `student_face_embeddings`, `projects`, `research_publications`, `power_consumption`, `events`, `achievements`, `announcements`, `complaints`) are mapped with SQLAlchemy declarative base.
- Automatic schema creation (`Base.metadata.create_all`) and initial admin/student account seeding on startup.

### 2. File Storage Refactor: Cloud Storage -> Local/SMB Path
- File uploads save directly to `STORAGE_ROOT` loaded from `.env`.
- Supports local folders (`./local_storage`), dedicated server drive letters (`D:\Incubation_Storage`), or Windows SMB shares (`\\10.208.x.x\IncubationShare`).
- **Pillow Auto-Compression**: Before writing component hardware photos or documents to disk, images are rescaled to max 1920px and re-encoded at 85% JPEG quality. This reduces file size by ~75% to conserve server disk space.
- Files are streamed securely via authenticated endpoint `/api/files/{category}/{filename}`. Direct filesystem access is shielded from users.

### 3. Unified Server & Air-Gapped Frontend
- A single Python FastAPI process (`http://0.0.0.0:8000`) serves both the REST API and the compiled React SPA bundle from `frontend/dist`.
- All external CDN font requests (`fonts.googleapis.com`) have been replaced with local system-ui fonts.
- Browser-native face vector recognition (128-d) and barcode scanner run entirely client-side without external cloud APIs.

### 4. Security & Discrepancy Prevention
- Authentication is governed by local JWT tokens signed with `JWT_SECRET`.
- Face attendance kiosk check-in requires the `X-Kiosk-Key` header matching `KIOSK_API_KEY`.
- Account and biometrics synchronization is enforced: any update to a student account propagates to face biometrics, preventing name/roll discrepancies.
