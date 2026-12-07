// src/pages/BackupRestore.jsx
// Permanent lab history notice and incubation centre name.

import React, { useState, useEffect } from 'react';
import { CheckCircle, AlertCircle, Building, Save, ShieldCheck } from 'lucide-react';
import { getSettings, updateSettings, subscribeToDb } from '../../db/database';

export default function BackupRestore({ onToast }) {
  const [centerName, setCenterName] = useState('');
  const [statusMessage, setStatusMessage] = useState(null);

  useEffect(() => {
    loadSettings();
    const unsubscribe = subscribeToDb(() => loadSettings());
    return () => unsubscribe();
  }, []);

  function loadSettings() {
    const s = getSettings();
    setCenterName(s.incubationCenterName || '');
  }

  function handleSaveSettings(e) {
    e.preventDefault();
    try {
      updateSettings({
        incubationCenterName: centerName.trim(),
      });
      setStatusMessage({ type: 'success', text: 'Centre name saved successfully!' });
      if (onToast) onToast('Centre name saved.');
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message });
    }
  }

  return (
    <div>
      {statusMessage && (
        <div className={`alert ${statusMessage.type === 'success' ? 'alert-success' : 'alert-danger'}`} style={{ marginBottom: '1.5rem' }}>
          {statusMessage.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{statusMessage.text}</span>
        </div>
      )}

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <ShieldCheck className="icon-primary" size={20} style={{ color: '#059669' }} />
            <div>
              <h3 className="card-title">Permanent Attendance &amp; Lab History</h3>
              <p className="text-muted text-xs">
                College server storage is unlimited — Student, Faculty, and Visitor attendance logs and completed transaction records are preserved permanently without auto-deletion.
              </p>
            </div>
          </div>
          <span className="badge badge-success">Never Auto-Deleted</span>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '1.5rem' }}>
        <div className="card-header">
          <h3 className="card-title">
            <Building size={18} /> Incubation Centre Information
          </h3>
        </div>
        <div className="card-body">
          <form onSubmit={handleSaveSettings}>
            <div className="form-group">
              <label className="input-label">Centre / Lab Name</label>
              <input
                type="text"
                className="input-field"
                value={centerName}
                onChange={(e) => setCenterName(e.target.value)}
                placeholder="e.g. Innovation & Incubation Centre"
              />
            </div>

            <button type="submit" className="btn btn-primary">
              <Save size={16} /> Update Information
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
