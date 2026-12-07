// src/pages/Login.jsx
// Role-Based Authentication (Student, Faculty, Admin) + Student Self-Registration with Face Biometrics

import React, { useState } from 'react';
import {
  User,
  Key,
  ShieldCheck,
  AlertCircle,
  Users,
  Shield,
  Mail,
  CheckCircle2,
  X,
  Eye,
  EyeOff,
  GraduationCap,
  BookOpen,
  Layers,
  UserPlus,
  Camera,
  Phone,
  ArrowLeft,
} from 'lucide-react';
import { loginUser, registerStudentFirstVisit } from '../../db/database';
import VrsecHandLogo from '../../components/common/VrsecHandLogo';
import FaceRegistrationModal from '../../components/biometrics/FaceRegistrationModal';
import ExamPortalCard from '../exam-portal/ExamPortalCard';
import FacultyExamDashboard from '../exam-portal/FacultyExamDashboard';
import StudentExamEntry from '../exam-portal/StudentExamEntry';
import StudentProctorPortal from '../exam-portal/StudentProctorPortal';
import FacultyOfflineRecoveryForm from '../../components/common/FacultyOfflineRecoveryForm';
import AdminOfflineRecoveryForm from '../../components/common/AdminOfflineRecoveryForm';

const ALLOWED_COLLEGE_DOMAINS = ['@vrsiddhartha.ac.in', '@siddhartha.edu.in', '@vrsec.ac.in'];

