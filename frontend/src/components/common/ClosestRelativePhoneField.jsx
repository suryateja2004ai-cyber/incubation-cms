import React, { useState } from 'react';
import { Eye, EyeOff, Phone, ShieldAlert } from 'lucide-react';

/**
 * Shared 10-digit Closest Relative Phone input for Faculty registration / first-time setup.
 * Strictly reminds the user that once saved, the number is encrypted and cannot be retrieved by anyone.
 */
export default function ClosestRelativePhoneField({
  value = '',
  onChange,
  required = true,
  id = 'relativePhoneInput',
  label = 'What is your Closest Relative Phone Number? (10 Digits)',
}) {
  const [showNumber, setShowNumber] = useState(false);

  return (
    <div className="form-group" style={{ marginBottom: '1rem' }}>
      <label className="input-label" htmlFor={id}>
        <Phone size={14} /> {label} {required ? '*' : ''}
      </label>
      <div style={{ position: 'relative' }}>
        <input
          id={id}
          type={showNumber ? 'text' : 'password'}
          inputMode="numeric"
          maxLength={10}
          className="input-field font-mono"
          placeholder="Enter 10-digit phone number"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
          style={{ paddingRight: '2.5rem', letterSpacing: showNumber ? '1px' : '2px' }}
          required={required}
        />
        <button
          type="button"
          onClick={() => setShowNumber(!showNumber)}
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
          title={showNumber ? 'Hide number' : 'Show number while typing'}
        >
          {showNumber ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>

      <div
        style={{
          marginTop: '0.5rem',
          padding: '0.65rem 0.8rem',
          borderRadius: '8px',
          background: '#fffbeb',
          border: '1px solid #fcd34d',
          color: '#78350f',
          fontSize: '0.76rem',
          lineHeight: 1.45,
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.45rem',
        }}
      >
        <ShieldAlert size={16} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
        <div>
          <strong>Important — Remember this 10-digit number!</strong> Keep a closest relative&apos;s
          phone number that you will never forget. Once saved, <strong>nobody can view or retrieve this number</strong> — not Admin, not Sub-Admin, and not even you. If you forget your password, you must enter this exact 10-digit number to reset it. <strong>If you forget this number too, you cannot open your account.</strong>
        </div>
      </div>
    </div>
  );
}
