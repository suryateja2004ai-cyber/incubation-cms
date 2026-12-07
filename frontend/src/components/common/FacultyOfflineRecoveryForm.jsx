import React, { useState } from 'react';
import { AlertCircle, Eye, EyeOff, Lock, Phone, RefreshCw, ShieldCheck, User } from 'lucide-react';

/**
 * Shared offline Faculty Password Recovery form using the Faculty ID
 * and the encrypted 10-digit Closest Relative Phone Number saved at registration.
 */
export default function FacultyOfflineRecoveryForm({
  initialIdentifier = '',
  accentColor = '#047857',
  onCancel,
  onSuccess,
}) {
  const [identifier, setIdentifier] = useState(initialIdentifier);
  const [relativePhone, setRelativePhone] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const cleanId = identifier.trim();
    const digits = relativePhone.replace(/\D/g, '');
    if (!cleanId) {
      setError('Please enter your Faculty / Employee ID.');
      return;
    }
    if (digits.length !== 10) {
      setError('Closest relative phone number must be strictly 10 digits.');
      return;
    }
    if (!newPassword || newPassword.trim().length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/faculty/reset-password-offline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: cleanId,
          relative_phone: digits,
          new_password: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        setError(data?.detail || data?.error || 'Verification failed. Check your Faculty ID and 10-digit number.');
        return;
      }
      onSuccess({
        identifier: data.identifier || cleanId,
        newPassword: newPassword.trim(),
        message: data.message || 'Faculty password updated successfully!',
      });
    } catch (err) {
      setError(`Network error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.6rem',
          backgroundColor: '#ecfdf5',
          border: '1px solid #a7f3d0',
          borderRadius: '8px',
          padding: '0.75rem',
          marginBottom: '1rem',
          fontSize: '0.79rem',
          color: '#065f46',
          lineHeight: 1.45,
        }}
      >
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          <strong>Offline Faculty Recovery:</strong> Enter your Faculty / Employee ID and the <strong>10-digit Closest Relative Phone Number</strong> you set at registration. This number is encrypted and cannot be retrieved by Admin, Sub-Admin, or anyone else.
        </span>
      </div>

      {error && (
        <div
          className="alert alert-danger"
          style={{
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.84rem',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <div className="form-group" style={{ marginBottom: '0.9rem' }}>
        <label className="input-label" htmlFor="facultyRecoveryId">
          <User size={14} /> Faculty / Employee ID *
        </label>
        <input
          id="facultyRecoveryId"
          type="text"
          className="input-field"
          placeholder="e.g. 123456 or FAC01"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          style={{ fontWeight: 600 }}
          required
        />
      </div>

      <div className="form-group" style={{ marginBottom: '0.9rem' }}>
        <label className="input-label" htmlFor="facultyRecoveryRelativePhone">
          <Phone size={14} /> Closest Relative Phone Number (10 Digits) *
        </label>
        <div style={{ position: 'relative' }}>
          <input
            id="facultyRecoveryRelativePhone"
            type={showPhone ? 'text' : 'password'}
            inputMode="numeric"
            maxLength={10}
            className="input-field font-mono"
            placeholder="Enter the 10-digit number you saved"
            value={relativePhone}
            onChange={(e) => setRelativePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
            style={{ paddingRight: '2.5rem', letterSpacing: showPhone ? '1px' : '2px' }}
            required
          />
          <button
            type="button"
            onClick={() => setShowPhone(!showPhone)}
            style={{
              position: 'absolute',
              right: '0.75rem',
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              display: 'flex',
            }}
            title={showPhone ? 'Hide number' : 'Show number'}
          >
            {showPhone ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="form-group" style={{ marginBottom: '0.9rem' }}>
        <label className="input-label" htmlFor="facultyRecoveryNewPass">
          <Lock size={14} /> New Faculty Password *
        </label>
        <div style={{ position: 'relative' }}>
          <input
            id="facultyRecoveryNewPass"
            type={showPass ? 'text' : 'password'}
            minLength={6}
            className="input-field"
            placeholder="Minimum 6 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            style={{ paddingRight: '2.5rem' }}
            required
          />
          <button
            type="button"
            onClick={() => setShowPass(!showPass)}
            style={{
              position: 'absolute',
              right: '0.75rem',
              top: '50%',
              transform: 'translateY(-50%)',
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="form-group" style={{ marginBottom: '1.25rem' }}>
        <label className="input-label" htmlFor="facultyRecoveryConfirmPass">
          <Lock size={14} /> Confirm New Faculty Password *
        </label>
        <input
          id="facultyRecoveryConfirmPass"
          type={showPass ? 'text' : 'password'}
          minLength={6}
          className="input-field"
          placeholder="Repeat new password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          required
        />
      </div>

      <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={loading}>
          Cancel
        </button>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={loading}
          style={{ background: accentColor, borderColor: accentColor, display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          {loading ? (
            <>
              <RefreshCw size={15} className="animate-spin" />
              <span>Verifying...</span>
            </>
          ) : (
            <>
              <ShieldCheck size={15} />
              <span>Reset Password</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