export default function Login({ onLogin, onOpenEntranceStation, centreName = 'Incubation Centre' }) {
  // Landing Two-Tab Portal Switcher: 'incubation' | 'exam'
  const [activePortalTab, setActivePortalTab] = useState('incubation');

  // Exam Marks Portal States
  const [examFacultyAuth, setExamFacultyAuth] = useState(null);
  const [examStudentAuth, setExamStudentAuth] = useState(null);
  const [examProctorStudent, setExamProctorStudent] = useState(null);

  const [loginPortal, setLoginPortal] = useState('student'); // 'student', 'faculty', 'admin'
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register' (student-only)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [error, setError] = useState('');
  const [successBanner, setSuccessBanner] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Student Self-Registration Form States
  const [regRoll, setRegRoll] = useState('');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regBranch, setRegBranch] = useState('ECE');
  const [regYear, setRegYear] = useState('2');
  const [regSection, setRegSection] = useState('A');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Face Registration Modal after Student Account Creation
  const [faceRegStudent, setFaceRegStudent] = useState(null);

  const isAdminIdentifier = loginPortal === 'admin' || identifier.trim().toLowerCase() === 'admin';
  const isFacultyPortal = loginPortal === 'faculty';

  // Admin & Faculty Offline Password Recovery Modal States
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [recoveryRole, setRecoveryRole] = useState('admin'); // 'admin' | 'faculty'
  const [recoveryId, setRecoveryId] = useState('admin');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSuccessBanner('');
    setIsLoading(true);

    try {
      const user = await loginUser(identifier, password);

      if (loginPortal === 'student' && user.role !== 'student') {
        throw new Error('This account has faculty/admin access. Please switch to the Faculty or Admin Login tab above.');
      }
      if (loginPortal === 'faculty' && user.role !== 'faculty' && user.role !== 'mentor' && user.role !== 'teacher') {
        if (user.role === 'student') {
          throw new Error('Student accounts cannot log in through the Faculty portal. Please switch to the Student Login tab above.');
        } else {
          throw new Error('Administrator accounts must use the Admin Login tab above.');
        }
      }
      if (loginPortal === 'admin' && user.role !== 'admin' && user.role !== 'substitute_admin' && user.role !== 'staff') {
        throw new Error('Access restricted to administrators. Please use the Student or Faculty Login tab above.');
      }

      onLogin(user);
    } catch (err) {
      setError(err.message || 'Login failed. Please check credentials.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleStudentRegister(e) {
    e.preventDefault();
    setError('');
    setSuccessBanner('');

    const cleanRoll = regRoll.trim().toUpperCase();
    const cleanName = regName.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanPhone = regPhone.replace(/\D/g, '');

    if (!cleanRoll || cleanRoll.length > 50) {
      setError('Roll Number must be between 1 and 50 characters.');
      return;
    }
    if (!cleanName) {
      setError('Full Name is required.');
      return;
    }
    const isCollegeEmail =
      /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(cleanEmail) &&
      ALLOWED_COLLEGE_DOMAINS.some((domain) => cleanEmail.endsWith(domain));
    if (!isCollegeEmail) {
      setError('Only official VRSEC college emails (@vrsiddhartha.ac.in, @siddhartha.edu.in, or @vrsec.ac.in) are allowed.');
      return;
    }
    if (regPassword.trim().length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const createdStudent = await registerStudentFirstVisit({
        rollNumber: cleanRoll,
        name: cleanName,
        email: cleanEmail,
        mobileNumber: cleanPhone,
        branch: regBranch,
        department: regBranch,
        year: Number(regYear),
        academicYearAtStart: Number(regYear),
        section: regSection,
        password: regPassword.trim(),
        role: 'student',
      });

      setIdentifier(cleanRoll);
      setPassword(regPassword.trim());
      setSuccessBanner(`Student account created for ${cleanName} (${cleanRoll}). Complete your 3-pose Face Registration below!`);
      setAuthMode('login');

      // Open the existing 10-embedding Face Registration Modal immediately
      setFaceRegStudent({
        ...createdStudent,
        rollNumber: cleanRoll,
        name: cleanName,
      });
    } catch (err) {
      const msg = err.message || 'Student registration failed.';
      // If student account already exists (e.g. retrying after closing camera/modal), verify password and resume face enrollment
      if (msg.toLowerCase().includes('already registered')) {
        try {
          const verifyRes = await fetch('/api/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ identifier: cleanRoll, password: regPassword.trim() }),
          });
          const verifyData = await verifyRes.json().catch(() => null);
          if (verifyRes.ok && verifyData?.success && verifyData?.user) {
            const existingUser = verifyData.user;
            setIdentifier(cleanRoll);
            setPassword(regPassword.trim());
            setAuthMode('login');
            setFaceRegStudent({
              ...existingUser,
              rollNumber: cleanRoll,
              name: existingUser.name || cleanName,
            });
            setSuccessBanner(
              `Verified ${existingUser.name || cleanRoll}. Complete or update your 3-pose Face Registration below!`
            );
            return;
          }
        } catch (_) {}
        setError('Roll Number is already registered. Enter the matching password or sign in from the Student tab to enroll your face.');
        return;
      }
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResumeFaceEnrollment() {
    setError('');
    setSuccessBanner('');
    const cleanId = identifier.trim().toUpperCase();
    if (!cleanId || !password.trim()) {
      setError('Enter your Roll Number and Password above, then click "Enroll / Update Face" to open the camera.');
      return;
    }
    setIsLoading(true);
    try {
      const verifyRes = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: password.trim() }),
      });
      const verifyData = await verifyRes.json().catch(() => null);
      if (!verifyRes.ok || !verifyData?.success || !verifyData?.user) {
        setError(verifyData?.detail || verifyData?.error || 'Invalid Roll Number or Password for face enrollment.');
        return;
      }
      const verifiedUser = verifyData.user;
      if (verifiedUser.role !== 'student') {
        setError('Face enrollment is available for student accounts.');
        return;
      }
      setFaceRegStudent({
        ...verifiedUser,
        rollNumber: verifiedUser.rollNumber || cleanId,
        name: verifiedUser.name || cleanId,
      });
    } catch (err) {
      setError(err.message || 'Unable to verify account for face enrollment.');
    } finally {
      setIsLoading(false);
    }
  }

  if (examFacultyAuth) {
    return (
      <FacultyExamDashboard
        facultyAuth={examFacultyAuth}
        onLogout={() => setExamFacultyAuth(null)}
      />
    );
  }

  if (examStudentAuth) {
    return (
      <StudentExamEntry
        session={examStudentAuth.session}
        initialEntry={examStudentAuth.studentEntry}
        onExit={() => setExamStudentAuth(null)}
      />
    );
  }

  if (examProctorStudent) {
    return (
      <StudentProctorPortal
        student={examProctorStudent}
        onExit={() => setExamProctorStudent(null)}
      />
    );
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
        padding: '2.5rem 1.5rem',
      }}
    >
      {/* College Institutional Branding Header */}
      <div style={{ textAlign: 'center', marginBottom: '1.35rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.65rem', marginBottom: '0.35rem' }}>
          <VrsecHandLogo size={36} />
          <span style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.3px' }}>
            VELAGAPUDI RAMAKRISHNA SIDDHARTHA ENGINEERING COLLEGE
          </span>
        </div>
        <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>
          Autonomous Institution &middot; Accredited with A+ Grade by NAAC &middot; Intranet Campus Portals
        </p>
      </div>

      {/* Two-Tab Portal Switcher */}
      <div
        role="tablist"
        aria-label="Campus Portal Tabs"
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '0.5rem',
          width: '100%',
          maxWidth: '480px',
          background: '#e2e8f0',
          padding: '6px',
          borderRadius: '14px',
          marginBottom: '1.25rem',
          boxShadow: 'inset 0 1px 2px rgba(15, 23, 42, 0.08)',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activePortalTab === 'incubation'}
          onClick={() => setActivePortalTab('incubation')}
          style={{
            padding: '0.7rem 0.85rem',
            border: 'none',
            borderRadius: '10px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            fontWeight: 700,
            fontSize: '0.9rem',
            background: activePortalTab === 'incubation'
              ? 'linear-gradient(135deg, var(--primary) 0%, #312e81 100%)'
              : 'transparent',
            color: activePortalTab === 'incubation' ? '#ffffff' : '#475569',
            boxShadow: activePortalTab === 'incubation' ? '0 4px 10px rgba(49, 46, 129, 0.25)' : 'none',
            transition: 'all 0.18s ease',
          }}
        >
          <Layers size={17} />
          <span>Incubation-CMS</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activePortalTab === 'exam'}
          onClick={() => setActivePortalTab('exam')}
          style={{
            padding: '0.7rem 0.85rem',
            border: 'none',
            borderRadius: '10px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            fontWeight: 700,
            fontSize: '0.9rem',
            background: activePortalTab === 'exam'
              ? 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)'
              : 'transparent',
            color: activePortalTab === 'exam' ? '#ffffff' : '#475569',
            boxShadow: activePortalTab === 'exam' ? '0 4px 10px rgba(30, 58, 138, 0.25)' : 'none',
            transition: 'all 0.18s ease',
          }}
        >
          <BookOpen size={17} />
          <span>Exam Marks Portal</span>
        </button>
      </div>

      {/* Single Active Portal Panel */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          width: '100%',
          maxWidth: '480px',
        }}
      >
        {activePortalTab === 'exam' ? (
          <ExamPortalCard
            onFacultySuccess={(auth) => setExamFacultyAuth(auth)}
            onStudentSuccess={(auth) => setExamStudentAuth(auth)}
            onProctorSuccess={(stud) => setExamProctorStudent(stud)}
          />
        ) : (
          <div
            className="card"
            style={{
              width: '100%',
              maxWidth: '480px',
              boxShadow: 'var(--shadow-xl)',
              borderRadius: 'var(--radius-xl)',
              overflow: 'hidden',
            }}
          >
            {/* Banner */}
            <div
              style={{
                background: 'linear-gradient(135deg, var(--primary) 0%, #312e81 100%)',
                padding: '2.1rem 2rem 1.75rem',
                textAlign: 'center',
                color: '#ffffff',
              }}
            >
              <div
                style={{
                  width: 60,
                  height: 60,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 0.85rem',
                  filter: 'drop-shadow(0 4px 8px rgba(0, 0, 0, 0.25))',
                }}
              >
                <VrsecHandLogo size={56} />
              </div>
              <h2 style={{ fontSize: '1.4rem', fontWeight: 800, letterSpacing: '-0.5px', margin: 0 }}>
                Incubation-CMS
              </h2>
              <p style={{ fontSize: '0.84rem', opacity: 0.85, marginTop: '0.25rem', marginBottom: 0 }}>
                {authMode === 'register'
                  ? 'Student Self-Registration & Face Enrollment'
                  : 'Component & Equipment Management System'}
              </p>
            </div>

            {/* Form Body */}
            <div className="card-body" style={{ padding: '1.75rem 2rem' }}>
              {/* Distinct Login Portals: Student, Faculty, Admin */}
              <div
                style={{
                  display: 'flex',
                  backgroundColor: '#f1f5f9',
                  borderRadius: '10px',
                  padding: '4px',
                  marginBottom: '1.35rem',
                  border: '1px solid #e2e8f0',
                  gap: '4px',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setLoginPortal('student');
                    setAuthMode('login');
                    setError('');
                    setIdentifier('');
                    setPassword('');
                  }}
                  style={{
                    flex: 1,
                    padding: '0.55rem 0.4rem',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: loginPortal === 'student' ? 700 : 500,
                    backgroundColor: loginPortal === 'student' ? '#ffffff' : 'transparent',
                    color: loginPortal === 'student' ? 'var(--primary)' : '#64748b',
                    boxShadow: loginPortal === 'student' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.3rem',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Users size={14} /> Student
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLoginPortal('faculty');
                    setAuthMode('login');
                    setError('');
                    setIdentifier('');
                    setPassword('');
                  }}
                  style={{
                    flex: 1,
                    padding: '0.55rem 0.4rem',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: loginPortal === 'faculty' ? 700 : 500,
                    backgroundColor: loginPortal === 'faculty' ? '#ffffff' : 'transparent',
                    color: loginPortal === 'faculty' ? '#047857' : '#64748b',
                    boxShadow: loginPortal === 'faculty' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.3rem',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <GraduationCap size={15} /> Faculty
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLoginPortal('admin');
                    setAuthMode('login');
                    setError('');
                    setIdentifier('');
                    setPassword('');
                  }}
                  style={{
                    flex: 1,
                    padding: '0.55rem 0.4rem',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.8rem',
                    fontWeight: loginPortal === 'admin' ? 700 : 500,
                    backgroundColor: loginPortal === 'admin' ? '#ffffff' : 'transparent',
                    color: loginPortal === 'admin' ? '#1e40af' : '#64748b',
                    boxShadow: loginPortal === 'admin' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.3rem',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Shield size={14} /> Admin
                </button>
              </div>

              {successBanner && (
                <div
                  className="alert alert-success"
                  style={{
                    marginBottom: '1.15rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background: '#ecfdf5',
                    borderColor: '#a7f3d0',
                    color: '#065f46',
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                  }}
                >
                  <CheckCircle2 size={18} className="text-success" style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: '0.83rem' }}>{successBanner}</span>
                </div>
              )}

              {error && (
                <div className="alert alert-danger" style={{ marginBottom: '1.15rem' }}>
                  <AlertCircle size={16} />
                  <span>{error}</span>
                </div>
              )}

              {loginPortal === 'student' && authMode === 'register' ? (
                /* STUDENT-ONLY SELF REGISTRATION FORM */
                <form onSubmit={handleStudentRegister}>
                  <div className="form-group" style={{ marginBottom: '0.9rem' }}>
                    <label className="input-label">
                      <Users size={14} /> Roll Number
                    </label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="e.g. 238W1A0477 or 12345"
                      maxLength={50}
                      value={regRoll}
                      onChange={(e) => setRegRoll(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '0.9rem' }}>
                    <label className="input-label">
                      <User size={14} /> Full Name
                    </label>
                    <input
                      type="text"
                      className="input-field"
                      placeholder="Enter your full name"
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '0.9rem' }}>
                    <label className="input-label">
                      <Mail size={14} /> Official College Email
                    </label>
                    <input
                      type="email"
                      className="input-field"
                      placeholder="238w1a0477@vrsiddhartha.ac.in"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      required
                    />
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                      Allowed: @vrsiddhartha.ac.in, @siddhartha.edu.in, @vrsec.ac.in
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.6rem', marginBottom: '0.9rem' }}>
                    <div>
                      <label className="input-label">Branch</label>
                      <select
                        className="input-field"
                        value={regBranch}
                        onChange={(e) => setRegBranch(e.target.value)}
                      >
                        <option value="ECE">ECE</option>
                        <option value="CSE">CSE</option>
                        <option value="IT">IT</option>
                        <option value="EEE">EEE</option>
                        <option value="MECH">MECH</option>
                        <option value="CIVIL">CIVIL</option>
                        <option value="AI&DS">AI&DS</option>
                        <option value="AI&ML">AI&ML</option>
                      </select>
                    </div>
                    <div>
                      <label className="input-label">Year</label>
                      <select
                        className="input-field"
                        value={regYear}
                        onChange={(e) => setRegYear(e.target.value)}
                      >
                        <option value="1">1st Year</option>
                        <option value="2">2nd Year</option>
                        <option value="3">3rd Year</option>
                        <option value="4">4th Year</option>
                      </select>
                    </div>
                    <div>
                      <label className="input-label">Section</label>
                      <select
                        className="input-field"
                        value={regSection}
                        onChange={(e) => setRegSection(e.target.value)}
                      >
                        <option value="A">Sec A</option>
                        <option value="B">Sec B</option>
                        <option value="C">Sec C</option>
                        <option value="D">Sec D</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group" style={{ marginBottom: '0.9rem' }}>
                    <label className="input-label">
                      <Phone size={14} /> Mobile Number
                    </label>
                    <input
                      type="tel"
                      className="input-field"
                      placeholder="10-digit mobile number"
                      maxLength={10}
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value.replace(/\D/g, ''))}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginBottom: '1rem' }}>
                    <div>
                      <label className="input-label">
                        <Key size={14} /> Password
                      </label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type={showRegPassword ? 'text' : 'password'}
                          className="input-field"
                          placeholder="Min 6 chars"
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          style={{
                            position: 'absolute',
                            right: '0.5rem',
                            top: '50%',
                            transform: 'translateY(-50%)',
                            background: 'none',
                            border: 'none',
                            color: '#64748b',
                            cursor: 'pointer',
                            display: 'flex',
                          }}
                        >
                          {showRegPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="input-label">Confirm Password</label>
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        className="input-field"
                        placeholder="Re-enter"
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        required
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-lg"
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
                    disabled={isLoading}
                  >
                    <Camera size={18} />
                    {isLoading ? 'Creating Account...' : 'Register & Capture Face'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('login');
                      setError('');
                    }}
                    style={{
                      width: '100%',
                      marginTop: '0.75rem',
                      background: 'none',
                      border: 'none',
                      color: '#475569',
                      fontSize: '0.83rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <ArrowLeft size={14} /> Already registered? Back to Student Sign In
                  </button>
                </form>
              ) : (
                /* STANDARD LOGIN FORM */
                <form onSubmit={handleSubmit}>
                  <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                    <label className="input-label" htmlFor="identifier">
                      {loginPortal === 'student' ? (
                        <>
                          <Users size={15} /> Student Roll Number
                        </>
                      ) : loginPortal === 'faculty' ? (
                        <>
                          <GraduationCap size={15} /> Faculty ID / Username
                        </>
                      ) : (
                        <>
                          <Shield size={15} /> Administrator Username
                        </>
                      )}
                    </label>
                    <input
                      id="identifier"
                      type="text"
                      className="input-field"
                      placeholder={
                        loginPortal === 'student'
                          ? 'e.g. 238W1A0477'
                          : loginPortal === 'faculty'
                          ? 'e.g. faculty_ece or Faculty ID'
                          : 'admin or subadmin'
                      }
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: '1.25rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                      <label className="input-label" htmlFor="password" style={{ margin: 0 }}>
                        <Key size={15} /> Password
                      </label>
                      {isFacultyPortal ? (
                        <button
                          type="button"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#047857',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                          onClick={() => {
                            setError('');
                            setRecoveryRole('faculty');
                            setRecoveryId(identifier.trim() || '');
                            setIsForgotModalOpen(true);
                          }}
                        >
                          <Key size={12} /> Forgot Faculty Password?
                        </button>
                      ) : isAdminIdentifier && (
                        <button
                          type="button"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--primary)',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            padding: 0,
                          }}
                          onClick={() => {
                            setError('');
                            setRecoveryRole('admin');
                            setRecoveryId('admin');
                            setIsForgotModalOpen(true);
                          }}
                        >
                          Forgot Admin Password?
                        </button>
                      )}
                    </div>
                    <div style={{ position: 'relative' }}>
                      <input
                        id="password"
                        type={showLoginPassword ? 'text' : 'password'}
                        className="input-field"
                        placeholder="••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        style={{ paddingRight: '2.5rem' }}
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        style={{
                          position: 'absolute',
                          right: '0.75rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          color: '#64748b',
                          cursor: 'pointer',
                          display: 'flex',
                        }}
                        title={showLoginPassword ? 'Hide password' : 'Show password'}
                      >
                        {showLoginPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className={`btn ${loginPortal === 'faculty' ? 'btn-success' : 'btn-primary'} btn-lg`}
                    style={{
                      width: '100%',
                      marginTop: '0.5rem',
                      background: loginPortal === 'faculty' ? '#047857' : undefined,
                      borderColor: loginPortal === 'faculty' ? '#047857' : undefined,
                    }}
                    disabled={isLoading}
                  >
                    {loginPortal === 'faculty' ? (
                      <GraduationCap size={18} />
                    ) : loginPortal === 'admin' ? (
                      <Shield size={18} />
                    ) : (
                      <ShieldCheck size={18} />
                    )}
                    {isLoading
                      ? 'Signing In...'
                      : loginPortal === 'student'
                      ? 'Sign In to Student Portal'
                      : loginPortal === 'faculty'
                      ? 'Sign In to Faculty Portal'
                      : 'Sign In as Administrator'}
                  </button>

                  {/* Student-Only Self-Registration Callout */}
                  {loginPortal === 'student' && (
                    <div
                      style={{
                        marginTop: '1.15rem',
                        paddingTop: '1rem',
                        borderTop: '1px solid #e2e8f0',
                        textAlign: 'center',
                      }}
                    >
                      <p style={{ margin: '0 0 0.5rem', fontSize: '0.8rem', color: '#64748b' }}>
                        New student? Register using your official college email & face scan:
                      </p>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => {
                          setAuthMode('register');
                          setError('');
                          setSuccessBanner('');
                        }}
                        style={{
                          width: '100%',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.45rem',
                          fontWeight: 700,
                        }}
                      >
                        <UserPlus size={16} />
                        New Student? Register &amp; Enroll Face
                      </button>

                      <button
                        type="button"
                        onClick={handleResumeFaceEnrollment}
                        disabled={isLoading}
                        style={{
                          width: '100%',
                          marginTop: '0.55rem',
                          background: 'none',
                          border: 'none',
                          color: '#1e40af',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <Camera size={14} /> Already have an account? Enroll / Update Face Scan
                      </button>
                    </div>
                  )}

                  {loginPortal === 'faculty' && (
                    <p style={{ marginTop: '1rem', marginBottom: 0, fontSize: '0.76rem', color: '#64748b', textAlign: 'center' }}>
                      Faculty accounts are registered exclusively by the Lab Administrator / Subadmin.
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live 3-Pose Face Registration Modal after Student Sign-Up */}
      {faceRegStudent && (
        <FaceRegistrationModal
          student={faceRegStudent}
          currentUser={faceRegStudent}
          autoStart={true}
          onClose={() => setFaceRegStudent(null)}
          onToast={(msg) => setSuccessBanner(msg)}
          onStatusChanged={() => {
            setSuccessBanner(
              `Face & account registered for ${faceRegStudent.name} (${faceRegStudent.rollNumber})! You can now sign in.`
            );
          }}
        />
      )}

      {/* Admin & Faculty Offline Password Recovery Modal */}
      {isForgotModalOpen && (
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
              maxWidth: '480px',
              backgroundColor: '#ffffff',
              borderRadius: 'var(--radius-xl, 16px)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              overflow: 'hidden',
              animation: 'modalSlideIn 0.2s ease-out',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: '8px',
                    backgroundColor: recoveryRole === 'faculty' ? '#d1fae5' : '#e0e7ff',
                    color: recoveryRole === 'faculty' ? '#047857' : '#4338ca',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {recoveryRole === 'faculty' ? <GraduationCap size={20} /> : <Shield size={20} />}
                </div>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: '#1e293b' }}>
                    {recoveryRole === 'faculty' ? 'Faculty Password Recovery' : 'Admin Password Recovery'}
                  </h3>
                  <p style={{ fontSize: '0.75rem', color: '#64748b', margin: 0 }}>
                    {recoveryRole === 'faculty'
                      ? 'Offline Closest Relative Number Recovery'
                      : 'Offline Admin Server Recovery'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: '#94a3b8',
                  padding: '4px',
                  borderRadius: '6px',
                  display: 'flex',
                }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.5rem' }}>
              {recoveryRole === 'faculty' ? (
                <FacultyOfflineRecoveryForm
                  initialIdentifier={recoveryId}
                  accentColor="#047857"
                  onCancel={() => setIsForgotModalOpen(false)}
                  onSuccess={({ identifier: nextId, newPassword: nextPass, message }) => {
                    setIdentifier(nextId);
                    setPassword(nextPass);
                    setSuccessBanner(message);
                    setIsForgotModalOpen(false);
                  }}
                />
              ) : (
                <AdminOfflineRecoveryForm
                  onCancel={() => setIsForgotModalOpen(false)}
                  onSuccess={({ identifier: nextId, newPassword: nextPass, message }) => {
                    setIdentifier(nextId);
                    setPassword(nextPass);
                    setSuccessBanner(message);
                    setIsForgotModalOpen(false);
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}