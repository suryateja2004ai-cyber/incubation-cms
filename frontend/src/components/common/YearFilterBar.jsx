import React, { useState } from 'react';
import { Calendar, X } from 'lucide-react';
import { getRecentYearsWindow, getYearCounts } from '../../utils/yearFilter';

/**
 * Year filter toolbar with:
 * - All Years button
 * - Past 3 Years button (e.g. 2024–2026)
 * - Quick year pills for the past 3 years (e.g. 2026, 2025, 2024)
 * - Custom Year numeric entry box to inspect any uploaded year
 */
export default function YearFilterBar({
  records = [],
  yearFilterMode,
  selectedYear,
  onSelectAll,
  onSelectPast3,
  onSelectYear,
  itemLabel = 'records',
}) {
  const currentYear = new Date().getFullYear();
  const recentYears = getRecentYearsWindow(3, currentYear);
  const yearCounts = getYearCounts(records, currentYear);
  const past3Count = recentYears.reduce((sum, y) => sum + (yearCounts[y] || 0), 0);

  const [typedYear, setTypedYear] = useState(selectedYear ? String(selectedYear) : '');

  function handleInputChange(e) {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
    setTypedYear(digitsOnly);
    if (digitsOnly.length === 4) {
      onSelectYear(digitsOnly);
    } else if (digitsOnly.length === 0 && yearFilterMode === 'year') {
      onSelectAll();
    }
  }

  function handleApplyTypedYear(e) {
    if (e) e.preventDefault();
    const trimmed = typedYear.trim();
    if (/^\d{4}$/.test(trimmed)) {
      onSelectYear(trimmed);
    }
  }

  function handlePickQuickYear(yr) {
    const str = String(yr);
    setTypedYear(str);
    onSelectYear(str);
  }

  function handleAllClick() {
    setTypedYear('');
    onSelectAll();
  }

  function handlePast3Click() {
    setTypedYear('');
    onSelectPast3();
  }

  const pillStyle = (active) => ({
    padding: '0.38rem 0.78rem',
    borderRadius: 999,
    fontSize: '0.8rem',
    fontWeight: 700,
    cursor: 'pointer',
    border: active ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
    background: active ? '#2563eb' : '#f8fafc',
    color: active ? '#ffffff' : '#334155',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.35rem',
    transition: 'all 0.15s ease',
  });

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem',
        marginTop: '0.85rem',
        paddingTop: '0.85rem',
        borderTop: '1px solid var(--neutral-200)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span
          style={{
            fontSize: '0.82rem',
            fontWeight: 700,
            color: 'var(--neutral-700)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            marginRight: '0.15rem',
          }}
        >
          <Calendar size={15} className="text-primary" /> Year View:
        </span>

        <button
          type="button"
          style={pillStyle(yearFilterMode === 'all')}
          onClick={handleAllClick}
        >
          <span>All</span>
          <span style={{ opacity: 0.85 }}>({records.length})</span>
        </button>

        <button
          type="button"
          style={pillStyle(yearFilterMode === 'past3')}
          onClick={handlePast3Click}
          title={`Show ${itemLabel} from ${recentYears[recentYears.length - 1]} to ${recentYears[0]}`}
        >
          <span>Past 3 Years ({recentYears[recentYears.length - 1]}–{recentYears[0]})</span>
          <span style={{ opacity: 0.85 }}>({past3Count})</span>
        </button>

        {recentYears.map((yr) => {
          const isSelected = yearFilterMode === 'year' && String(selectedYear) === String(yr);
          return (
            <button
              key={yr}
              type="button"
              style={pillStyle(isSelected)}
              onClick={() => handlePickQuickYear(yr)}
            >
              <span>{yr}</span>
              <span style={{ opacity: 0.85 }}>({yearCounts[yr] || 0})</span>
            </button>
          );
        })}
      </div>

      <form
        onSubmit={handleApplyTypedYear}
        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
      >
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
          <input
            type="text"
            inputMode="numeric"
            maxLength={4}
            className="input-field"
            placeholder="Enter Year (e.g. 2023)"
            value={typedYear}
            onChange={handleInputChange}
            aria-label="Enter specific year"
            style={{
              width: '175px',
              padding: '0.38rem 1.8rem 0.38rem 0.7rem',
              fontSize: '0.82rem',
              height: '34px',
            }}
          />
          {typedYear && (
            <button
              type="button"
              onClick={handleAllClick}
              title="Clear year filter"
              style={{
                position: 'absolute',
                right: '6px',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                padding: '2px',
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="btn btn-secondary btn-sm"
          disabled={typedYear.length !== 4}
          style={{ height: '34px', padding: '0 0.75rem', fontSize: '0.8rem' }}
        >
          Show Year
        </button>
      </form>
    </div>
  );
}

export function YearSectionHeader({ year, count, singularLabel = 'Item', pluralLabel = 'Items' }) {
  const label = count === 1 ? singularLabel : pluralLabel;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0.55rem 0.95rem',
        marginBottom: '0.85rem',
        borderRadius: '10px',
        background: 'linear-gradient(90deg, #eff6ff 0%, #f8fafc 100%)',
        border: '1px solid #bfdbfe',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <Calendar size={17} style={{ color: '#1d4ed8' }} />
        <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e3a8a' }}>
          Year {year}
        </span>
      </div>
      <span
        style={{
          fontSize: '0.76rem',
          fontWeight: 700,
          padding: '0.2rem 0.65rem',
          borderRadius: 999,
          background: '#dbeafe',
          color: '#1e40af',
        }}
      >
        {count} {label}
      </span>
    </div>
  );
}
