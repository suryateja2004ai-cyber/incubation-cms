import React, { useEffect, useState, useCallback } from 'react';
import { Camera, RefreshCw, SwitchCamera, AlertTriangle } from 'lucide-react';
import {
  listVideoInputDevices,
  isSecureCameraContext,
  saveCameraSelection,
} from '../../utils/cameraDevices';

/**
 * Reusable Multi-Camera Dropdown & Flip Control
 * Detects all PC built-in + external USB webcams automatically (via MediaDevices.enumerateDevices)
 * and lets mobile users toggle Front ('facing:user') vs Back ('facing:environment') cameras.
 */
export default function CameraDeviceSelector({
  value = 'facing:user',
  onChange,
  onDevicesLoaded,
  disabled = false,
  compact = false,
}) {
  const [devices, setDevices] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const secureContext = isSecureCameraContext();

  const refreshDevices = useCallback(async () => {
    setRefreshing(true);
    try {
      const list = await listVideoInputDevices();
      setDevices(list);
      if (onDevicesLoaded) onDevicesLoaded(list);
    } finally {
      setRefreshing(false);
    }
  }, [onDevicesLoaded]);

  useEffect(() => {
    refreshDevices();
    if (navigator?.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', refreshDevices);
      return () => navigator.mediaDevices.removeEventListener('devicechange', refreshDevices);
    }
    return undefined;
  }, [refreshDevices]);

  function handleSelect(nextVal) {
    saveCameraSelection(nextVal);
    if (onChange) onChange(nextVal, devices);
  }

  function handleFlipOrCycle() {
    if (devices.length > 1) {
      const idx = devices.findIndex((d) => d.deviceId === value);
      const nextDev = devices[(idx + 1) % devices.length];
      if (nextDev?.deviceId) {
        handleSelect(nextDev.deviceId);
        return;
      }
    }
    const nextFacing = value === 'facing:environment' ? 'facing:user' : 'facing:environment';
    handleSelect(nextFacing);
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.35rem',
          flexWrap: 'wrap',
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          padding: compact ? '0.25rem 0.45rem' : '0.35rem 0.6rem',
        }}
      >
        <Camera size={14} style={{ color: '#1e3a8a', flexShrink: 0 }} />
        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155' }}>Camera:</span>

        <select
          value={value}
          onChange={(e) => handleSelect(e.target.value)}
          disabled={disabled}
          title="Select connected PC USB webcam or Phone Front/Back camera"
          style={{
            border: '1px solid #cbd5e1',
            background: '#ffffff',
            borderRadius: '6px',
            padding: '0.2rem 0.45rem',
            fontSize: '0.76rem',
            fontWeight: 600,
            color: '#0f172a',
            maxWidth: compact ? '185px' : '240px',
            cursor: disabled ? 'not-allowed' : 'pointer',
          }}
        >
          <option value="facing:user">Front / Default Camera (Selfie)</option>
          <option value="facing:environment">Phone Back Camera (Rear)</option>
          {devices.length > 0 && (
            <optgroup label={`Detected Connected Cameras (${devices.length})`}>
              {devices.map((d) => (
                <option key={d.deviceId || d.label} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </optgroup>
          )}
        </select>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleFlipOrCycle}
          disabled={disabled}
          title="Switch Front / Back or Cycle Connected USB Cameras"
          style={{ padding: '0.2rem 0.45rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
        >
          <SwitchCamera size={13} /> Flip
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={refreshDevices}
          disabled={disabled || refreshing}
          title="Re-scan connected USB / built-in cameras"
          style={{ padding: '0.2rem 0.4rem', fontSize: '0.72rem' }}
        >
          <RefreshCw size={12} className={refreshing ? 'spin' : ''} />
        </button>
      </div>

      {!secureContext && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: '0.72rem',
            color: '#92400e',
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: '6px',
            padding: '0.3rem 0.55rem',
          }}
        >
          <AlertTriangle size={13} style={{ flexShrink: 0 }} />
          <span>
            Phone cameras over campus Wi-Fi require HTTPS. Run <code>python backend/main.py --https</code> and open the HTTPS URL.
          </span>
        </div>
      )}
    </div>
  );
}
