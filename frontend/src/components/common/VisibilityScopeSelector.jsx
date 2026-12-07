import React from 'react';
import { Globe, Lock } from 'lucide-react';

/**
 * Shared role-visibility selector for Faculty, Sub-Admin & Admin submissions
 * (Research Papers & Incubation Projects).
 */
export default function VisibilityScopeSelector({
  value = 'all',
  onChange,
  entityLabel = 'Paper',
  radioName = 'recordVisibility',
}) {
  const lower = entityLabel.toLowerCase();
  return (
    <div style={{ marginBottom: '1.25rem' }}>
      <label className="input-label" style={{ marginBottom: '0.5rem' }}>
        {entityLabel} Visibility Scope *
      </label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.55rem' }}>
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            padding: '0.7rem 0.85rem',
            borderRadius: '8px',
            border: `1.5px solid ${value === 'all' ? '#10b981' : '#e2e8f0'}`,
            background: value === 'all' ? '#f0fdf4' : '#ffffff',
            cursor: 'pointer',
          }}
        >
          <input
            type="radio"
            name={radioName}
            value="all"
            checked={value === 'all'}
            onChange={() => onChange('all')}
            style={{ marginTop: '3px' }}
          />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#065f46', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Globe size={14} /> Visible to All Logins
            </div>
            <div style={{ fontSize: '0.76rem', color: '#475569' }}>
              Anyone logged in (Admin, Sub-Admin, Faculty, Staff &amp; Students) can view this {lower}.
            </div>
          </div>
        </label>

        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.6rem',
            padding: '0.7rem 0.85rem',
            borderRadius: '8px',
            border: `1.5px solid ${value === 'faculty_admin' ? '#d97706' : '#e2e8f0'}`,
            background: value === 'faculty_admin' ? '#fffbeb' : '#ffffff',
            cursor: 'pointer',
          }}
        >
          <input
            type="radio"
            name={radioName}
            value="faculty_admin"
            checked={value === 'faculty_admin'}
            onChange={() => onChange('faculty_admin')}
            style={{ marginTop: '3px' }}
          />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Lock size={14} /> Admin, Sub-Admin &amp; Faculty Logins Only
            </div>
            <div style={{ fontSize: '0.76rem', color: '#475569' }}>
              Strictly visible only in Admin, Sub-Admin, and Faculty logins (hidden from Students and Staff).
            </div>
          </div>
        </label>
      </div>
    </div>
  );
}
