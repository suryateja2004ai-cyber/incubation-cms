// src/pages/admin/DomainsHolidays.jsx
// Incubation Domains & Lab Operating Hours Management (Sir / Admin only)
// Configures research domains and maintains lab operating schedules & auto-checkout.

import React, { useState, useEffect } from 'react';
import {
  Globe,
  Plus,
  Trash2,
  Tag,
  ShieldCheck,
  CheckCircle2,
  Power,
  ToggleLeft,
  ToggleRight,
  Clock,
  LogOut,
  Users,
  Sparkles,
} from 'lucide-react';
import {
  getDomains,
  createDomain,
  deleteDomain,
  toggleDomainStatus,
  getProjects,
  getResearchPapers,
  getSettings,
  updateSettings,
  executeAutoEndOfDayCheckout,
  getStudentsCurrentlyInside,
  subscribeToDb,
} from '../../db/database';

export default function DomainsHolidays({ currentUser, onToast }) {
  const [activeTab, setActiveTab] = useState('domains'); // 'domains' or 'timings'
  const [domains, setDomains] = useState([]);
  const [projects, setProjects] = useState([]);
  const [papers, setPapers] = useState([]);

  // Modals / Form state
  const [newDomainName, setNewDomainName] = useState('');

  // Lab Timings & Auto Checkout State
  const [labOpeningTime, setLabOpeningTime] = useState('09:00');
  const [labClosingTime, setLabClosingTime] = useState('17:00');
  const [autoCheckoutEnabled, setAutoCheckoutEnabled] = useState(true);
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [workingDays, setWorkingDays] = useState(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
  const [studentsInsideCount, setStudentsInsideCount] = useState(0);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  useEffect(() => {
    loadData();
    const unsubscribe = subscribeToDb(() => loadData());
    return () => unsubscribe();
  }, []);

  function loadData() {
    setDomains(getDomains());
    setProjects(getProjects());
    setPapers(getResearchPapers());

    const settings = getSettings();
    const timings = settings.labTimings || {};
    setLabOpeningTime(timings.openingTime || '09:00');
    setLabClosingTime(timings.closingTime || '17:00');
    setAutoCheckoutEnabled(timings.autoCheckoutEnabled !== false);
    setTimezone(timings.timezone || 'Asia/Kolkata');
    setWorkingDays(timings.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
    setStudentsInsideCount((getStudentsCurrentlyInside() || []).length);
  }

  async function handleSaveLabTimings(e) {
    e.preventDefault();
    try {
      await updateSettings(
        {
          labTimings: {
            openingTime: labOpeningTime,
            closingTime: labClosingTime,
            autoCheckoutEnabled,
            timezone,
            workingDays,
          },
        },
        currentUser
      );
      onToast('Lab operating hours and auto-checkout configuration saved.');
    } catch (err) {
      onToast(`Error saving lab timings: ${err.message}`);
    }
  }

  async function handleRunManualCheckout() {
    if (
      !confirm(
        'Run End-of-Day Checkout now? This will immediately close all active inside visits with exitMethod "automatic_end_of_day".'
      )
    ) {
      return;
    }
    setIsCheckingOut(true);
    try {
      const res = await executeAutoEndOfDayCheckout({ forceNow: true, actor: currentUser });
      if (res.success) {
        onToast(`End-of-day checkout complete: ${res.closedCount} active visit(s) closed.`);
        loadData();
      } else {
        onToast(`Checkout skipped: ${res.reason}`);
      }
    } catch (err) {
      onToast(`Error executing checkout: ${err.message}`);
    } finally {
      setIsCheckingOut(false);
    }
  }

  async function handleAddDomain(e) {
    e.preventDefault();
    if (!newDomainName.trim()) return;
    try {
      await createDomain(newDomainName, currentUser);
      onToast(`Domain "${newDomainName.trim()}" added successfully.`);
      setNewDomainName('');
      loadData();
    } catch (err) {
      onToast(`Error adding domain: ${err.message}`);
    }
  }

  async function handleDeleteDomain(domainName) {
    if (!confirm(`Are you sure you want to remove domain "${domainName}"?`)) return;
    try {
      await deleteDomain(domainName, currentUser);
      onToast(`Domain "${domainName}" deleted.`);
      loadData();
    } catch (err) {
      onToast(`Error deleting domain: ${err.message}`);
    }
  }

  async function handleToggleDomain(domainName) {
    try {
      const res = await toggleDomainStatus(domainName, currentUser);
      onToast(`Domain "${domainName}" marked as ${res.active ? 'Active' : 'Deactivated'}.`);
      loadData();
    } catch (err) {
      onToast(`Error toggling domain status: ${err.message}`);
    }
  }

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1100px', margin: '0 auto' }}>
      {/* Header */}
      <div className="flex-between" style={{ marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--neutral-900)' }}>
            Incubation Domains & Lab Operating Hours
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem' }}>
            Faculty & Admin controls for research domains and laboratory operating schedules.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1.5rem', borderBottom: '1px solid var(--neutral-200)', paddingBottom: '0.5rem' }}>
        <button
          type="button"
          className={`btn ${activeTab === 'domains' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setActiveTab('domains')}
        >
          <Globe size={14} style={{ marginRight: '4px' }} />
          Incubation Domains ({domains.length})
        </button>
        <button
          type="button"
          className={`btn ${activeTab === 'timings' ? 'btn-primary' : 'btn-secondary'} btn-sm`}
          onClick={() => setActiveTab('timings')}
        >
          <Clock size={14} style={{ marginRight: '4px' }} />
          Lab Operating Hours & Auto-Checkout
        </button>
      </div>

      {/* TAB 1: DOMAINS */}
      {activeTab === 'domains' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1.5rem', alignItems: 'flex-start' }}>
          {/* Domains List */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '1rem' }}>
              Active Incubation Domains
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {domains.map((d, idx) => {
                const name = typeof d === 'string' ? d : d.name;
                const isActive = typeof d === 'string' ? true : d.active !== false;
                const projCount = projects.filter((p) => p.domain === name).length;
                const paperCount = papers.filter((p) => p.domain === name).length;

                return (
                  <div
                    key={idx}
                    className="flex-between"
                    style={{
                      padding: '0.75rem 1rem',
                      background: isActive ? '#f8fafc' : '#f1f5f9',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--neutral-200)',
                      opacity: isActive ? 1 : 0.75,
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <strong style={{ fontSize: '0.92rem', color: 'var(--neutral-900)' }}>{name}</strong>
                        <span
                          className={`badge ${isActive ? 'badge-success' : 'badge-secondary'}`}
                          style={{ fontSize: '0.68rem', padding: '0.1rem 0.4rem' }}
                        >
                          {isActive ? 'Active' : 'Inactive'}
                        </span>
                      </div>
                      <div className="text-xs text-muted" style={{ marginTop: '0.2rem' }}>
                        {projCount} project{projCount === 1 ? '' : 's'} • {paperCount} publication{paperCount === 1 ? '' : 's'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <button
                        type="button"
                        className={`btn ${isActive ? 'btn-secondary' : 'btn-success'} btn-sm`}
                        style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                        onClick={() => handleToggleDomain(name)}
                        title={isActive ? 'Deactivate Domain' : 'Activate Domain'}
                      >
                        {isActive ? 'Deactivate' : 'Activate'}
                      </button>

                      <button
                        type="button"
                        className="btn-icon"
                        style={{ color: 'var(--danger-text)' }}
                        onClick={() => handleDeleteDomain(name)}
                        title="Delete Domain"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add Domain Form */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, marginBottom: '0.5rem' }}>
              Add New Domain
            </h3>
            <p className="text-xs text-muted" style={{ marginBottom: '1rem' }}>
              Adds a research domain across projects, paper catalog, and voice search.
            </p>

            <form onSubmit={handleAddDomain}>
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="input-label" htmlFor="newDomainName">Domain Name *</label>
                <input
                  id="newDomainName"
                  type="text"
                  className="input-field"
                  placeholder="e.g. Biomedical Instrumentation"
                  value={newDomainName}
                  onChange={(e) => setNewDomainName(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                <Plus size={16} /> Add Domain
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: LAB OPERATING HOURS & AUTO-CHECKOUT */}
      {activeTab === 'timings' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr', gap: '1.5rem', alignItems: 'flex-start' }}>
          {/* Timings Configuration Form */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.25rem' }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '10px',
                  background: '#eff6ff',
                  color: 'var(--primary-600)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Clock size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--neutral-900)' }}>
                  Lab Operating Hours
                </h3>
                <p className="text-xs text-muted">
                  Sets official opening and closing hours for the Incubation Centre.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveLabTimings}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="form-group">
                  <label className="input-label" htmlFor="labOpeningTime">Daily Opening Time</label>
                  <input
                    id="labOpeningTime"
                    type="time"
                    className="input-field"
                    value={labOpeningTime}
                    onChange={(e) => setLabOpeningTime(e.target.value)}
                    required
                  />
                  <span className="text-xs text-muted" style={{ marginTop: '0.25rem', display: 'block' }}>
                    Lab entrance stations open.
                  </span>
                </div>

                <div className="form-group">
                  <label className="input-label" htmlFor="labClosingTime">Daily Closing Time</label>
                  <input
                    id="labClosingTime"
                    type="time"
                    className="input-field"
                    value={labClosingTime}
                    onChange={(e) => setLabClosingTime(e.target.value)}
                    required
                  />
                  <span className="text-xs text-muted" style={{ marginTop: '0.25rem', display: 'block' }}>
                    Trigger time for auto-checkout.
                  </span>
                </div>
              </div>

              {/* Auto Checkout Toggle */}
              <div
                style={{
                  padding: '1rem',
                  background: '#f8fafc',
                  border: '1px solid var(--neutral-200)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: '1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '1rem',
                }}
              >
                <div>
                  <strong style={{ fontSize: '0.92rem', color: 'var(--neutral-900)' }}>
                    Automatic End-of-Day Checkout
                  </strong>
                  <p className="text-xs text-muted" style={{ marginTop: '0.2rem' }}>
                    Automatically signs out any students still registered inside at closing time ({labClosingTime}).
                  </p>
                </div>

                <button
                  type="button"
                  className="btn-icon"
                  style={{ color: autoCheckoutEnabled ? 'var(--primary-600)' : 'var(--neutral-400)' }}
                  onClick={() => setAutoCheckoutEnabled(!autoCheckoutEnabled)}
                  title={autoCheckoutEnabled ? 'Disable Auto-Checkout' : 'Enable Auto-Checkout'}
                >
                  {autoCheckoutEnabled ? <ToggleRight size={32} /> : <ToggleLeft size={32} />}
                </button>
              </div>

              {/* Working Days Selector */}
              <div className="form-group" style={{ marginBottom: '1.5rem' }}>
                <label className="input-label">Active Working Days</label>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
                  {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day) => {
                    const isSelected = workingDays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        className={`btn ${isSelected ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                        style={{ fontSize: '0.74rem', padding: '0.25rem 0.6rem' }}
                        onClick={() => {
                          if (isSelected) {
                            setWorkingDays(workingDays.filter((d) => d !== day));
                          } else {
                            setWorkingDays([...workingDays, day]);
                          }
                        }}
                      >
                        {day.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button type="submit" className="btn btn-primary" style={{ width: '100%' }}>
                <CheckCircle2 size={16} /> Save Operating Hours
              </button>
            </form>
          </div>

          {/* Manual Checkout Card */}
          <div className="card" style={{ padding: '1.5rem', borderLeft: '4px solid var(--warning-color)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '8px',
                  background: '#fffbeb',
                  color: '#b45309',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Power size={18} />
              </div>
              <div>
                <h4 style={{ fontSize: '1rem', fontWeight: 800 }}>Force End-of-Day Checkout</h4>
                <span className="text-xs text-muted">Emergency / manual lab closure</span>
              </div>
            </div>

            <p className="text-xs text-muted" style={{ lineHeight: '1.5', marginBottom: '1.25rem' }}>
              Need to close the incubation lab early today? Click below to immediately sign out all students currently logged inside.
            </p>

            <div
              style={{
                padding: '0.75rem',
                background: '#fef3c7',
                borderRadius: 'var(--radius-md)',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <Users size={16} style={{ color: '#b45309', flexShrink: 0 }} />
              <span style={{ fontSize: '0.82rem', color: '#92400e', fontWeight: 600 }}>
                {studentsInsideCount} student(s) currently registered inside the lab.
              </span>
            </div>

            <button
              type="button"
              className="btn btn-danger"
              style={{ width: '100%' }}
              onClick={handleRunManualCheckout}
              disabled={isCheckingOut || studentsInsideCount === 0}
            >
              <LogOut size={16} />
              {isCheckingOut ? 'Processing Checkout...' : `Check Out All ${studentsInsideCount} Student(s)`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
