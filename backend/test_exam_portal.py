import io
import openpyxl
from fastapi.testclient import TestClient
from backend.app.main import app

client = TestClient(app)

print("--- TEST 1: Faculty Login ---")
res = client.post("/api/exams/faculty/login", json={
    "employee_id": "FAC_ECE_01",
    "password": "facultypassword123",
    "subject_code": "20EC45T"
})
print("Faculty Login response:", res.status_code, res.json())
assert res.status_code == 200
assert res.json()["success"] is True

print("\n--- TEST 2: Create Exam Session (Zero Pre-Populated Unsubmitted Students) ---")
res2 = client.post("/api/exams/sessions", json={
    "employee_id": "FAC_ECE_01",
    "subject_code": "20EC45T",
    "branch": "ECE",
    "year": 2,
    "section": "A",
    "exam_name": "Class Test 1",
    "questions_schema": [
        {"id": "q1a", "label": "Q1A", "max_marks": 5.0},
        {"id": "q1b", "label": "Q1B", "max_marks": 5.0},
        {"id": "q2", "label": "Q2", "max_marks": 10.0}
    ]
})
print("Create Session response:", res2.status_code, res2.json()["message"])
assert res2.status_code == 200
session_data = res2.json()["session"]
session_id = session_data["id"]
pin = session_data["classroom_pin"]
assert session_data["prepopulated_count"] == 0, f"Expected 0 prepopulated, got {session_data['prepopulated_count']}"

detail_before = client.get(f"/api/exams/sessions/{session_id}").json()
assert len(detail_before["entries"]) == 0, "Expected 0 entries before any student submits marks"
print(f"Generated Session ID: {session_id}, PIN: {pin}, Initial Entries: {len(detail_before['entries'])}")

print("\n--- TEST 3: Student Hybrid Login (Does Not Insert Unsubmitted Row) ---")
res3 = client.post("/api/exams/student/verify-session", json={
    "roll_number": "238W1A0477",
    "classroom_pin": pin,
    "password": "student123"
})
print("Student Verify response:", res3.status_code, res3.json())
assert res3.status_code == 200
assert res3.json()["success"] is True
student_entry = res3.json()["student_entry"]
assert student_entry["id"] is None
detail_after_login = client.get(f"/api/exams/sessions/{session_id}").json()
assert len(detail_after_login["entries"]) == 0, "Verify-session must not add unsubmitted rows"
print(f"Student Preview: {student_entry['roll_number']} - {student_entry['student_name']}")

print("\n--- TEST 4: Student Submit Single-Row Marks (Creates Row Only On Submit) ---")
res4 = client.put(f"/api/exams/sessions/{session_id}/student-entry", json={
    "roll_number": "238W1A0477",
    "classroom_pin": pin,
    "question_marks": {"q1a": 4.5, "q1b": 5.0, "q2": 8.0}
})
print("Submit Marks response:", res4.status_code, res4.json())
assert res4.status_code == 200
assert res4.json()["student_entry"]["total_marks"] == 17.5
detail_after_submit = client.get(f"/api/exams/sessions/{session_id}").json()
assert [e["roll_number"] for e in detail_after_submit["entries"]] == ["238W1A0477"]

print("\n--- TEST 5: Fallback Guest Student Login & Submission ---")
res5 = client.post("/api/exams/student/verify-session", json={
    "roll_number": "238W1A0490",
    "classroom_pin": pin,
    "guest_name": "Guest Student Test"
})
print("Guest Student Verify response:", res5.status_code, res5.json())
assert res5.status_code == 200
assert res5.json()["student_entry"]["roll_number"] == "238W1A0490"
assert len(client.get(f"/api/exams/sessions/{session_id}").json()["entries"]) == 1

res5_sub = client.put(f"/api/exams/sessions/{session_id}/student-entry", json={
    "roll_number": "238W1A0490",
    "classroom_pin": pin,
    "student_name": "Guest Student Test",
    "question_marks": {"q1a": 3.0, "q1b": 4.0, "q2": 5.0}
})
assert res5_sub.status_code == 200
assert res5_sub.json()["student_entry"]["total_marks"] == 12.0
detail_two = client.get(f"/api/exams/sessions/{session_id}").json()
assert [e["roll_number"] for e in detail_two["entries"]] == ["238W1A0477", "238W1A0490"]

