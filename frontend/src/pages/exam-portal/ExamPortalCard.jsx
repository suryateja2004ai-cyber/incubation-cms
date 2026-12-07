// frontend/src/pages/exam-portal/ExamPortalCard.jsx
// Standalone Exam Marks Portal Card for the Dual-Card Landing Page

import React, { useState, useEffect } from 'react';
import {
  BookOpen,
  GraduationCap,
  Users,
  Key,
  Hash,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  User,
  Mail,
  X,
  Lock,
  RefreshCw,
  ClipboardList,
} from 'lucide-react';
import { facultyLogin, studentVerifySession, studentProctorLogin } from './examApi';
import FacultyOfflineRecoveryForm from '../../components/common/FacultyOfflineRecoveryForm';

const STORAGE_KEY_FACULTY_REMEMBER = 'exam_faculty_remembered';

export default function ExamPortalCard({ onFacultySuccess, onStudentSuccess, onProctorSuccess }) {
  const [activePortal, setActivePortal] = useState('faculty'); // 'faculty' | 'student' | 'proctor'

  // Faculty form states
  const [facultyEmpId, setFacultyEmpId] = useState('');
  const [facultySubject, setFacultySubject] = useState('');
  const [facultyPass, setFacultyPass] = useState('');
  const [facultyRemember, setFacultyRemember] = useState(false);
  const [showFacultyPass, setShowFacultyPass] = useState(false);

  // Faculty Offline Password Recovery Modal states
  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const [otpEmpId, setOtpEmpId] = useState('');

  // Student form states
  const [studentRoll, setStudentRoll] = useState('');
  const [classroomPin, setClassroomPin] = useState('');
  const [studentPass, setStudentPass] = useState('');
  const [guestName, setGuestName] = useState('');
  const [needsGuestName, setNeedsGuestName] = useState(false);
  const [showStudentPass, setShowStudentPass] = useState(false);

  // Proctor Diary direct student login states
  const [proctorRoll, setProctorRoll] = useState('');
  const [proctorPass, setProctorPass] = useState('');
  const [showProctorPass, setShowProctorPass] = useState(false);

  // Status states
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Load remembered faculty credentials
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_FACULTY_REMEMBER);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.employeeId) setFacultyEmpId(parsed.employeeId);
        if (parsed.subjectCode) setFacultySubject(parsed.subjectCode);
        setFacultyRemember(true);
      }
    } catch (_) {}
  }, []);

  async function handleFacultySubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const res = await facultyLogin({
        employeeId: facultyEmpId.trim(),
        password: facultyPass.trim(),
        subjectCode: facultySubject.trim().toUpperCase(),
      });

      if (facultyRemember) {
        localStorage.setItem(
          STORAGE_KEY_FACULTY_REMEMBER,
          JSON.stringify({
            employeeId: facultyEmpId.trim(),
            subjectCode: facultySubject.trim().toUpperCase(),
          })
        );
      } else {
        localStorage.removeItem(STORAGE_KEY_FACULTY_REMEMBER);
      }

      onFacultySuccess({
        employeeId: res.employee_id,
        subjectCode: res.subject_code,
        facultyName: res.faculty_name,
        facultyEmail: res.faculty_email || '',
        facultyDepartment: res.faculty_department || '',
        facultyPassword: facultyPass.trim(),
        hasRecoveryRelativePhone: Boolean(res.has_recovery_relative_phone),
      });
    } catch (err) {
      setErrorMsg(err.message || 'Faculty login failed. Check credentials.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleStudentSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const res = await studentVerifySession({
        rollNumber: studentRoll.trim().toUpperCase(),
        classroomPin: classroomPin.trim(),
        password: studentPass.trim() || undefined,
        guestName: guestName.trim() || undefined,
      });

      if (res.needs_guest_name) {
        setNeedsGuestName(true);
        setErrorMsg(res.message);
        setIsLoading(false);
        return;
      }

      if (res.success) {
        onStudentSuccess({
          session: res.session,
          studentEntry: res.student_entry,
        });
      }
    } catch (err) {
      setErrorMsg(err.message || 'Verification failed. Please check your PIN.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleProctorSubmit(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const res = await studentProctorLogin({
        rollNumber: proctorRoll.trim().toUpperCase(),
        password: proctorPass,
      });
      if (res.success && res.student) {
        onProctorSuccess?.(res.student);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Unable to sign in to Proctor Diary Hub.');
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div
      className="card"
      style={{
        width: '100%',
        maxWidth: '460px',
        boxShadow: 'var(--shadow-xl)',
        borderRadius: 'var(--radius-xl)',
        overflow: 'hidden',
        border: '1px solid #cbd5e1',
        background: '#ffffff',
      }}
    >
      {/* Banner */}
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          padding: '2.5rem 2rem 2rem',
          textAlign: 'center',
          color: '#ffffff',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem',
            background: 'rgba(255, 255, 255, 0.15)',
            borderRadius: '16px',
            filter: 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.25))',
          }}
        >
          <BookOpen size={36} color="#ffffff" />
        </div>
        <h2 style={{ fontSize: '1.45rem', fontWeight: 800, letterSpacing: '-0.5px', margin: 0 }}>
          Exam Marks Portal
        </h2>
        <p style={{ fontSize: '0.85rem', opacity: 0.85, marginTop: '0.25rem' }}>
          Continuous Evaluation & Marks Register
        </p>
      </div>

      {/* Card Body */}
      <div className="card-body" style={{ padding: '2rem' }}>
        {/* Portal Switcher */}
        <div
          style={{
            display: 'flex',
            backgroundColor: '#f1f5f9',
            borderRadius: '10px',
            padding: '4px',
            marginBottom: '1.5rem',
            border: '1px solid #e2e8f0',
            gap: '4px',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setActivePortal('faculty');
              setErrorMsg('');
            }}
            style={{
              flex: 1,
              padding: '0.55rem 0.4rem',
              border: 'none',
              borderRadius: '8px',
              fontSize: '0.82rem',
              fontWeight: activePortal === 'faculty' ? 700 : 500,
              backgroundColor: activePortal === 'faculty' ? '#ffffff' : 'transparent',
              color: activePortal === 'faculty' ? '#1e3a8a' : '#64748b',
              boxShadow: activePortal === 'faculty' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.35rem',
              transition: 'all 0.15s ease',
            }}
          >
            <GraduationCap size={15} /> Faculty Login
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePortal('student');
              setErrorMsg('');
            }}
            style={{
              flex: 1,
              padding: '0.55rem 0.35rem',
              border: 'none',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activePortal === 'student' ? 700 : 500,
              backgroundColor: activePortal === 'student' ? '#ffffff' : 'transparent',
              color: activePortal === 'student' ? '#047857' : '#64748b',
              boxShadow: activePortal === 'student' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
              transition: 'all 0.15s ease',
            }}
          >
            <Users size={14} /> Student PIN
          </button>

          <button
            type="button"
            onClick={() => {
              setActivePortal('proctor');
              setErrorMsg('');
            }}
            style={{
              flex: 1,
              padding: '0.55rem 0.35rem',
              border: 'none',
              borderRadius: '8px',
              fontSize: '0.78rem',
              fontWeight: activePortal === 'proctor' ? 700 : 500,
              backgroundColor: activePortal === 'proctor' ? '#ffffff' : 'transparent',
              color: activePortal === 'proctor' ? '#4338ca' : '#64748b',
              boxShadow: activePortal === 'proctor' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
              transition: 'all 0.15s ease',
            }}
          >
            <ClipboardList size={14} /> Proctor Diary
          </button>
        </div>

        {/* Error Alert */}
        {errorMsg && (
          <div
            className="alert alert-danger"
            style={{
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              background: '#fef2f2',
              borderColor: '#fecaca',
              color: '#991b1b',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span style={{ fontSize: '0.84rem' }}>{errorMsg}</span>
          </div>
        )}

        {/* FACULTY PORTAL FORM */}
        {activePortal === 'faculty' ? (
          <form onSubmit={handleFacultySubmit}>
            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label">Faculty / Employee ID *</label>
              <div className="input-icon-wrapper">
                <User size={18} className="input-icon" />
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. FAC101 or 010101"
                  value={facultyEmpId}
                  onChange={(e) => setFacultyEmpId(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label">Subject Code *</label>
              <div className="input-icon-wrapper">
                <Hash size={18} className="input-icon" />
                <input
                  type="text"
                  className="input-field font-mono"
                  placeholder="e.g. 20EC45T or 20CS32T"
                  value={facultySubject}
                  onChange={(e) => setFacultySubject(e.target.value.toUpperCase())}
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                <label className="input-label" style={{ margin: 0 }}>Faculty Password *</label>
                <button
                  type="button"
                  onClick={() => {
                    setOtpEmpId(facultyEmpId.trim());
                    setIsForgotOpen(true);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#1e3a8a',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <Key size={12} /> Forgot Password?
                </button>
              </div>
              <div className="input-icon-wrapper" style={{ position: 'relative' }}>
                <Key size={18} className="input-icon" />
                <input
                  type={showFacultyPass ? 'text' : 'password'}
                  className="input-field"
                  placeholder="••••••••"
                  value={facultyPass}
                  onChange={(e) => setFacultyPass(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowFacultyPass(!showFacultyPass)}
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
                  title={showFacultyPass ? 'Hide password' : 'Show password'}
                >
                  {showFacultyPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Remember Me */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '1.25rem',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.82rem',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={facultyRemember}
                  onChange={(e) => setFacultyRemember(e.target.checked)}
                />
                <span>Remember Credentials</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '0.8rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                background: '#1e3a8a',
              }}
            >
              {isLoading ? 'Verifying...' : 'Access Faculty Exam Dashboard'}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : activePortal === 'student' ? (
          /* STUDENT EXAM ENTRY FORM */
          <form onSubmit={handleStudentSubmit}>
            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label">Student Roll Number *</label>
              <div className="input-icon-wrapper">
                <User size={18} className="input-icon" />
                <input
                  type="text"
                  className="input-field font-mono uppercase-input"
                  placeholder="e.g. 238W1A0477"
                  value={studentRoll}
                  onChange={(e) => setStudentRoll(e.target.value.toUpperCase())}
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label">4-Digit Classroom PIN *</label>
              <div className="input-icon-wrapper">
                <Hash size={18} className="input-icon" />
                <input
                  type="text"
                  maxLength={4}
                  className="input-field font-mono"
                  placeholder="e.g. 4281"
                  value={classroomPin}
                  onChange={(e) => setClassroomPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  style={{
                    letterSpacing: '4px',
                    fontSize: '1.25rem',
                    fontWeight: 800,
                    textAlign: 'center',
                  }}
                  required
                />
              </div>
              <span className="input-hint" style={{ fontSize: '0.75rem', color: '#64748b' }}>
                Provided by teacher on classroom board
              </span>
            </div>

            {/* Fallback Guest Name if Roll is unregistered */}
            {needsGuestName && (
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label" style={{ color: '#047857' }}>
                  Full Student Name (Guest Entry) *
                </label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. Ramesh Kumar"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  required
                />
                <span className="input-hint" style={{ fontSize: '0.75rem', color: '#059669' }}>
                  Your name will be recorded in the official exam sheet.
                </span>
              </div>
            )}

            {/* Optional CMS Password */}
            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label className="input-label">
                Incubation Password <span style={{ fontWeight: 400, color: '#94a3b8' }}>(if registered)</span>
              </label>
              <div className="input-icon-wrapper" style={{ position: 'relative' }}>
                <Key size={18} className="input-icon" />
                <input
                  type={showStudentPass ? 'text' : 'password'}
                  className="input-field"
                  placeholder="Optional for guest entry"
                  value={studentPass}
                  onChange={(e) => setStudentPass(e.target.value)}
                />
                <button
                  type="button"
                  onClick={() => setShowStudentPass(!showStudentPass)}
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
                >
                  {showStudentPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '0.8rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                background: '#047857',
              }}
            >
              {isLoading ? 'Connecting to Exam...' : 'Enter My Exam Marks Table'}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : activePortal === 'proctor' ? (
          /* STUDENT PROCTOR DIARY & CR PORTAL FORM */
          <form onSubmit={handleProctorSubmit}>
            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label">Student Roll Number *</label>
              <div style={{ position: 'relative' }}>
                <User
                  size={16}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                  }}
                />
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g., 238W1A0477"
                  value={proctorRoll}
                  onChange={(e) => setProctorRoll(e.target.value.toUpperCase())}
                  style={{ paddingLeft: '2.4rem', textTransform: 'uppercase' }}
                  required
                />
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '1.25rem' }}>
              <label className="input-label">Student Portal Password *</label>
              <div style={{ position: 'relative' }}>
                <Key
                  size={16}
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: '#94a3b8',
                  }}
                />
                <input
                  type={showProctorPass ? 'text' : 'password'}
                  className="input-field"
                  placeholder="Enter your password"
                  value={proctorPass}
                  onChange={(e) => setProctorPass(e.target.value)}
                  style={{ paddingLeft: '2.4rem', paddingRight: '2.5rem' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowProctorPass(!showProctorPass)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                  }}
                  title="Toggle Password"
                >
                  {showProctorPass ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              <div style={{ fontSize: '0.73rem', color: '#64748b', marginTop: '0.35rem' }}>
                View your 8-column Proctor Diary (Month 1–3, Final Attendance &amp; Exam Marks). Designated CRs can also upload class attendance PDFs.
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="btn btn-primary"
              style={{
                width: '100%',
                padding: '0.8rem',
                fontSize: '0.95rem',
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.45rem',
                background: 'linear-gradient(135deg, #4338ca 0%, #3730a3 100%)',
              }}
            >
              {isLoading ? 'Loading Proctor Diary...' : 'Open My Proctor Diary'}
              <ArrowRight size={16} />
            </button>
          </form>
        ) : null}
      </div>

      {/* Faculty Offline Password Reset Modal (Closest Relative 10-Digit Phone) */}
      {isForgotOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '460px',
              background: '#ffffff',
              borderRadius: '16px',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1.15rem 1.4rem',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <GraduationCap size={20} color="#1e3a8a" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>
                    Faculty Password Recovery
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.74rem', color: '#64748b' }}>
                    Offline Recovery via Closest Relative Phone
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsForgotOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.35rem' }}>
              <FacultyOfflineRecoveryForm
                initialIdentifier={otpEmpId}
                accentColor="#1e3a8a"
                onCancel={() => setIsForgotOpen(false)}
                onSuccess={({ identifier, newPassword, message }) => {
                  setFacultyEmpId(identifier);
                  setFacultyPass(newPassword);
                  setIsForgotOpen(false);
                  setErrorMsg('');
                  setSuccessMsg(message);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
