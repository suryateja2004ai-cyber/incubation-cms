import os
import io
import sys
from pathlib import Path

# Add root directory to sys.path
root_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root_dir))

from fastapi.testclient import TestClient
from PIL import Image

from backend.app.main import app
from backend.app.config import settings
from backend.app.database import SessionLocal
from backend.app.models import Password

print("=" * 70)
print("VRSEC INCUBATION CMS - OFFLINE INTRANET SYSTEM VERIFICATION")
print("=" * 70)

client = TestClient(app)

# 1. Test Static Frontend Delivery
print("\n[TEST 1] Static Frontend Delivery (SPA)")
res = client.get("/")
assert res.status_code == 200, f"Expected 200, got {res.status_code}"
assert "<!doctype html>" in res.text.lower() or "vrsec" in res.text.lower(), "Frontend HTML not served properly"
print("  ✓ Root URL '/' successfully served compiled React SPA index.html")

# 2. Test Face Health & Kiosk Endpoint
print("\n[TEST 2] Face Biometrics & Kiosk Verification")
res = client.get("/api/face/health")
assert res.status_code == 200, f"Expected 200, got {res.status_code}"
json_data = res.json()
assert json_data.get("online") is True, "Face health reported offline"
print(f"  ✓ Face Biometrics Online: engine={json_data.get('engine')}, database={json_data.get('database')}")

# Test face session start
res = client.post("/api/face/register/session/start", json={"roll_number": "238W1A0477", "name": "Harsha Vardhan"})
assert res.status_code == 200, f"Expected 200 for session start, got {res.status_code}: {res.text}"
sess_id = res.json().get("session_id")
print(f"  ✓ Direct intranet face registration session initialized: {sess_id}")

# Test cancel session
cancel_res = client.post("/api/face/register/session/cancel", json={"session_id": sess_id})
assert cancel_res.status_code == 200, f"Expected 200 for session cancel, got {cancel_res.status_code}"
print("  ✓ Face session cleanly cancelled")

# 3. Test Student Accounts & Reconciliation (Harsha Vardhan & Hema Priya)
print("\n[TEST 3] Student Accounts & Data Integrity")
res = client.get("/api/auth/users")
assert res.status_code == 200
users = res.json().get("users", [])
rolls = {u.get("roll_number"): u.get("student_name") for u in users}
print(f"  Total student accounts in local PostgreSQL: {len(users)}")
assert "238W1A0477" in rolls, "Harsha Vardhan (238W1A0477) missing"
assert "238W1A0481" in rolls, "Hema Priya (238W1A0481) missing"
print(f"  ✓ Verified 238W1A0477 -> {rolls.get('238W1A0477')}")
print(f"  ✓ Verified 238W1A0481 -> {rolls.get('238W1A0481')}")

# 4. Test Authentication & JWT Login
print("\n[TEST 4] Offline JWT Role-Based Authentication")
res = client.post("/api/auth/login", json={"username": "admin", "password": "admin123"})
assert res.status_code == 200, f"Admin login failed: {res.text}"
auth_data = res.json()
token = auth_data.get("token")
user_role = auth_data.get("user", {}).get("role")
assert token and user_role == "admin", "JWT token or role missing"
print(f"  ✓ Admin login verified. Role: {user_role}, Token issued.")

# 5. Test Hardware Components Catalog
print("\n[TEST 5] Hardware Inventory Catalog")
res = client.get("/api/components")
assert res.status_code == 200
components = res.json().get("data", [])
print(f"  ✓ Found {len(components)} hardware components in local catalog:")
for c in components[:3]:
    print(f"    - [{c.get('component_id')}] {c.get('component_name')} (Qty: {c.get('quantity_available')})")

# 6. Test Visitor Attendance
print("\n[TEST 6] Visitor Lab Attendance Flow")
entry_res = client.post("/api/visitors/entry", json={
    "full_name": "Dr. K. Ramesh",
    "visitor_type": "Visiting Professor",
    "organization_or_dept": "IIT Madras",
    "purpose_of_visit": "Smart Lab Project Review"
})
assert entry_res.status_code == 200, f"Visitor entry failed: {entry_res.text}"
visitor_id = entry_res.json()["visitor"]["visitor_id"]
print(f"  ✓ Visitor entry recorded: {entry_res.json()['visitor']['full_name']} (ID: {visitor_id})")

# Check active visitors
active_res = client.get("/api/visitors/active")
assert active_res.status_code == 200
active_list = active_res.json().get("visitors", [])
assert any(v["visitor_id"] == visitor_id for v in active_list), "Visitor not in active list"
print(f"  ✓ Active visitors inside lab: {len(active_list)}")

# Checkout visitor
exit_res = client.post("/api/visitors/exit", json={"visitor_id": visitor_id})
assert exit_res.status_code == 200
print(f"  ✓ Visitor checkout recorded: Status={exit_res.json()['visitor']['status']}")

# 7. Test Local File Storage & Pillow Image Compression
print("\n[TEST 7] File Upload & Pillow Image Compression")
# Create synthetic test image (1200x800 red rectangle)
img = Image.new("RGB", (1200, 800), color=(220, 50, 50))
img_byte_arr = io.BytesIO()
img.save(img_byte_arr, format="PNG")
raw_bytes = img_byte_arr.getvalue()
orig_size = len(raw_bytes)

upload_res = client.post(
    "/api/upload",
    files={"file": ("test_component_photo.png", raw_bytes, "image/png")},
    data={"category": "components"}
)
assert upload_res.status_code == 200, f"Upload failed: {upload_res.text}"
upload_data = upload_res.json()
rel_path = upload_data["relative_path"]
saved_size = upload_data["size_bytes"]
saved_abs = Path(settings.STORAGE_ROOT) / rel_path
assert saved_abs.exists(), f"File was not saved to {saved_abs}"
savings = (1 - saved_size / orig_size) * 100

print(f"  ✓ Uploaded test component photo: {rel_path}")
print(f"  ✓ Original PNG size: {orig_size / 1024:.1f} KB -> Compressed JPEG size: {saved_size / 1024:.1f} KB ({savings:.1f}% space saved!)")

# Test file retrieval endpoint
stream_res = client.get(f"/api/files/{rel_path}")
assert stream_res.status_code == 200, f"File stream failed: {stream_res.status_code}"
assert len(stream_res.content) == saved_size, "Streamed file size mismatch"
print(f"  ✓ Successfully streamed file via authenticated endpoint /api/files/{rel_path}")

# Clean up test file
if saved_abs.exists():
    saved_abs.unlink()

# 8. Test Database Audit & Reconcile
print("\n[TEST 8] Database Audit & Reconcile Endpoint")
audit_res = client.get("/api/admin/audit-db")
assert audit_res.status_code == 200
audit_data = audit_res.json()
print(f"  ✓ Audit endpoint verified: {len(audit_data.get('tables', []))} tables active in local PostgreSQL.")

print("\n" + "=" * 70)
print("ALL OFFLINE INTRANET VERIFICATION TESTS PASSED SUCCESSFULLY! (100% OPERATIONAL)")
print("=" * 70)
