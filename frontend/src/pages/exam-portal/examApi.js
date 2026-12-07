// frontend/src/pages/exam-portal/examApi.js
// REST client for the Exam Marks Portal (Port 8000 / Cloudflare Tunnel)

import { getApiBase } from '../../utils/apiConfig';

const API_BASE = getApiBase();

export async function facultyLogin({ employeeId, password, subjectCode }) {
  const res = await fetch(`${API_BASE}/api/exams/faculty/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      employee_id: employeeId,
      password: password,
      subject_code: subjectCode,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Faculty login failed');
  return data;
}

export async function createExamSession({ employeeId, subjectCode, branch, year, section, examName, questionsSchema }) {
  const res = await fetch(`${API_BASE}/api/exams/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      employee_id: employeeId,
      subject_code: subjectCode,
      branch: branch,
      year: Number(year),
      section: section,
      exam_name: examName,
      questions_schema: questionsSchema,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to create exam session');
  return data;
}

export async function getFacultySessions(employeeId, subjectCode) {
  const params = new URLSearchParams({
    employee_id: employeeId,
    subject_code: subjectCode,
  });
  const res = await fetch(`${API_BASE}/api/exams/sessions?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to fetch sessions');
  return data.sessions || [];
}

export async function getSessionDetails(sessionId) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to fetch session details');
  return data;
}

export async function toggleSessionActive(sessionId) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}/toggle-active`, {
    method: 'PUT',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to toggle session');
  return data;
}

export async function toggleEntryLock(sessionId, entryId) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}/lock-entry/${entryId}`, {
    method: 'PUT',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to toggle entry lock');
  return data;
}

export async function lockAllEntries(sessionId, lock) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}/lock-all?lock=${lock}`, {
    method: 'PUT',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to lock/unlock all');
  return data;
}

export async function updateSingleEntryMarks(sessionId, entryId, questionMarks, studentName) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}/entries/${entryId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      question_marks: questionMarks,
      student_name: studentName,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to update entry marks');
  return data;
}

export async function deleteExamSession(sessionId) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}`, {
    method: 'DELETE',
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to delete exam session');
  return data;
}

export async function studentVerifySession({ rollNumber, classroomPin, password, guestName }) {
  const res = await fetch(`${API_BASE}/api/exams/student/verify-session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roll_number: rollNumber,
      classroom_pin: classroomPin,
      password: password || null,
      guest_name: guestName || null,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Student verification failed');
  return data;
}

export async function studentSubmitMarks({ sessionId, rollNumber, classroomPin, questionMarks, studentName }) {
  const res = await fetch(`${API_BASE}/api/exams/sessions/${sessionId}/student-entry`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roll_number: rollNumber,
      classroom_pin: classroomPin,
      question_marks: questionMarks,
      student_name: studentName || null,
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Failed to submit marks');
  return data;
}

export function getExcelExportUrl(employeeId, subjectCode, sessionId = null) {
  const params = new URLSearchParams({
    employee_id: employeeId,
    subject_code: subjectCode,
  });
  if (sessionId) {
    params.append('session_id', String(sessionId));
  }
  return `${API_BASE}/api/exams/export/excel?${params.toString()}`;
}

export async function appendExamToUploadedExcel({ file, employeeId, subjectCode, sessionIds }) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('employee_id', employeeId);
  formData.append('subject_code', subjectCode);
  if (Array.isArray(sessionIds) && sessionIds.length > 0) {
    formData.append('session_ids', sessionIds.join(','));
  } else if (typeof sessionIds === 'string' && sessionIds.trim()) {
    formData.append('session_ids', sessionIds.trim());
  }

  const res = await fetch(`${API_BASE}/api/exams/append-excel`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => null);
    throw new Error(errData?.detail || 'Failed to append exam marks to uploaded Excel file.');
  }

  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = disp.match(/filename=([^;]+)/i);
  const filename = match ? match[1].replace(/["']/g, '').trim() : `Consolidated_${subjectCode}.xlsx`;
  return { blob, filename };
}

// ==================== PROCTOR DIARY HUB API ====================

export async function studentProctorLogin({ rollNumber, password }) {
  const res = await fetch(`${API_BASE}/api/proctor/student-auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roll_number: rollNumber,
      password,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Student authentication failed');
  }
  return data;
}

export async function getCrStudents({ branch = 'ALL', year = '', section = 'ALL', search = '' } = {}) {
  const params = new URLSearchParams();
  if (branch && branch !== 'ALL') params.append('branch', branch);
  if (year !== '' && year !== null && year !== undefined) params.append('year', String(year));
  if (section && section !== 'ALL') params.append('section', section);
  if (search && search.trim()) params.append('search', search.trim());
  const res = await fetch(`${API_BASE}/api/proctor/cr-students?${params.toString()}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to load students for CR management');
  }
  return data.students || [];
}

export async function assignCrRole({ rollNumber, isCr, actorRole = 'faculty', actorId = '' }) {
  const res = await fetch(`${API_BASE}/api/proctor/cr-assignment`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roll_number: rollNumber,
      is_cr: Boolean(isCr),
      actor_role: actorRole,
      actor_id: actorId,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to update CR assignment');
  }
  return data;
}

export async function parseAttendancePdf({
  file,
  branch,
  year,
  section,
  subjectCode,
  subjectName,
  monthSlot,
  uploaderId,
  uploaderRole,
}) {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('branch', branch);
  formData.append('year', String(year));
  formData.append('section', section);
  if (subjectCode && subjectCode.trim()) formData.append('subject_code', subjectCode.trim());
  if (subjectName && subjectName.trim()) formData.append('subject_name', subjectName.trim());
  formData.append('month_slot', monthSlot);
  formData.append('uploader_id', uploaderId);
  formData.append('uploader_role', uploaderRole || 'student');

  const res = await fetch(`${API_BASE}/api/proctor/attendance/parse-pdf`, {
    method: 'POST',
    body: formData,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to parse attendance PDF');
  }
  return data;
}

export async function publishAttendanceRows({
  branch,
  year,
  section,
  subjectCode,
  subjectName,
  monthSlot,
  uploadedBy,
  uploaderRole,
  subjects,
  rows,
}) {
  const res = await fetch(`${API_BASE}/api/proctor/attendance/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      branch,
      year: Number(year),
      section,
      subject_code: subjectCode || undefined,
      subject_name: subjectName || undefined,
      month_slot: monthSlot,
      uploaded_by: uploadedBy,
      uploader_role: uploaderRole || 'student',
      subjects: subjects || undefined,
      rows,
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to publish attendance rows');
  }
  return data;
}

export async function getPublishedAttendance({ branch, year, section, subjectCode, monthSlot } = {}) {
  const params = new URLSearchParams();
  if (branch) params.append('branch', branch);
  if (year !== undefined && year !== null && year !== '') params.append('year', String(year));
  if (section) params.append('section', section);
  if (subjectCode) params.append('subject_code', subjectCode);
  if (monthSlot) params.append('month_slot', monthSlot);
  const res = await fetch(`${API_BASE}/api/proctor/attendance/records?${params.toString()}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to load attendance records');
  }
  return data.records || [];
}

export async function getStudentProctorDiary(rollNumber) {
  const res = await fetch(`${API_BASE}/api/proctor/student-diary/${encodeURIComponent(rollNumber)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.success) {
    throw new Error(data?.detail || 'Failed to load Proctor Diary');
  }
  return data;
}
