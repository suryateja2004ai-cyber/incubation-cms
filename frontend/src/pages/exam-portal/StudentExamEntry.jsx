// frontend/src/pages/exam-portal/StudentExamEntry.jsx
// Student Single-Row Marks Entry Screen

import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  AlertCircle,
  Lock,
  ArrowLeft,
  Save,
  BookOpen,
  User,
  Hash,
  Clock,
  ShieldCheck,
  ClipboardList,
  Upload,
} from 'lucide-react';
import { studentSubmitMarks } from './examApi';
import StudentProctorDiaryView from './StudentProctorDiaryView';
import ProctorAttendanceUploader from './ProctorAttendanceUploader';

export default function StudentExamEntry({ session, initialEntry, onExit }) {
  const [marks, setMarks] = useState(initialEntry?.question_marks || {});
  const [isLocked, setIsLocked] = useState(Boolean(initialEntry?.is_locked));
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [activeTab, setActiveTab] = useState('marks'); // 'marks' | 'diary' | 'upload'
  const isCr = Boolean(initialEntry?.is_cr);

  const questions = session?.questions_schema || [];

  // Compute live total
  const totalMarks = Object.values(marks).reduce((acc, val) => {
    const num = parseFloat(val);
    return acc + (isNaN(num) ? 0 : num);
  }, 0);

  // Compute max possible total
  const maxTotal = questions.reduce((acc, q) => acc + (parseFloat(q.max_marks) || 0), 0);

  function handleMarkChange(qid, value, maxAllowed) {
    if (isLocked) return;
    setErrorMsg('');
    setSuccessMsg('');

    // Allow empty string for backspacing
    if (value === '') {
      setMarks((prev) => ({ ...prev, [qid]: '' }));
      return;
    }

    const num = parseFloat(value);
    if (isNaN(num)) return;

    if (num < 0) {
      setErrorMsg(`Marks for ${qid.toUpperCase()} cannot be negative.`);
      return;
    }

    if (num > maxAllowed) {
      setErrorMsg(`Marks for ${qid.toUpperCase()} cannot exceed max marks of ${maxAllowed}.`);
      setMarks((prev) => ({ ...prev, [qid]: maxAllowed }));
      return;
    }

    setMarks((prev) => ({ ...prev, [qid]: num }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (isLocked) return;

    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      // Validate all marks
      const payloadMarks = {};
      for (const q of questions) {
        const val = marks[q.id];
        const num = parseFloat(val);
        const finalVal = isNaN(num) ? 0 : num;
        if (finalVal > q.max_marks) {
          throw new Error(`Marks for ${q.label || q.id} cannot exceed ${q.max_marks}.`);
        }
        payloadMarks[q.id] = finalVal;
      }

      const res = await studentSubmitMarks({
        sessionId: session.id,
        rollNumber: initialEntry.roll_number,
        classroomPin: session.classroom_pin,
        questionMarks: payloadMarks,
        studentName: initialEntry.student_name,
      });

      if (res.success) {
        setSuccessMsg('Your marks have been successfully saved into the official exam register!');
        if (res.student_entry?.is_locked) {
          setIsLocked(true);
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to submit marks.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
        padding: '2rem 1rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        className="card"
        style={{
          width: '100%',
          maxWidth: activeTab === 'marks' ? '680px' : '1160px',
          boxShadow: 'var(--shadow-xl)',
          borderRadius: 'var(--radius-xl)',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
          background: '#ffffff',
          transition: 'max-width 0.2s ease',
        }}
      >
        {/* Header Banner */}
        <div
          style={{
            background: 'linear-gradient(135deg, #1e3a8a 0%, #1e1b4b 100%)',
            padding: '2rem',
            color: '#ffffff',
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={onExit}
            style={{
              position: 'absolute',
              top: '1.25rem',
              left: '1.25rem',
              background: 'rgba(255, 255, 255, 0.15)',
              border: 'none',
              borderRadius: '8px',
              padding: '0.45rem 0.85rem',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <ArrowLeft size={14} /> Exit Portal
          </button>

          <div style={{ textAlign: 'center', marginTop: '0.5rem' }}>
            <span
              style={{
                display: 'inline-block',
                background: 'rgba(255, 255, 255, 0.2)',
                padding: '0.2rem 0.75rem',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: 700,
                letterSpacing: '0.5px',
                marginBottom: '0.5rem',
              }}
            >
              EXAM MARKS ENTRY PORTAL
            </span>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 800, margin: '0.25rem 0' }}>
              {session.exam_name}
            </h2>
            <p style={{ fontSize: '0.88rem', opacity: 0.9, margin: 0 }}>
              Subject: <strong>{session.subject_code}</strong> &nbsp;|&nbsp; Class: {session.branch} Year {session.year} Sec {session.section}
            </p>
          </div>
        </div>

        {/* Student Profile Ribbon */}
        <div
          style={{
            background: '#f1f5f9',
            padding: '1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>STUDENT IDENTIFIER</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
              {initialEntry.roll_number}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>NAME</div>
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#1e293b' }}>
              {initialEntry.student_name}
            </div>
          </div>

          <div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 700,
                background: isLocked ? '#fef2f2' : '#ecfdf5',
                color: isLocked ? '#991b1b' : '#065f46',
                border: `1px solid ${isLocked ? '#fecaca' : '#a7f3d0'}`,
              }}
            >
              {isLocked ? <Lock size={12} /> : <CheckCircle2 size={12} />}
              {isLocked ? 'Locked by Faculty' : 'Active for Entry'}
            </span>
          </div>
        </div>

        {/* Portal Section Tabs */}
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            padding: '0.75rem 1.5rem',
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('marks')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.84rem',
              fontWeight: activeTab === 'marks' ? 700 : 500,
              background: activeTab === 'marks' ? '#1e3a8a' : '#f1f5f9',
              color: activeTab === 'marks' ? '#ffffff' : '#475569',
            }}
          >
            <BookOpen size={15} /> Exam Marks Entry
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('diary')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.84rem',
              fontWeight: activeTab === 'diary' ? 700 : 500,
              background: activeTab === 'diary' ? '#4338ca' : '#f1f5f9',
              color: activeTab === 'diary' ? '#ffffff' : '#475569',
            }}
          >
            <ClipboardList size={15} /> My Proctor Diary
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              fontSize: '0.84rem',
              fontWeight: activeTab === 'upload' ? 700 : 500,
              background: activeTab === 'upload' ? '#047857' : '#ecfdf5',
              color: activeTab === 'upload' ? '#ffffff' : '#065f46',
            }}
          >
            <Upload size={15} /> Upload Attendance PDF
          </button>
        </div>

        {/* Form Body */}
        {activeTab === 'marks' ? (
        <div style={{ padding: '1.75rem' }}>
          {errorMsg && (
            <div
              className="alert alert-danger"
              style={{
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#991b1b',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
              }}
            >
              <AlertCircle size={18} />
              <span style={{ fontSize: '0.85rem' }}>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div
              className="alert alert-success"
              style={{
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: '#ecfdf5',
                border: '1px solid #a7f3d0',
                color: '#065f46',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
              }}
            >
              <CheckCircle2 size={18} />
              <span style={{ fontSize: '0.85rem' }}>{successMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit}>
            <div style={{ marginBottom: '1.5rem' }}>
              <div
                style={{
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: '#475569',
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  marginBottom: '0.75rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>Question-Wise Marks Entry</span>
                <span style={{ color: '#0284c7' }}>
                  {questions.length} Question{questions.length !== 1 ? 's' : ''}
                </span>
              </div>

              {/* Question Row Grid */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {questions.map((q, idx) => {
                  const val = marks[q.id] !== undefined ? marks[q.id] : '';
                  const maxM = parseFloat(q.max_marks) || 0;
                  const isOver = parseFloat(val) > maxM;

                  return (
                    <div
                      key={q.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.85rem 1rem',
                        borderRadius: '10px',
                        background: '#f8fafc',
                        border: isOver ? '1.5px solid #ef4444' : '1px solid #e2e8f0',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: '#1e293b', fontSize: '0.95rem' }}>
                          {q.label || `Question ${idx + 1}`}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          Maximum Marks: <strong style={{ color: '#0284c7' }}>{maxM}</strong>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max={maxM}
                          disabled={isLocked || isLoading}
                          value={val}
                          onChange={(e) => handleMarkChange(q.id, e.target.value, maxM)}
                          placeholder="0"
                          style={{
                            width: '90px',
                            padding: '0.6rem 0.75rem',
                            fontSize: '1.1rem',
                            fontWeight: 700,
                            textAlign: 'center',
                            borderRadius: '8px',
                            border: isOver ? '2px solid #ef4444' : '1.5px solid #cbd5e1',
                            background: isLocked ? '#f1f5f9' : '#ffffff',
                            color: isOver ? '#b91c1c' : '#0f172a',
                          }}
                        />
                        <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: 600 }}>
                          / {maxM}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Total Marks Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
                padding: '1.25rem 1.5rem',
                borderRadius: '12px',
                border: '1.5px solid #bfdbfe',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1.5rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.8rem', color: '#1e40af', fontWeight: 700 }}>
                  AUTO-CALCULATED TOTAL
                </div>
                <div style={{ fontSize: '0.8rem', color: '#3b82f6', marginTop: '0.1rem' }}>
                  Sum of all questions in this session
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span
                  style={{
                    fontSize: '1.8rem',
                    fontWeight: 900,
                    color: '#1e3a8a',
                  }}
                >
                  {totalMarks.toFixed(1)}
                </span>
                <span style={{ fontSize: '1rem', color: '#64748b', fontWeight: 700 }}>
                  {' '}/ {maxTotal.toFixed(1)}
                </span>
              </div>
            </div>

            {/* Action Buttons */}
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <button
                type="submit"
                disabled={isLocked || isLoading}
                className="btn btn-primary"
                style={{
                  flex: 1,
                  padding: '0.85rem',
                  fontSize: '0.95rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  background: isLocked ? '#94a3b8' : 'var(--primary)',
                  cursor: isLocked ? 'not-allowed' : 'pointer',
                }}
              >
                {isLoading ? (
                  'Saving Marks...'
                ) : isLocked ? (
                  <>
                    <Lock size={16} /> Submission Locked
                  </>
                ) : (
                  <>
                    <Save size={16} /> Save & Submit My Marks
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
        ) : activeTab === 'diary' ? (
          <div style={{ padding: '1.5rem' }}>
            <StudentProctorDiaryView rollNumber={initialEntry.roll_number} />
          </div>
        ) : (
          <div style={{ padding: '1.5rem' }}>
            <ProctorAttendanceUploader
              uploaderId={initialEntry.roll_number}
              uploaderRole="student"
              defaultBranch={initialEntry.branch || session.branch}
              defaultYear={initialEntry.year || session.year}
              defaultSection={initialEntry.section || session.section}
              defaultSubjectCode={session.subject_code}
              lockClassScope={true}
              onPublished={() => setActiveTab('diary')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
