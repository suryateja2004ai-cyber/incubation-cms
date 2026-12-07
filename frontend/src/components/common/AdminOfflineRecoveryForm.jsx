import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Lock,
  Phone,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  TestTube2,
} from 'lucide-react';

/**
 * Offline Primary Admin password recovery form:
 * - Before 'Uploaded' is locked: asks "Did this website upload in the server or not?"
 *   - 'Not Uploaded': resets Admin password directly without asking anything.
 *   - 'Uploaded': asks for 10-digit Closest Relative Phone Number (for password reset), locks it permanently.
 * - After 'Uploaded' is locked: 'Not Uploaded' is hidden and resets strictly require the 10-digit number.
 */
export default function AdminOfflineRecoveryForm({ onCancel, onSuccess }) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [hasRecoveryPhone, setHasRecoveryPhone] = useState(false);
  const [serverMode, setServerMode] = useState(''); // '' | 'uploaded' | 'not_uploaded'
  const [relativePhone, setRelativePhone] = useState('');
  const [showPhone, setShowPhone] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch('/api/auth/admin/recovery-status');
        const data = await res.json().catch(() => null);
        if (active && res.ok && data?.success) {
          const locked = Boolean(data.has_recovery_phone);
          setHasRecoveryPhone(locked);
          if (locked) setServerMode('uploaded');
        }
      } catch {
        // Default safely to asking server mode if status check fails
      } finally {
        if (active) setStatusLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    const effectiveMode = hasRecoveryPhone ? 'uploaded' : serverMode;
    if (!effectiveMode) {
      setError('Please select Uploaded or Not Uploaded first.');
      return;
    }

    const digits = relativePhone.replace(/\D/g, '');
    if (effectiveMode === 'uploaded' && digits.length !== 10) {
      setError('Closest relative phone number must be strictly 10 digits.');
      return;
    }

    if (!newPassword || newPassword.trim().length < 6) {
      setError('New Admin password must be at least 6 characters long.');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setError('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/admin/reset-password-offline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: 'admin',
          mode: effectiveMode,
          relative_phone: effectiveMode === 'uploaded' ? digits : '',
          new_password: newPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        if (res.status === 403) {
          setHasRecoveryPhone(true);
          setServerMode('uploaded');
        }
        setError(data?.detail || data?.error || 'Admin password reset failed.');
        return;
      }

      onSuccess({
        identifier: 'admin',
        newPassword: newPassword.trim(),
        message: data.message || 'Admin password updated successfully!',
      });
    } catch (err) {
      setError(`Network error: ${err.message}`);
    } finally {
      setLoading(false);
    }
  }

  if (statusLoading) {
    return (
      <div style={{ padding: '1.5rem 0', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
        Checking server security status...
      </div>
    );
  }

  const effectiveMode = hasRecoveryPhone ? 'uploaded' : serverMode;

  return (
    <form onSubmit={handleSubmit}>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.6rem',
          backgroundColor: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: '8px',
          padding: '0.75rem',
          marginBottom: '1.1rem',
          fontSize: '0.8rem',
          color: '#1e40af',
          lineHeight: 1.45,
        }}
      >
        <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
        <span>
          <strong>Primary Administrator Recovery:</strong> Strictly for the{' '}
          <strong>Primary Administrator</strong>. Sub-Admins and Students must contact the Administrator.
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

      {!hasRecoveryPhone && (
        <div style={{ marginBottom: '1.15rem' }}>
          <label className="input-label" style={{ marginBottom: '0.5rem', fontWeight: 700, color: '#0f172a' }}>
            Did this website get uploaded in the server or not? *
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
            <button
              type="button"
              onClick={() => {
                setServerMode('uploaded');
                setError('');
              }}
              style={{
                padding: '0.75rem 0.7rem',
                borderRadius: '10px',
                border: serverMode === 'uploaded' ? '2px solid #4338ca' : '1.5px solid #cbd5e1',
                background: serverMode === 'uploaded' ? '#eef2ff' : '#ffffff',
                color: serverMode === 'uploaded' ? '#312e81' : '#334155',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.86rem' }}>
                <Server size={15} /> Uploaded
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', lineHeight: 1.35 }}>
                College server is live — lock with Closest Relative Phone Number.
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setServerMode('not_uploaded');
                setRelativePhone('');
                setError('');
              }}
              style={{
                padding: '0.75rem 0.7rem',
                borderRadius: '10px',
                border: serverMode === 'not_uploaded' ? '2px solid #0284c7' : '1.5px solid #cbd5e1',
                background: serverMode === 'not_uploaded' ? '#f0f9ff' : '#ffffff',
                color: serverMode === 'not_uploaded' ? '#0c4a6e' : '#334155',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700, fontSize: '0.86rem' }}>
                <TestTube2 size={15} /> Not Uploaded
              </div>
              <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem', lineHeight: 1.35 }}>
                Local / pre-upload testing — reset directly without questions.
              </div>
            </button>
          </div>
        </div>
      )}

      {effectiveMode && (
        <>
          {effectiveMode === 'uploaded' && (
            <div className="form-group" style={{ marginBottom: '1rem' }}>
              <label className="input-label" htmlFor="adminClosestRelativePhone">
                <Phone size={14} /> What is your closest relative phone number? (for your password reset) *
              </label>
              <div style={{ position: 'relative' }}>
                <input
                  id="adminClosestRelativePhone"
                  type={showPhone ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={10}
                  className="input-field font-mono"
                  placeholder={hasRecoveryPhone ? 'Enter your saved 10-digit number' : 'Enter 10-digit closest relative number'}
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

              <div
                style={{
                  marginTop: '0.5rem',
                  padding: '0.65rem 0.8rem',
                  borderRadius: '8px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '0.76rem',
                  lineHeight: 1.45,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.45rem',
                }}
              >
                <ShieldAlert size={16} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>Important:</strong> Remember this 10-digit number forever.{' '}
                  <strong>
                    If you forgot this phone number then you cannot get your account — the Admin account will not be opened anymore.
                  </strong>{' '}
                  {hasRecoveryPhone
                    ? 'Enter the exact 10-digit number set when Uploaded mode was enabled.'
                    : 'Whenever the Admin changes, hand over both the password and this 10-digit number to the new Admin offline. Once saved, no one can view or retrieve this number.'}
                </div>
              </div>
            </div>
          )}

          <div className="form-group" style={{ marginBottom: '0.9rem' }}>
            <label className="input-label" htmlFor="adminNewPassword">
              <Lock size={14} /> New Admin Password *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="adminNewPassword"
                type={showPass ? 'text' : 'password'}
                minLength={6}
                className="input-field"
                placeholder="At least 6 characters"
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
            <label className="input-label" htmlFor="adminConfirmPassword">
              <Lock size={14} /> Confirm New Admin Password *
            </label>
            <input
              id="adminConfirmPassword"
              type={showPass ? 'text' : 'password'}
              minLength={6}
              className="input-field"
              placeholder="Repeat new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>
        </>
      )}

      <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={loading}>
          Cancel
        </button>
        {effectiveMode && (
          <button
            type="submit"
            className="btn btn-primary"
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            {loading ? (
              <>
                <RefreshCw size={15} className="animate-spin" />
                <span>Resetting...</span>
              </>
            ) : (
              <>
                <ShieldCheck size={15} />
                <span>Reset Admin Password</span>
              </>
            )}
          </button>
        )}
      </div>
    </form>
  );
}
