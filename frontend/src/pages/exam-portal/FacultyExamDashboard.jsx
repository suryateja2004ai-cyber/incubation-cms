// frontend/src/pages/exam-portal/FacultyExamDashboard.jsx
// Complete Faculty Exam Management Dashboard on Port 8000

import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  PlusCircle,
  FileSpreadsheet,
  LogOut,
  RefreshCw,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  Hash,
  Users,
  Search,
  Sliders,
  X,
  Trash2,
  Copy,
  Edit2,
  Save,
  Clock,
  Award,
  ChevronDown,
  User,
  Mail,
  Eye,
  EyeOff,
  Key,
  Upload,
  ClipboardList,
} from 'lucide-react';
import {
  getFacultySessions,
  getSessionDetails,
  createExamSession,
  toggleSessionActive,
  toggleEntryLock,
  lockAllEntries,
  updateSingleEntryMarks,
  deleteExamSession,
  getExcelExportUrl,
  appendExamToUploadedExcel,
} from './examApi';
import ClosestRelativePhoneField from '../../components/common/ClosestRelativePhoneField';
import ProctorCrManager from './ProctorCrManager';
import ProctorAttendanceUploader from './ProctorAttendanceUploader';

function isNonClassTest1(examName) {
  const norm = (examName || '').trim().replace(/\s+/g, ' ').toLowerCase();
  return Boolean(norm) && norm !== 'class test 1';
}