print("\n--- TEST 6: Second Exam Session (Sessional 1) ---")
res6 = client.post("/api/exams/sessions", json={
    "employee_id": "FAC_ECE_01",
    "subject_code": "20EC45T",
    "branch": "ECE",
    "year": 2,
    "section": "A",
    "exam_name": "Sessional 1",
    "questions_schema": [
        {"id": "q1", "label": "Q1", "max_marks": 15.0},
        {"id": "q2", "label": "Q2", "max_marks": 15.0}
    ]
})
print("Create Sessional 1 response:", res6.status_code, res6.json()["message"])
assert res6.status_code == 200
session2 = res6.json()["session"]
session2_id = session2["id"]
pin2 = session2["classroom_pin"]

assert client.put(f"/api/exams/sessions/{session2_id}/student-entry", json={
    "roll_number": "238W1A0477",
    "classroom_pin": pin2,
    "question_marks": {"q1": 12.0, "q2": 13.0}
}).status_code == 200
assert client.put(f"/api/exams/sessions/{session2_id}/student-entry", json={
    "roll_number": "238W1A0485",
    "classroom_pin": pin2,
    "student_name": "New Sessional Student",
    "question_marks": {"q1": 10.0, "q2": 11.0}
}).status_code == 200

print("\n--- TEST 7: Single-Session Excel Export (Submitted Students Only) ---")
res7 = client.get(f"/api/exams/export/excel?employee_id=FAC_ECE_01&subject_code=20EC45T&session_id={session_id}")
print("Excel Export response status:", res7.status_code, "Content length:", len(res7.content))
assert res7.status_code == 200
assert len(res7.content) > 1000
assert res7.headers["content-type"] == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

wb1 = openpyxl.load_workbook(io.BytesIO(res7.content))
ws1 = wb1.active
assert ws1.max_column == 7, f"Expected 7 columns for Class Test 1, got {ws1.max_column}"
exported_rolls = [ws1.cell(row=r, column=2).value for r in range(5, ws1.max_row) if ws1.cell(row=r, column=2).value]
assert exported_rolls == ["238W1A0477", "238W1A0490"], f"Expected only submitted rolls, got {exported_rolls}"
print("Single-session Excel exported submitted students only:", exported_rolls)

print("\n--- TEST 8: Upload Existing Excel & Append Exam with Exact 4-Column Gap ---")
res8 = client.post(
    "/api/exams/append-excel",
    data={"employee_id": "FAC_ECE_01", "subject_code": "20EC45T", "session_ids": str(session2_id)},
    files={"file": ("class_test_1.xlsx", res7.content, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
)
print("Append Excel response status:", res8.status_code, "Content length:", len(res8.content))
assert res8.status_code == 200
wb_merged = openpyxl.load_workbook(io.BytesIO(res8.content))
ws_m = wb_merged.active

# Columns 8, 9, 10, 11 (H, I, J, K) MUST remain blank (4-column gap)
for gap_col in range(8, 12):
    for row_idx in range(3, ws_m.max_row + 1):
        val = ws_m.cell(row=row_idx, column=gap_col).value
        assert val is None, f"Expected blank in 4-col gap (row {row_idx}, col {gap_col}), found {val!r}"

# Appended Sessional 1 starts at column 12 (L): Q1, Q2, Sessional 1 TOTAL -> col 14
assert "Sessional 1" in str(ws_m.cell(row=3, column=12).value)
assert "Q1" in str(ws_m.cell(row=4, column=12).value)
assert "Q2" in str(ws_m.cell(row=4, column=13).value)
assert "TOTAL" in str(ws_m.cell(row=4, column=14).value)

merged_rolls = [ws_m.cell(row=r, column=2).value for r in range(5, ws_m.max_row) if ws_m.cell(row=r, column=2).value]
assert merged_rolls == ["238W1A0477", "238W1A0485", "238W1A0490"], f"Expected merged sorted rolls, got {merged_rolls}"
assert ws_m.cell(row=5, column=7).value == 17.5 and ws_m.cell(row=5, column=14).value == 25.0
assert ws_m.cell(row=6, column=14).value == 21.0
print("Merged Excel verified: 4-column gap (cols 8..11) + sorted rolls:", merged_rolls)

print("\nALL EXAM PORTAL BACKEND TESTS PASSED 100%!")
