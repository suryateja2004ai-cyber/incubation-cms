// src/components/Sidebar.jsx
// Dynamic role-based navigation sidebar
// Supports Admin, Substitute Admin, and Regular Student views

import React, { useState } from 'react';
import {
  LayoutDashboard,
  Cpu,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
  UserCheck,
  History,
  Users,
  Settings,
  X,
  WifiOff,
  Cloud,
  Sliders,
  BarChart3,
  FileText,
  User,
  Shield,
  Sparkles,
  AlertTriangle,
  ScanLine,
  Layers,
  Calendar,
  Zap,
  Award,
  Camera,
  HelpCircle,
  Eye,
  EyeOff,
  Key,
  Mail,
  Lock,
} from 'lucide-react';
import VrsecHandLogo from '../common/VrsecHandLogo';
import ClosestRelativePhoneField from '../common/ClosestRelativePhoneField';

export default function Sidebar({
  currentUser,
  mainTab = 'management',
  setMainTab,
  activeTab,
  setActiveTab,
  isSidebarOpen,
  setIsSidebarOpen,
  overdueCount = 0,
  insideCount = 0,
  lowStockCount = 0,
  centreName = 'Incubation Centre',
  onOpenBarcodeScanner,
  onOpenHelp,
}) {
  const isStudent = currentUser?.role === 'student';
  const isStaff = currentUser?.role === 'staff';
  const isFaculty =
    currentUser?.role === 'faculty' ||
    currentUser?.role === 'mentor' ||
    currentUser?.role === 'teacher';
  const [isFacultyAccountOpen, setIsFacultyAccountOpen] = useState(false);
  const [facultyProfileData, setFacultyProfileData] = useState(null);
  const [showFacultyOwnPass, setShowFacultyOwnPass] = useState(false);
  const [facultyNewEmail, setFacultyNewEmail] = useState('');
  const [facultyNewPass, setFacultyNewPass] = useState('');
  const [facultyNewRelativePhone, setFacultyNewRelativePhone] = useState('');
  const [facultySaveMsg, setFacultySaveMsg] = useState('');

  async function handleOpenFacultyProfile() {
    setFacultySaveMsg('');
    setShowFacultyOwnPass(false);
    setFacultyNewPass('');
    setFacultyNewRelativePhone('');
    setIsFacultyAccountOpen(true);
    try {
      const token = typeof localStorage !== 'undefined' ? localStorage.getItem('vrsec_auth_token') : null;
      const res = await fetch('/api/auth/my-account', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.account) {
          setFacultyProfileData(d.account);
          setFacultyNewEmail(d.account.email || '');
          return;
        }
      }
    } catch (_) {}
    setFacultyProfileData({
      roll_number: currentUser?.username || currentUser?.rollNumber || '',
      student_name: currentUser?.name || '',
      email: currentUser?.email || '',
      password: '',
    });
    setFacultyNewEmail(currentUser?.email || '');
  }
  const normalizedRole = (currentUser?.role || '').trim().toLowerCase();
  const isStrictAdminOrSubAdmin =
    normalizedRole === 'admin' || normalizedRole === 'substitute_admin';
  const isAdminOrSubstitute =
    normalizedRole === 'admin' ||
    normalizedRole === 'substitute_admin' ||
    normalizedRole === 'sir' ||
    (!normalizedRole && !isStaff && !isStudent && !isFaculty);

  // Navigation Items for Staff (Restricted Desk Dashboard)
  const staffCoreItems = [
    {
      id: 'dashboard',
      label: 'Staff Desk Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'issue',
      label: 'Issue Components',
      icon: ArrowUpRight,
    },
    {
      id: 'return',
      label: 'Return Components',
      icon: ArrowDownLeft,
    },
    {
      id: 'overdue',
      label: 'Overdue Tracker',
      icon: Clock,
      badge: overdueCount > 0 ? overdueCount : null,
      badgeType: 'danger',
    },
    {
      id: 'components',
      label: 'Components Inventory',
      icon: Cpu,
      badge: lowStockCount > 0 ? `${lowStockCount} Low` : null,
      badgeType: 'warning',
    },
  ];

  const staffEntranceItems = [
    {
      id: 'students_inside',
      label: 'Students Inside Lab',
      icon: Users,
      badge: insideCount > 0 ? `${insideCount} Inside` : null,
      badgeType: 'success',
    },
    {
      id: 'face_attendance',
      label: 'Face Recognition Attendance',
      icon: Camera,
    },
    {
      id: 'lab_entry_exit',
      label: 'Lab Entry / Exit',
      icon: UserCheck,
    },
  ];

  const staffRecordItems = [
    {
      id: 'transactions',
      label: 'Transactions History',
      icon: History,
    },
    {
      id: 'students',
      label: 'Student Directory (View)',
      icon: Users,
    },
    {
      id: 'projects',
      label: 'Projects & Teams',
      icon: Layers,
    },
    {
      id: 'complaints',
      label: 'Complaints',
      icon: AlertTriangle,
    },
  ];

  // Navigation Items for Admin & Substitute Admin
  const adminCoreItems = [
    ...(isStrictAdminOrSubAdmin
      ? [
          {
            id: 'control',
            label: 'Power Consumption',
            icon: Zap,
            isMainTab: true,
          },
          {
            id: 'zones_monitor',
            label: 'Camera 3×3 Zones',
            icon: Eye,
          },
        ]
      : []),
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
    },
    {
      id: 'components',
      label: 'Components Inventory',
      icon: Cpu,
      badge: lowStockCount > 0 ? `${lowStockCount} Low` : null,
      badgeType: 'warning',
    },
    {
      id: 'issue',
      label: 'Issue Components',
      icon: ArrowUpRight,
    },
    {
      id: 'return',
      label: 'Return Components',
      icon: ArrowDownLeft,
    },
    {
      id: 'overdue',
      label: 'Overdue Tracker',
      icon: Clock,
      badge: overdueCount > 0 ? overdueCount : null,
      badgeType: 'danger',
    },
  ];

  const adminEntranceItems = [
    {
      id: 'students_inside',
      label: 'Students Inside Lab',
      icon: Users,
      badge: insideCount > 0 ? `${insideCount} Inside` : null,
      badgeType: 'success',
    },
    {
      id: 'face_attendance',
      label: 'Face Recognition Attendance',
      icon: Camera,
    },
    {
      id: 'lab_entry_exit',
      label: 'Lab Entry / Exit',
      icon: UserCheck,
    },
  ];

  const adminIncubationItems = [
    {
      id: 'projects',
      label: 'Projects & Teams',
      icon: Layers,
    },
    {
      id: 'achievements_events',
      label: 'Achievements & Events',
      icon: Award,
    },
    {
      id: 'research_papers',
      label: 'Research Publications',
      icon: FileText,
    },
    {
      id: 'complaints',
      label: 'Complaints & Shortages',
      icon: AlertTriangle,
    },
    {
      id: 'domains_holidays',
      label: 'Domains & Lab Hours',
      icon: Layers,
    },
  ];

  const adminRecordItems = [
    {
      id: 'authorizations',
      label: 'Authorizations (Delegates)',
      icon: UserCheck,
    },
    {
      id: 'transactions',
      label: 'Transactions History',
      icon: History,
    },
    {
      id: 'students',
      label: 'Students & Accounts',
      icon: Users,
    },
    {
      id: 'analytics',
      label: 'Analytics & Excel Export',
      icon: BarChart3,
    },
    {
      id: 'audit_log',
      label: 'Administrative Audit Log',
      icon: FileText,
    },
    {
      id: 'settings',
      label: 'Settings & Data Backup',
      icon: Settings,
    },
  ];

  // Navigation Items for Student
  const studentItems = [
    {
      id: 'student_portal',
      label: 'My Personal Records',
      icon: LayoutDashboard,
      isStudentPortal: true,
    },
    {
      id: 'projects',
      label: 'Projects & Showcase',
      icon: Layers,
    },
    {
      id: 'achievements_events',
      label: 'Achievements & Events',
      icon: Award,
    },
    {
      id: 'research_papers',
      label: 'Research Publications',
      icon: FileText,
    },
    {
      id: 'complaints',
      label: 'Submit Complaint / Request',
      icon: AlertTriangle,
    },
  ];

  function handleSelect(item) {
    if (item.isBarcodeScannerAction) {
      if (onOpenBarcodeScanner) onOpenBarcodeScanner();
    } else if (item.isMainTab || item.id === 'control') {
      if (setMainTab) setMainTab('control');
      if (setActiveTab) setActiveTab('control');
    } else {
      if (setMainTab) setMainTab('management');
      if (setActiveTab) setActiveTab(item.id);
    }
    setIsSidebarOpen(false);
  }

  return (
    <>
      {/* Mobile backdrop overlay */}
      {isSidebarOpen && (
        <div className="sidebar-overlay" onClick={() => setIsSidebarOpen(false)} />
      )}

      <aside className={`sidebar ${isSidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <VrsecHandLogo size={38} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2
              style={{
                fontSize: '0.95rem',
                fontWeight: 700,
                color: 'var(--neutral-900)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {centreName}
            </h2>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                color: 'var(--success-text)',
                fontSize: '0.72rem',
                fontWeight: 600,
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981', boxShadow: '0 0 6px #10b981' }}></span>
              Online
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            onClick={() => setIsSidebarOpen(false)}
            style={{ display: 'none' }}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          {/* STUDENT & FACULTY PORTAL NAVIGATION */}
          {(isStudent || isFaculty) ? (
            <>
              <span className="nav-section-title">{isFaculty ? 'Faculty Portal' : 'Student Portal'}</span>
              {studentItems.map((item) => {
                const Icon = item.icon;
                const isActive = (item.isMainTab || item.id === 'control')
                  ? (mainTab === 'control' || activeTab === 'control')
                  : (mainTab === 'management' && activeTab !== 'control') &&
                    (activeTab === item.id || (item.isStudentPortal && (!activeTab || activeTab === 'student_portal' || activeTab === 'dashboard')));
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </>
          ) : isStaff ? (
            /* RESTRICTED STAFF DESK NAVIGATION */
            <>
              <span className="nav-section-title">Staff Desk Operations</span>
              {staffCoreItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span
                        className="nav-item-badge"
                        style={
                          item.badgeType === 'warning'
                            ? { background: '#fef3c7', color: '#b45309' }
                            : item.badgeType === 'danger'
                            ? { background: 'var(--danger-light)', color: 'var(--danger-text)' }
                            : {}
                        }
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <span className="nav-section-title" style={{ marginTop: '0.75rem' }}>
                Lab Attendance & Entry
              </span>
              {staffEntranceItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span
                        className="nav-item-badge"
                        style={{ background: '#d1fae5', color: '#065f46' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <span className="nav-section-title" style={{ marginTop: '0.75rem' }}>
                Records & Verification
              </span>
              {staffRecordItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </>
          ) : (
            /* ADMIN / SUBSTITUTE ADMIN NAVIGATION */
            <>
              <span className="nav-section-title">Core Operations</span>
              {adminCoreItems.map((item) => {
                const Icon = item.icon;
                const isActive = (item.isMainTab || item.id === 'control')
                  ? (mainTab === 'control' || activeTab === 'control')
                  : (mainTab === 'management' && activeTab !== 'control') && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span
                        className="nav-item-badge"
                        style={
                          item.badgeType === 'warning'
                            ? { background: '#fef3c7', color: '#b45309' }
                            : item.badgeType === 'danger'
                            ? { background: 'var(--danger-light)', color: 'var(--danger-text)' }
                            : {}
                        }
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <span className="nav-section-title" style={{ marginTop: '0.75rem' }}>
                Lab Entrance & Attendance
              </span>
              {adminEntranceItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span
                        className="nav-item-badge"
                        style={{ background: '#d1fae5', color: '#065f46' }}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              <span className="nav-section-title" style={{ marginTop: '0.75rem' }}>
                Incubation & Research
              </span>
              {adminIncubationItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                  </button>
                );
              })}

              <span className="nav-section-title" style={{ marginTop: '0.75rem' }}>
                Management & Records
              </span>
              {adminRecordItems.map((item) => {
                const Icon = item.icon;
                const isActive = mainTab === 'management' && activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`nav-item ${isActive ? 'active' : ''}`}
                    data-tour={`nav-${item.id}`}
                    onClick={() => handleSelect(item)}
                  >
                    <div className="nav-item-left">
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </div>
                  </button>
                );
              })}
            </>
          )}

          {/* HELP & TUTORIALS NAV ITEM (ACCESSIBLE TO ALL ROLES) */}
          <span className="nav-section-title" style={{ marginTop: '0.85rem' }}>
            Help & Guidance
          </span>
          <button
            type="button"
            className="nav-item"
            data-tour="nav-help"
            onClick={() => {
              if (onOpenHelp) onOpenHelp();
              setIsSidebarOpen(false);
            }}
            style={{
              color: 'var(--primary)',
              fontWeight: 700,
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
            }}
          >
            <div className="nav-item-left">
              <HelpCircle size={18} style={{ color: 'var(--primary)' }} />
              <span>Help & Guided Tours</span>
            </div>
          </button>
        </nav>

        {/* User Card at bottom of sidebar */}
        <div className="sidebar-footer">
          <div
            className="sidebar-user-card"
            onClick={() => {
              if (isFaculty) handleOpenFacultyProfile();
            }}
            style={isFaculty ? { cursor: 'pointer' } : undefined}
            title={isFaculty ? 'Click to view/edit your Email & Private Password' : undefined}
          >
            <div className="sidebar-user-info">
              <div
                className="user-avatar"
                style={{
                  background:
                    currentUser?.role === 'admin'
                      ? 'var(--primary)'
                      : currentUser?.role === 'substitute_admin'
                      ? '#0284c7'
                      : isFaculty
                      ? '#047857'
                      : currentUser?.role === 'sir'
                      ? '#7c3aed'
                      : currentUser?.role === 'staff'
                      ? '#d97706'
                      : '#10b981',
                }}
              >
                {currentUser?.name
                  ? currentUser.name.slice(0, 2).toUpperCase()
                  : 'AD'}
              </div>
              <div style={{ minWidth: 0 }}>
                <div
                  style={{
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    color: 'var(--neutral-900)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {currentUser?.name || 'Lab Admin'}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--neutral-500)' }}>
                  {currentUser?.role === 'admin'
                    ? 'Super Admin'
                    : isFaculty
                    ? `Faculty (${currentUser?.department || 'Dept'}) • My Account`
                    : currentUser?.role === 'sir'
                    ? 'Lab Director / Sir'
                    : currentUser?.role === 'substitute_admin'
                    ? 'Substitute Admin'
                    : currentUser?.role === 'staff'
                    ? 'Lab Staff / Assistant'
                    : `Student: ${currentUser?.rollNumber || ''}`}
                </div>
              </div>
            </div>
            <span title="PostgreSQL Database Active" style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: '#10b981' }}>
              <Cloud size={16} />
            </span>
          </div>
        </div>
      </aside>

      {/* Faculty Own Account Modal (Email & Password visible strictly in faculty's own login) */}
      {isFaculty && isFacultyAccountOpen && (
        <div className="modal-backdrop" style={{ zIndex: 10000 }}>
          <div className="modal-content" style={{ maxWidth: '450px' }}>
            <div className="flex-between" style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <User size={19} className="text-primary" />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>
                  My Faculty Account ({facultyProfileData?.roll_number || currentUser?.username})
                </h3>
              </div>
              <button type="button" className="btn-icon" onClick={() => setIsFacultyAccountOpen(false)}>
                <X size={18} />
              </button>
            </div>

            {facultySaveMsg && (
              <div className="alert alert-success" style={{ marginBottom: '1rem', fontSize: '0.82rem' }}>
                {facultySaveMsg}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const targetId = facultyProfileData?.roll_number || currentUser?.username;
                const cleanRel = facultyNewRelativePhone.replace(/\D/g, '');
                if (cleanRel && cleanRel.length !== 10) {
                  alert('Closest relative phone number must be strictly 10 digits.');
                  return;
                }
                const res = await fetch('/api/auth/update-account', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    roll_number: targetId,
                    email: facultyNewEmail.trim(),
                    password: facultyNewPass.trim() ? facultyNewPass.trim() : undefined,
                    relative_phone: !facultyProfileData?.has_recovery_relative_phone && cleanRel ? cleanRel : undefined,
                    role: 'faculty',
                  }),
                });
                const d = await res.json();
                if (res.ok && d.success) {
                  setFacultyProfileData((prev) => ({
                    ...prev,
                    email: facultyNewEmail.trim(),
                    password: facultyNewPass.trim() ? facultyNewPass.trim() : prev?.password,
                    has_recovery_relative_phone: prev?.has_recovery_relative_phone || cleanRel.length === 10,
                  }));
                  setFacultyNewPass('');
                  setFacultyNewRelativePhone('');
                  setFacultySaveMsg('Saved! Your faculty security settings have been updated.');
                } else {
                  alert(d.detail || d.error || 'Failed to update account.');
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
                  value={facultyNewEmail}
                  onChange={(e) => setFacultyNewEmail(e.target.value)}
                />
              </div>

              {facultyProfileData?.has_recovery_relative_phone ? (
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
                  value={facultyNewRelativePhone}
                  onChange={setFacultyNewRelativePhone}
                  required={false}
                  id="sidebarSetRelativePhone"
                  label="Set Closest Relative Phone Number (One-Time Lock, 10 Digits)"
                />
              )}

              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label">
                  <Key size={14} /> Current Password (Visible Only to You)
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={showFacultyOwnPass ? 'text' : 'password'}
                    className="input-field font-mono"
                    value={facultyProfileData?.password || ''}
                    placeholder="••••••••"
                    readOnly
                    style={{ background: '#f8fafc', paddingRight: '2.5rem' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowFacultyOwnPass(!showFacultyOwnPass)}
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
                    {showFacultyOwnPass ? <EyeOff size={16} /> : <Eye size={16} />}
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
                  value={facultyNewPass}
                  onChange={(e) => setFacultyNewPass(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setIsFacultyAccountOpen(false)}>
                  Close
                </button>
                <button type="submit" className="btn btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