export default function FacultyExamDashboard({ facultyAuth, onLogout }) {
  const { employeeId, subjectCode, facultyName } = facultyAuth;

  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountEmail, setAccountEmail] = useState(facultyAuth.facultyEmail || '');
  const [accountPass, setAccountPass] = useState(facultyAuth.facultyPassword || '');
  const [hasRecoveryPhone, setHasRecoveryPhone] = useState(Boolean(facultyAuth.hasRecoveryRelativePhone));
  const [accountRelPhone, setAccountRelPhone] = useState('');
  const [showMyPass, setShowMyPass] = useState(false);
  const [accountNewPass, setAccountNewPass] = useState('');
  const [accountSaving, setAccountSaving] = useState(false);

  const [sessions, setSessions] = useState([]);
  const [currentSessionId, setCurrentSessionId] = useState(null);
  const [currentSessionData, setCurrentSessionData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [dashboardMode, setDashboardMode] = useState('exams'); // 'exams' | 'proctor'
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  // Upload Existing Excel & Append Exam Modal States
  const [isAppendModalOpen, setIsAppendModalOpen] = useState(false);
  const [appendPromptFromDownload, setAppendPromptFromDownload] = useState(false);
  const [appendExcelFile, setAppendExcelFile] = useState(null);
  const [appendSessionIds, setAppendSessionIds] = useState([]);
  const [isAppendingExcel, setIsAppendingExcel] = useState(false);
  const [appendErrorMsg, setAppendErrorMsg] = useState('');

  function openAppendModal(fromDownload = false) {
    setAppendExcelFile(null);
    setAppendErrorMsg('');
    setAppendPromptFromDownload(fromDownload);
    setAppendSessionIds(currentSessionId ? [currentSessionId] : []);
    setIsAppendModalOpen(true);
  }

  // Creator Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isSubmittingSession, setIsSubmittingSession] = useState(false);
  const [newSessionForm, setNewSessionForm] = useState({
    examName: 'Class Test 1',
    branch: 'ECE',
    year: 2,
    section: 'A',
    questions: [
      { id: 'q1a', label: 'Q1A', max_marks: 5 },
      { id: 'q1b', label: 'Q1B', max_marks: 5 },
      { id: 'q2', label: 'Q2', max_marks: 10 },
    ],
  });

  // Edit Student Modal
  const [editingEntry, setEditingEntry] = useState(null);
  const [editMarksMap, setEditMarksMap] = useState({});
  const [isSavingEntry, setIsSavingEntry] = useState(false);

  // Load faculty sessions on mount
  useEffect(() => {
    loadSessions();
  }, [employeeId, subjectCode]);

  // Load details whenever currentSessionId changes
  useEffect(() => {
    if (currentSessionId) {
      loadSessionDetails(currentSessionId);
    }
  }, [currentSessionId]);

  async function loadSessions() {
    setIsLoading(true);
    setErrorMsg('');
    try {
      const data = await getFacultySessions(employeeId, subjectCode);
      setSessions(data);
      if (data.length > 0) {
        // Default to newest or active session
        const active = data.find((s) => s.is_active) || data[0];
        setCurrentSessionId(active.id);
      } else {
        setCurrentSessionId(null);
        setCurrentSessionData(null);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load exam sessions');
    } finally {
      setIsLoading(false);
    }
  }

  async function loadSessionDetails(sessionId, silent = false) {
    if (!silent) setIsRefreshing(true);
    try {
      const data = await getSessionDetails(sessionId);
      setCurrentSessionData(data);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load session details');
    } finally {
      if (!silent) setIsRefreshing(false);
    }
  }

  // Handle Dynamic Question Builder in Modal
  function handleAddQuestion() {
    const nextIdx = newSessionForm.questions.length + 1;
    setNewSessionForm((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        { id: `q${nextIdx}`, label: `Q${nextIdx}`, max_marks: 5 },
      ],
    }));
  }

  function handleRemoveQuestion(idx) {
    if (newSessionForm.questions.length <= 1) {
      alert('At least one question is required.');
      return;
    }
    setNewSessionForm((prev) => ({
      ...prev,
      questions: prev.questions.filter((_, i) => i !== idx),
    }));
  }

  function handleQuestionChange(idx, field, value) {
    setNewSessionForm((prev) => {
      const updated = [...prev.questions];
      updated[idx] = { ...updated[idx], [field]: value };
      // Keep ID in sync with label
      if (field === 'label') {
        updated[idx].id = value.toLowerCase().replace(/[^a-z0-9]/g, '') || `q${idx + 1}`;
      }
      return { ...prev, questions: updated };
    });
  }

  function applyPreset(presetType) {
    if (presetType === 'class_test_5') {
      setNewSessionForm((prev) => ({
        ...prev,
        questions: [
          { id: 'q1a', label: 'Q1A', max_marks: 2 },
          { id: 'q1b', label: 'Q1B', max_marks: 2 },
          { id: 'q1c', label: 'Q1C', max_marks: 2 },
          { id: 'q1d', label: 'Q1D', max_marks: 2 },
          { id: 'q1e', label: 'Q1E', max_marks: 2 },
        ],
      }));
    } else if (presetType === 'sessional_30') {
      setNewSessionForm((prev) => ({
        ...prev,
        questions: [
          { id: 'q1', label: 'Q1', max_marks: 10 },
          { id: 'q2', label: 'Q2', max_marks: 10 },
          { id: 'q3', label: 'Q3', max_marks: 10 },
        ],
      }));
    }
  }

  async function handleCreateSessionSubmit(e) {
    e.preventDefault();
    setIsSubmittingSession(true);
    setErrorMsg('');

    try {
      const schema = newSessionForm.questions.map((q, idx) => ({
        id: q.id || `q${idx + 1}`,
        label: q.label || `Q${idx + 1}`,
        max_marks: parseFloat(q.max_marks) || 5,
      }));

      const res = await createExamSession({
        employeeId,
        subjectCode,
        branch: newSessionForm.branch,
        year: Number(newSessionForm.year),
        section: newSessionForm.section,
        examName: newSessionForm.examName,
        questionsSchema: schema,
      });

      if (res.success) {
        setSuccessMsg(res.message);
        setIsCreateModalOpen(false);
        await loadSessions();
        if (res.session?.id) {
          setCurrentSessionId(res.session.id);
        }
      }
    } catch (err) {
      alert(`Error creating session: ${err.message}`);
    } finally {
      setIsSubmittingSession(false);
    }
  }

  // Toggle active/closed session
  async function handleToggleSession() {
    if (!currentSessionId) return;
    try {
      const res = await toggleSessionActive(currentSessionId);
      if (res.success) {
        setSuccessMsg(res.message);
        loadSessionDetails(currentSessionId, true);
        loadSessions();
      }
    } catch (err) {
      alert(err.message);
    }
  }

  // Lock / Unlock All
  async function handleLockAll(lockState) {
    if (!currentSessionId) return;
    try {
      const res = await lockAllEntries(currentSessionId, lockState);
      if (res.success) {
        setSuccessMsg(res.message);
        loadSessionDetails(currentSessionId, true);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  // Toggle single entry lock
  async function handleToggleEntryLock(entryId) {
    if (!currentSessionId) return;
    try {
      await toggleEntryLock(currentSessionId, entryId);
      loadSessionDetails(currentSessionId, true);
    } catch (err) {
      alert(err.message);
    }
  }

  // Manual Edit Single Entry
  function handleOpenEdit(entry) {
    setEditingEntry(entry);
    setEditMarksMap(entry.question_marks || {});
  }

  async function handleSaveEditEntry(e) {
    e.preventDefault();
    if (!editingEntry || !currentSessionId) return;
    setIsSavingEntry(true);
    try {
      const res = await updateSingleEntryMarks(
        currentSessionId,
        editingEntry.id,
        editMarksMap,
        editingEntry.student_name
      );
      if (res.success) {
        setEditingEntry(null);
        loadSessionDetails(currentSessionId, true);
      }
    } catch (err) {
      alert(`Failed to save marks: ${err.message}`);
    } finally {
      setIsSavingEntry(false);
    }
  }

  // Delete current session
  async function handleDeleteSession() {
    if (!currentSessionId) return;
    if (!confirm('Are you sure you want to permanently delete this exam session and all its marks?')) return;
    try {
      await deleteExamSession(currentSessionId);
      setSuccessMsg('Session deleted.');
      loadSessions();
    } catch (err) {
      alert(err.message);
    }
  }

  const session = currentSessionData?.session;
  const entries = currentSessionData?.entries || [];
  const questions = session?.questions_schema || [];

  // Filter entries
  const filteredEntries = entries.filter((e) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (e.roll_number || '').toLowerCase().includes(q) ||
      (e.student_name || '').toLowerCase().includes(q)
    );
  });

  // Calculate statistics (entries contains ONLY students who submitted marks)
  const totalStudents = entries.length;
  const submittedCount = entries.length;
  const totalScoreSum = entries.reduce((acc, e) => acc + (parseFloat(e.total_marks) || 0), 0);
  const classAvg = submittedCount > 0 ? (totalScoreSum / submittedCount).toFixed(1) : '0.0';
  const highestMark = entries.reduce((max, e) => Math.max(max, parseFloat(e.total_marks) || 0), 0);

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a' }}>
      {/* Top Navigation Bar */}
      <header
        style={{
          background: 'linear-gradient(135deg, #1e3a8a 0%, #0f172a 100%)',
          color: '#ffffff',
          padding: '1rem 1.5rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '40px',
              height: '40px',
              borderRadius: '8px',
              background: 'rgba(255,255,255,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BookOpen size={22} color="#ffffff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, letterSpacing: '-0.3px' }}>
              Exam Marks Portal
            </h1>
            <div style={{ fontSize: '0.8rem', opacity: 0.85, marginTop: '0.15rem' }}>
              Faculty: <strong>{facultyName}</strong> &nbsp;|&nbsp; ID: <code>{employeeId}</code>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setDashboardMode(dashboardMode === 'exams' ? 'proctor' : 'exams')}
            className="btn btn-sm"
            style={{
              background: dashboardMode === 'proctor' ? '#f59e0b' : 'rgba(255,255,255,0.16)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.28)',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.85rem',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
            title="Switch between Exam Marks Manager and Proctor Diary Hub (CR Assignment & PDF Attendance Upload)"
          >
            <ClipboardList size={15} />
            {dashboardMode === 'proctor' ? 'Back to Exam Marks' : 'Proctor Diary Hub'}
          </button>

          <span
            style={{
              background: 'rgba(255,255,255,0.2)',
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              fontSize: '0.82rem',
              fontWeight: 700,
              letterSpacing: '0.5px',
            }}
          >
            SUBJECT: {subjectCode}
          </span>

          <a
            href={getExcelExportUrl(employeeId, subjectCode, currentSessionId)}
            download
            onClick={(e) => {
              if (session && isNonClassTest1(session.exam_name)) {
                e.preventDefault();
                openAppendModal(true);
              }
            }}
            className="btn btn-sm"
            style={{
              background: '#10b981',
              color: '#ffffff',
              border: 'none',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.85rem',
              borderRadius: '6px',
              textDecoration: 'none',
            }}
            title={
              session && isNonClassTest1(session.exam_name)
                ? 'Export marks (asks if you want to optionally append onto a previous Excel with 4-column gap)'
                : 'Download Excel marks sheet for the selected exam (submitted students only)'
            }
          >
            <FileSpreadsheet size={16} /> Download Excel (.xlsx)
          </a>

          <button
            type="button"
            onClick={() => openAppendModal(false)}
            className="btn btn-sm"
            style={{
              background: '#0284c7',
              color: '#ffffff',
              border: 'none',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.85rem',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
            title="Upload a previous exam Excel file and append another exam with a 4-column gap on the same worksheet"
          >
            <Upload size={15} /> Upload Excel &amp; Append Exam
          </button>

          <button
            type="button"
            onClick={() => {
              setAccountNewPass('');
              setIsAccountModalOpen(true);
            }}
            className="btn btn-sm btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.45rem 0.85rem',
              background: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              borderColor: 'rgba(255,255,255,0.25)',
            }}
            title="View/Update my Registered Email & Password"
          >
            <User size={15} /> My Account
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="btn btn-sm btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.45rem 0.85rem',
              background: 'rgba(255,255,255,0.1)',
              color: '#ffffff',
              borderColor: 'rgba(255,255,255,0.2)',
            }}
          >
            <LogOut size={15} /> Logout
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main style={{ maxWidth: '1400px', margin: '0 auto', padding: '1.5rem 1rem' }}>
        {/* Module Switcher Ribbon */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '1rem',
            background: '#ffffff',
            padding: '0.5rem',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            width: 'fit-content',
          }}
        >
          <button
            type="button"
            onClick={() => setDashboardMode('exams')}
            className="btn btn-sm"
            style={{
              background: dashboardMode === 'exams' ? '#1e3a8a' : 'transparent',
              color: dashboardMode === 'exams' ? '#ffffff' : '#475569',
              fontWeight: 700,
              border: 'none',
            }}
          >
            <BookOpen size={15} /> Exam Marks Manager
          </button>
          <button
            type="button"
            onClick={() => setDashboardMode('proctor')}
            className="btn btn-sm"
            style={{
              background: dashboardMode === 'proctor' ? '#4338ca' : 'transparent',
              color: dashboardMode === 'proctor' ? '#ffffff' : '#475569',
              fontWeight: 700,
              border: 'none',
            }}
          >
            <ClipboardList size={15} /> Proctor Diary Hub (Assign CR &amp; PDF Attendance)
          </button>
        </div>

        {dashboardMode === 'proctor' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <ProctorCrManager actorRole="faculty" actorId={employeeId} />
            <ProctorAttendanceUploader
              uploaderId={employeeId}
              uploaderRole="faculty"
              defaultSubjectCode={subjectCode}
              lockClassScope={false}
            />
          </div>
        ) : (
        <>
        {/* Alerts */}
        {errorMsg && (
          <div className="alert alert-danger" style={{ marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <AlertCircle size={18} /> {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="alert alert-success" style={{ marginBottom: '1rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <CheckCircle2 size={18} /> {successMsg}
          </div>
        )}

        {/* Action Header: Session Selector & Creator */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '12px',
            padding: '1.25rem',
            border: '1px solid #e2e8f0',
            marginBottom: '1.25rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '0.85rem', fontWeight: 700, color: '#475569' }}>
              Select Exam Session:
            </label>
            {sessions.length > 0 ? (
              <select
                className="select-field"
                value={currentSessionId || ''}
                onChange={(e) => setCurrentSessionId(Number(e.target.value))}
                style={{
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  padding: '0.5rem 0.85rem',
                  minWidth: '280px',
                  borderRadius: '8px',
                }}
              >
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.exam_name} ({s.branch} Y{s.year}-Sec{s.section}) — PIN: {s.classroom_pin} {s.is_active ? '● Active' : '○ Closed'}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-muted text-sm">No exam sessions created yet for this subject.</span>
            )}

            {currentSessionId && (
              <button
                type="button"
                onClick={() => loadSessionDetails(currentSessionId)}
                className="btn btn-secondary btn-sm"
                title="Refresh marks table"
                style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} /> Refresh
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsCreateModalOpen(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontWeight: 700,
              }}
            >
              <PlusCircle size={16} /> + Open New Exam Session
            </button>
          </div>
        </div>

        {/* Selected Session Details Banner */}
        {session ? (
          <div>
            {/* PIN & Control Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #eff6ff 0%, #e0f2fe 100%)',
                borderRadius: '12px',
                padding: '1.25rem 1.5rem',
                border: '1.5px solid #bfdbfe',
                marginBottom: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1.25rem',
              }}
            >
              {/* Classroom PIN Highlight */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div
                  style={{
                    background: '#1e3a8a',
                    color: '#ffffff',
                    padding: '0.75rem 1.25rem',
                    borderRadius: '10px',
                    textAlign: 'center',
                    boxShadow: '0 2px 4px rgba(30,58,138,0.3)',
                  }}
                >
                  <div style={{ fontSize: '0.68rem', fontWeight: 700, opacity: 0.85, letterSpacing: '0.5px' }}>
                    CLASSROOM PIN
                  </div>
                  <div
                    style={{
                      fontSize: '1.75rem',
                      fontWeight: 900,
                      letterSpacing: '3px',
                      fontFamily: 'monospace',
                    }}
                  >
                    {session.classroom_pin}
                  </div>
                </div>

                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                    {session.exam_name}
                  </h3>
                  <div style={{ fontSize: '0.82rem', color: '#475569', marginTop: '0.2rem' }}>
                    Target: <strong>{session.branch} - Year {session.year} (Section {session.section})</strong> &nbsp;|&nbsp;
                    Status: <span style={{ color: session.is_active ? '#16a34a' : '#dc2626', fontWeight: 700 }}>
                      {session.is_active ? '● Open for Submissions' : '○ Closed'}
                    </span>
                  </div>
                  <div className="text-xs text-muted" style={{ marginTop: '0.2rem' }}>
                    Share PIN <strong>{session.classroom_pin}</strong> with students on the classroom projector/whiteboard.
                  </div>
                </div>
              </div>

              {/* Session Controls */}
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={handleToggleSession}
                  className={`btn btn-sm ${session.is_active ? 'btn-secondary' : 'btn-primary'}`}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  {session.is_active ? <Lock size={14} /> : <Unlock size={14} />}
                  {session.is_active ? 'Close Session' : 'Re-Open Session'}
                </button>

                <button
                  type="button"
                  onClick={() => handleLockAll(true)}
                  className="btn btn-secondary btn-sm"
                  title="Lock all student entries so marks cannot be edited further"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Lock size={14} /> Lock All
                </button>

                <button
                  type="button"
                  onClick={() => handleLockAll(false)}
                  className="btn btn-secondary btn-sm"
                  title="Unlock all student entries"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Unlock size={14} /> Unlock All
                </button>

                <button
                  type="button"
                  onClick={handleDeleteSession}
                  className="btn btn-ghost btn-sm"
                  style={{ color: '#ef4444' }}
                  title="Delete Exam Session"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>

            {/* Optional Previous Exam Excel Prompt Banner (shown for any exam other than Class Test 1) */}
            {isNonClassTest1(session.exam_name) && (
              <div
                style={{
                  background: '#f0f9ff',
                  border: '1.5px solid #bae6fd',
                  borderRadius: '10px',
                  padding: '0.85rem 1.15rem',
                  marginBottom: '1.25rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: '1 1 320px' }}>
                  <FileSpreadsheet size={20} color="#0284c7" style={{ flexShrink: 0 }} />
                  <div style={{ fontSize: '0.84rem', color: '#0c4a6e', lineHeight: '1.4' }}>
                    <strong>Optional — Append to Previous Exam Excel?</strong> Since <strong>{session.exam_name}</strong> is not Class Test 1, you can upload your previous exam <code>.xlsx</code> file to leave a <strong>4-column gap</strong> and write <strong>{session.exam_name}</strong> marks on the same sheet.
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => openAppendModal(false)}
                    className="btn btn-sm"
                    style={{
                      background: '#0284c7',
                      color: '#ffffff',
                      border: 'none',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <Upload size={14} /> Upload Previous Excel (Optional)
                  </button>
                  <a
                    href={getExcelExportUrl(employeeId, subjectCode, currentSessionId)}
                    download
                    className="btn btn-secondary btn-sm"
                    style={{ fontWeight: 600, textDecoration: 'none' }}
                  >
                    Download {session.exam_name} Only (.xlsx)
                  </a>
                </div>
              </div>
            )}

            {/* Quick Stats Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                gap: '1rem',
                marginBottom: '1.25rem',
              }}
            >
              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>STUDENTS ENTERED</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a' }}>
                  {submittedCount} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: '#64748b' }}>Submitted</span>
                </div>
              </div>

              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>EXPORT SCOPE</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#16a34a', marginTop: '0.35rem' }}>
                  Submitted Students Only
                </div>
              </div>

              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>CLASS AVERAGE</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#2563eb' }}>
                  {classAvg}
                </div>
              </div>

              <div className="card" style={{ padding: '1rem' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b' }}>HIGHEST MARKS</div>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#7c3aed' }}>
                  {highestMark}
                </div>
              </div>
            </div>

            {/* Students Marks Table */}
            <div className="card">
              <div
                className="card-header"
                style={{
                  padding: '1rem 1.25rem',
                  borderBottom: '1px solid #e2e8f0',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <h4 style={{ margin: 0, fontWeight: 700, fontSize: '1.05rem', color: '#1e293b' }}>
                    Student Marks Register (Ascending Roll Number Order)
                  </h4>
                  <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                    Shows ONLY students who entered their marks, sorted in ascending Roll Number order.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <div className="search-wrapper" style={{ minWidth: '240px' }}>
                    <Search size={16} className="search-icon" />
                    <input
                      type="text"
                      className="input-field search-input"
                      placeholder="Filter by roll or name..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="table-responsive">
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                      <th style={{ width: '50px', textAlign: 'center' }}>#</th>
                      <th style={{ minWidth: '130px' }}>Roll Number</th>
                      <th style={{ minWidth: '180px' }}>Student Name</th>
                      {questions.map((q) => (
                        <th key={q.id} style={{ textAlign: 'center', minWidth: '90px' }}>
                          <div>{q.label}</div>
                          <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 500 }}>
                            Max: {q.max_marks}
                          </div>
                        </th>
                      ))}
                      <th style={{ textAlign: 'center', minWidth: '100px', background: '#eff6ff', color: '#1e3a8a' }}>
                        Total Marks
                      </th>
                      <th style={{ textAlign: 'center', width: '90px' }}>Status</th>
                      <th style={{ textAlign: 'right', width: '120px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredEntries.length > 0 ? (
                      filteredEntries.map((entry, idx) => {
                        const hasSubmitted = (entry.total_marks || 0) > 0;
                        return (
                          <tr key={entry.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.82rem' }}>
                              {idx + 1}
                            </td>
                            <td>
                              <span style={{ fontWeight: 800, fontFamily: 'monospace', color: '#0f172a' }}>
                                {entry.roll_number}
                              </span>
                            </td>
                            <td>
                              <span style={{ fontWeight: 600, color: '#334155' }}>
                                {entry.student_name}
                              </span>
                            </td>

                            {questions.map((q) => {
                              const val = entry.question_marks ? entry.question_marks[q.id] : undefined;
                              return (
                                <td key={q.id} style={{ textAlign: 'center', fontWeight: 600 }}>
                                  {val !== undefined && val !== null ? (
                                    <span style={{ color: val > 0 ? '#0f172a' : '#94a3b8' }}>
                                      {val}
                                    </span>
                                  ) : (
                                    <span style={{ color: '#cbd5e1' }}>—</span>
                                  )}
                                </td>
                              );
                            })}

                            <td
                              style={{
                                textAlign: 'center',
                                fontWeight: 800,
                                fontSize: '0.95rem',
                                color: hasSubmitted ? '#1e40af' : '#94a3b8',
                                background: '#f8fafc',
                              }}
                            >
                              {hasSubmitted ? entry.total_marks : '0.0'}
                            </td>

                            <td style={{ textAlign: 'center' }}>
                              {entry.is_locked ? (
                                <span className="badge badge-danger" style={{ fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}>
                                  <Lock size={10} style={{ marginRight: '2px' }} /> Locked
                                </span>
                              ) : hasSubmitted ? (
                                <span className="badge badge-success" style={{ fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}>
                                  Submitted
                                </span>
                              ) : (
                                <span className="badge badge-secondary" style={{ fontSize: '0.72rem', padding: '0.2rem 0.45rem' }}>
                                  Pending
                                </span>
                              )}
                            </td>

                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEdit(entry)}
                                  className="btn btn-ghost btn-sm"
                                  title="Edit student marks"
                                  style={{ padding: '0.25rem 0.5rem', color: '#2563eb' }}
                                >
                                  <Edit2 size={13} />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleToggleEntryLock(entry.id)}
                                  className="btn btn-ghost btn-sm"
                                  title={entry.is_locked ? 'Unlock entry' : 'Lock entry'}
                                  style={{ padding: '0.25rem 0.5rem', color: entry.is_locked ? '#16a34a' : '#64748b' }}
                                >
                                  {entry.is_locked ? <Unlock size={13} /> : <Lock size={13} />}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td
                          colSpan={questions.length + 5}
                          style={{ textAlign: 'center', padding: '3rem 1rem', color: '#64748b' }}
                        >
                          <Users size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.4 }} />
                          <div style={{ fontWeight: 700 }}>No students have entered their marks yet</div>
                          <p style={{ fontSize: '0.82rem', margin: '0.25rem 0 0' }}>
                            Only students who log in with PIN <strong>{session.classroom_pin}</strong> and submit their marks will appear here in ascending Roll Number order.
                          </p>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* Empty State when no session selected */
          <div
            className="card"
            style={{ textAlign: 'center', padding: '4rem 1.5rem', borderRadius: '16px' }}
          >
            <BookOpen size={48} style={{ color: '#94a3b8', margin: '0 auto 1rem', opacity: 0.6 }} />
            <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#1e293b' }}>
              No Exam Session Open Yet
            </h3>
            <p style={{ color: '#64748b', maxWidth: '480px', margin: '0.5rem auto 1.5rem' }}>
              Create an exam session for Subject <strong>{subjectCode}</strong> to generate a 4-digit PIN
              so students can submit their marks directly into this live register.
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsCreateModalOpen(true)}
              style={{ fontWeight: 700, padding: '0.75rem 1.5rem' }}
            >
              <PlusCircle size={18} /> Open First Exam Session
            </button>
          </div>
        )}
        </>
        )}
      </main>

      {/* MODAL: CREATE EXAM SESSION */}
      {isCreateModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '640px' }}>
            <div className="flex-between" style={{ marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <BookOpen size={20} className="text-primary" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Create New Exam Session</h3>
              </div>
              <button type="button" className="btn-icon" onClick={() => setIsCreateModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSessionSubmit}>
              <div className="review-grid" style={{ marginBottom: '1rem' }}>
                <div className="form-group">
                  <label className="input-label">Subject Code *</label>
                  <input
                    type="text"
                    className="input-field font-mono"
                    value={subjectCode}
                    disabled
                    style={{ background: '#f1f5f9', fontWeight: 700 }}
                  />
                </div>

                <div className="form-group">
                  <label className="input-label">Exam Name / Type *</label>
                  <input
                    type="text"
                    className="input-field"
                    placeholder="e.g. Class Test 1, Sessional 1"
                    value={newSessionForm.examName}
                    onChange={(e) => setNewSessionForm({ ...newSessionForm, examName: e.target.value })}
                    required
                  />
                  {isNonClassTest1(newSessionForm.examName) && (
                    <span
                      style={{
                        display: 'block',
                        marginTop: '0.35rem',
                        fontSize: '0.76rem',
                        color: '#0369a1',
                        background: '#f0f9ff',
                        border: '1px solid #bae6fd',
                        padding: '0.35rem 0.55rem',
                        borderRadius: '6px',
                      }}
                    >
                      Optional: Since this is not Class Test 1, you will be asked when exporting whether to upload your previous exam Excel sheet and append these marks after a 4-column gap.
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem', marginBottom: '1.25rem' }}>
                <div className="form-group">
                  <label className="input-label">Branch *</label>
                  <select
                    className="select-field"
                    value={newSessionForm.branch}
                    onChange={(e) => setNewSessionForm({ ...newSessionForm, branch: e.target.value })}
                  >
                    <option value="ECE">ECE</option>
                    <option value="CSE">CSE</option>
                    <option value="IT">IT</option>
                    <option value="MECH">MECH</option>
                    <option value="CIVIL">CIVIL</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="input-label">Year *</label>
                  <select
                    className="select-field"
                    value={newSessionForm.year}
                    onChange={(e) => setNewSessionForm({ ...newSessionForm, year: Number(e.target.value) })}
                  >
                    <option value={1}>1st Year</option>
                    <option value={2}>2nd Year</option>
                    <option value={3}>3rd Year</option>
                    <option value={4}>4th Year</option>
                  </select>
                </div>

                <div className="form-group">
                  <label className="input-label">Section *</label>
                  <select
                    className="select-field"
                    value={newSessionForm.section}
                    onChange={(e) => setNewSessionForm({ ...newSessionForm, section: e.target.value })}
                  >
                    <option value="A">Section A</option>
                    <option value="B">Section B</option>
                    <option value="C">Section C</option>
                    <option value="D">Section D</option>
                  </select>
                </div>
              </div>

              {/* Dynamic Questions Builder */}
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label className="input-label" style={{ margin: 0 }}>
                    Question Schema & Maximum Marks *
                  </label>
                  <div style={{ display: 'flex', gap: '0.35rem' }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => applyPreset('class_test_5')}
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                    >
                      5-Question Preset (Q1A-E)
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => applyPreset('sessional_30')}
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                    >
                      30M Sessional (Q1-3)
                    </button>
                  </div>
                </div>

                <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingRight: '4px' }}>
                  {newSessionForm.questions.map((q, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        gap: '0.5rem',
                        alignItems: 'center',
                        background: '#f8fafc',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid #e2e8f0',
                      }}
                    >
                      <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8', width: '24px' }}>
                        #{idx + 1}
                      </span>
                      <input
                        type="text"
                        className="input-field"
                        placeholder="Label (e.g. Q1A)"
                        value={q.label}
                        onChange={(e) => handleQuestionChange(idx, 'label', e.target.value)}
                        style={{ flex: 2, padding: '0.4rem 0.6rem', fontSize: '0.85rem' }}
                        required
                      />
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flex: 1.5 }}>
                        <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Max:</span>
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          className="input-field"
                          placeholder="5"
                          value={q.max_marks}
                          onChange={(e) => handleQuestionChange(idx, 'max_marks', e.target.value)}
                          style={{ padding: '0.4rem 0.6rem', fontSize: '0.85rem', textAlign: 'center' }}
                          required
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveQuestion(idx)}
                        className="btn btn-ghost btn-sm"
                        style={{ color: '#ef4444', padding: '0.25rem' }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="btn btn-secondary btn-sm"
                  style={{ marginTop: '0.65rem', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                >
                  <PlusCircle size={14} /> + Add Another Question
                </button>
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsCreateModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingSession}
                  className="btn btn-primary"
                  style={{ fontWeight: 700 }}
                >
                  {isSubmittingSession ? 'Generating Session...' : 'Generate 4-Digit PIN & Open Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT STUDENT MARKS */}
      {editingEntry && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '480px' }}>
            <div className="flex-between" style={{ marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>
                Edit Marks: {editingEntry.roll_number}
              </h3>
              <button type="button" className="btn-icon" onClick={() => setEditingEntry(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveEditEntry}>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label">Student Name</label>
                <input
                  type="text"
                  className="input-field"
                  value={editingEntry.student_name}
                  onChange={(e) => setEditingEntry({ ...editingEntry, student_name: e.target.value })}
                  required
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', marginBottom: '1.25rem' }}>
                {questions.map((q) => {
                  const val = editMarksMap[q.id] !== undefined ? editMarksMap[q.id] : 0;
                  return (
                    <div
                      key={q.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.5rem 0.75rem',
                        background: '#f8fafc',
                        borderRadius: '8px',
                      }}
                    >
                      <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                        {q.label} (Max {q.max_marks})
                      </span>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max={q.max_marks}
                        value={val}
                        onChange={(e) =>
                          setEditMarksMap({ ...editMarksMap, [q.id]: parseFloat(e.target.value) || 0 })
                        }
                        style={{
                          width: '80px',
                          padding: '0.4rem',
                          textAlign: 'center',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          fontWeight: 700,
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingEntry(null)}>
                  Cancel
                </button>
                <button type="submit" disabled={isSavingEntry} className="btn btn-primary">
                  {isSavingEntry ? 'Saving...' : 'Save Override'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MY FACULTY ACCOUNT (EMAIL & PRIVATE PASSWORD) */}
      {isAccountModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="flex-between" style={{ marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <User size={20} className="text-primary" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0 }}>
                  My Faculty Account ({employeeId})
                </h3>
              </div>
              <button type="button" className="btn-icon" onClick={() => setIsAccountModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanRel = accountRelPhone.replace(/\D/g, '');
                if (cleanRel && cleanRel.length !== 10) {
                  alert('Closest relative phone number must be strictly 10 digits.');
                  return;
                }
                if (accountNewPass && accountNewPass.trim().length < 6) {
                  alert('New password must be at least 6 characters.');
                  return;
                }
                setAccountSaving(true);
                try {
                  const res = await fetch('/api/auth/update-account', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      roll_number: employeeId,
                      email: accountEmail.trim(),
                      password: accountNewPass.trim() ? accountNewPass.trim() : undefined,
                      relative_phone: !hasRecoveryPhone && cleanRel ? cleanRel : undefined,
                      role: 'faculty',
                    }),
                  });
                  const d = await res.json();
                  if (!res.ok || !d.success) {
                    throw new Error(d.detail || d.error || 'Failed to update account.');
                  }
                  if (accountNewPass.trim()) {
                    setAccountPass(accountNewPass.trim());
                    setAccountNewPass('');
                  }
                  if (!hasRecoveryPhone && cleanRel.length === 10) {
                    setHasRecoveryPhone(true);
                    setAccountRelPhone('');
                  }
                  setSuccessMsg('Faculty account & security settings saved.');
                  setIsAccountModalOpen(false);
                } catch (err) {
                  alert(err.message);
                } finally {
                  setAccountSaving(false);
                }
              }}
            >
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label">
                  <Mail size={14} /> Contact Email (Optional)
                </label>
                <input
                  type="email"
                  className="input-field font-mono"
                  placeholder="Optional contact email"
                  value={accountEmail}
                  onChange={(e) => setAccountEmail(e.target.value)}
                />
              </div>

              {hasRecoveryPhone ? (
                <div
                  style={{
                    marginBottom: '1rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: '8px',
                    background: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.78rem',
                    color: '#334155',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.45rem',
                  }}
                >
                  <Lock size={15} style={{ color: '#047857', flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong>Closest Relative Recovery Number: Locked &amp; Hidden</strong>
                    <div style={{ color: '#64748b', marginTop: '0.15rem' }}>
                      Encrypted offline recovery is active. Nobody (not Admin, Sub-Admin, or yourself) can view or retrieve this 10-digit number.
                    </div>
                  </div>
                </div>
              ) : (
                <ClosestRelativePhoneField
                  value={accountRelPhone}
                  onChange={setAccountRelPhone}
                  required={false}
                  id="examDashSetRelativePhone"
                  label="Set Closest Relative Phone Number (One-Time Lock, 10 Digits)"
                />
              )}

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label">
                  <Key size={14} /> Current Password (Visible Only to You)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showMyPass ? 'text' : 'password'}
                    className="input-field font-mono"
                    value={accountPass || '••••••••'}
                    readOnly
                    style={{ background: '#f8fafc', paddingRight: '2.5rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowMyPass(!showMyPass)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: '#64748b',
                    }}
                    title={showMyPass ? 'Hide password' : 'Show password'}
                  >
                    {showMyPass ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="input-label">New Password (Optional)</label>
                <input
                  type="password"
                  minLength={6}
                  className="input-field"
                  placeholder="Leave blank to keep current password"
                  value={accountNewPass}
                  onChange={(e) => setAccountNewPass(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsAccountModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" disabled={accountSaving} className="btn btn-primary">
                  {accountSaving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* MODAL: UPLOAD PREVIOUS EXAM EXCEL & APPEND EXAM (WITH 4-COLUMN GAP) */}
      {isAppendModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content" style={{ maxWidth: '540px' }}>
            <div className="flex-between" style={{ marginBottom: '1.15rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FileSpreadsheet size={20} color="#0284c7" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0 }}>
                  {appendPromptFromDownload && session
                    ? `Append ${session.exam_name} to Previous Excel? (Optional)`
                    : 'Upload Existing Excel & Append Exam'}
                </h3>
              </div>
              <button type="button" className="btn-icon" onClick={() => setIsAppendModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '8px',
                padding: '0.85rem',
                marginBottom: '1.15rem',
                fontSize: '0.82rem',
                color: '#1e3a8a',
                lineHeight: '1.45',
              }}
            >
              {appendPromptFromDownload && session ? (
                <>
                  <strong>Optional Step:</strong> Upload your previous exam&apos;s <code>.xlsx</code> sheet below to keep its existing marks, leave a <strong>gap of 4 empty columns</strong>, and write <strong>{session.exam_name}</strong> beside it on the same sheet — or click <strong>Skip &amp; Download This Exam Only</strong>.
                </>
              ) : (
                <>
                  Upload your previous exam&apos;s <code>.xlsx</code> file. The portal will preserve all existing exam marks on the <strong>same worksheet</strong>, leave a <strong>gap of 4 empty columns</strong> after the previous exam, and append the selected exam&apos;s marks starting from the 5th column (sorted in ascending Roll Number order).
                </>
              )}
            </div>

            {appendErrorMsg && (
              <div className="alert alert-danger" style={{ marginBottom: '1rem', fontSize: '0.84rem' }}>
                <AlertCircle size={16} /> <span>{appendErrorMsg}</span>
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAppendErrorMsg('');
                if (!appendExcelFile) {
                  setAppendErrorMsg('Please select your existing .xlsx Excel file.');
                  return;
                }
                if (appendSessionIds.length === 0) {
                  setAppendErrorMsg('Please select at least one exam session to append.');
                  return;
                }
                setIsAppendingExcel(true);
                try {
                  const { blob, filename } = await appendExamToUploadedExcel({
                    file: appendExcelFile,
                    employeeId,
                    subjectCode,
                    sessionIds: appendSessionIds,
                  });
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = filename;
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  window.URL.revokeObjectURL(url);
                  setSuccessMsg(`Updated Excel "${filename}" generated with 4-column gap!`);
                  setIsAppendModalOpen(false);
                } catch (err) {
                  setAppendErrorMsg(err.message || 'Failed to merge Excel.');
                } finally {
                  setIsAppendingExcel(false);
                }
              }}
            >
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label">1. Select Previous Exam Excel (.xlsx) *</label>
                <input
                  type="file"
                  accept=".xlsx"
                  className="input-field"
                  onChange={(e) => setAppendExcelFile(e.target.files?.[0] || null)}
                  required
                />
              </div>

              <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                <label className="input-label">2. Select Exam Session(s) to Append (After 4-Column Gap) *</label>
                <div
                  style={{
                    maxHeight: '170px',
                    overflowY: 'auto',
                    border: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '0.5rem',
                    background: '#f8fafc',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.4rem',
                  }}
                >
                  {sessions.map((s) => {
                    const checked = appendSessionIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.55rem',
                          padding: '0.45rem 0.6rem',
                          borderRadius: '6px',
                          background: checked ? '#e0f2fe' : '#ffffff',
                          border: `1px solid ${checked ? '#7dd3fc' : '#e2e8f0'}`,
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setAppendSessionIds((prev) => [...prev, s.id]);
                            } else {
                              setAppendSessionIds((prev) => prev.filter((id) => id !== s.id));
                            }
                          }}
                        />
                        <span style={{ fontWeight: 700, color: '#0f172a' }}>{s.exam_name}</span>
                        <span style={{ color: '#64748b', fontSize: '0.78rem' }}>
                          ({s.branch}-{s.year}{s.section}) • {s.total_students || 0} student(s) entered
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                  {currentSessionId && (
                    <a
                      href={getExcelExportUrl(employeeId, subjectCode, currentSessionId)}
                      download
                      onClick={() => setIsAppendModalOpen(false)}
                      style={{ fontSize: '0.8rem', color: '#0f172a', fontWeight: 700, textDecoration: 'underline' }}
                    >
                      Skip Upload — Download {session?.exam_name || 'This Exam'} Only (.xlsx)
                    </a>
                  )}
                  <a
                    href={getExcelExportUrl(employeeId, subjectCode)}
                    download
                    onClick={() => setIsAppendModalOpen(false)}
                    style={{ fontSize: '0.76rem', color: '#047857', fontWeight: 600, textDecoration: 'underline' }}
                  >
                    Or download all exams combined directly
                  </a>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setIsAppendModalOpen(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAppendingExcel}
                    className="btn btn-primary"
                    style={{ background: '#0284c7', fontWeight: 700 }}
                  >
                    {isAppendingExcel ? 'Merging...' : 'Append with 4-Col Gap & Download'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
