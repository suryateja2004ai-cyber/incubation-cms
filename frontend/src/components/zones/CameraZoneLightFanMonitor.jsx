// src/components/zones/CameraZoneLightFanMonitor.jsx
// Read-Only 3x3 Camera Zones & Lights/Fans On-Off Watch Dashboard
// Strictly accessible ONLY to Primary Admin ('admin') and Substitute Admin ('substitute_admin').
// Watch-only view: displays live camera feed with 3x3 zone grid overlay + per-zone Light (ON/OFF) & Fan (ON/OFF) states.

import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Lightbulb,
  Fan,
  Users,
  Clock,
  Cpu,
  Wifi,
  WifiOff,
  RefreshCw,
  Video,
  VideoOff,
  ShieldAlert,
  Usb,
} from 'lucide-react';
import CameraDeviceSelector from '../biometrics/CameraDeviceSelector';
import {
  getSavedCameraSelection,
  openCameraStream,
  formatCameraError,
} from '../../utils/cameraDevices';
import { apiUrl } from '../../utils/apiConfig';

const DEFAULT_ZONES = [
  { id: 'Z1', name: 'Workstation Area 1', row: 0, col: 0, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'physical', physical_pin: 22, vacancy_remaining_seconds: 0 },
  { id: 'Z2', name: 'Workstation Area 2', row: 0, col: 1, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z3', name: 'Equipment Bench 1', row: 0, col: 2, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'physical', physical_pin: 23, vacancy_remaining_seconds: 0 },
  { id: 'Z4', name: 'Component Storage', row: 1, col: 0, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z5', name: 'Central Assembly Lab', row: 1, col: 1, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z6', name: 'Testing & QA Station', row: 1, col: 2, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z7', name: 'Soldering Bay', row: 2, col: 0, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z8', name: 'Inspection Area', row: 2, col: 1, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'simulated', physical_pin: null, vacancy_remaining_seconds: 0 },
  { id: 'Z9', name: 'Lab Entry & Exit', row: 2, col: 2, occupied: false, occupant_count: 0, light_state: 'OFF', fan_state: 'OFF', mode: 'AUTO', device_type: 'physical', physical_pin: 23, vacancy_remaining_seconds: 0 },
];

export default function CameraZoneLightFanMonitor({ currentUser }) {
  const role = (currentUser?.role || '').trim().toLowerCase();
  const isStrictAdminOrSubAdmin = role === 'admin' || role === 'substitute_admin';

  const [zones, setZones] = useState(DEFAULT_ZONES);
  const [summary, setSummary] = useState({
    total_zones: 9,
    lights_on: 0,
    lights_off: 9,
    fans_on: 0,
    fans_off: 9,
    occupied_zones: 0,
    people_count: 0,
  });
  const [cameraInfo, setCameraInfo] = useState({ online: false, fps: 0 });
  const [esp32Info, setEsp32Info] = useState({ online: false, relay1: 'OFF', relay2: 'OFF' });
  const [hardwareConnected, setHardwareConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState('');
  const [showGridOverlay, setShowGridOverlay] = useState(true);
  const [streamError, setStreamError] = useState(false);
  const [streamNonce, setStreamNonce] = useState(0);

  // Optional local browser webcam preview (purely visual read-only 3x3 overlay when lab server feed is standby)
  const [localWebcamActive, setLocalWebcamActive] = useState(false);
  const [localWebcamError, setLocalWebcamError] = useState('');
  const [selectedCameraId, setSelectedCameraId] = useState(() => getSavedCameraSelection());
  const [comPorts, setComPorts] = useState([]);
  const [scanningComPorts, setScanningComPorts] = useState(false);
  const videoRef = useRef(null);
  const mediaStreamRef = useRef(null);

  async function scanComPorts() {
    setScanningComPorts(true);
    try {
      const res = await fetch('/api/hardware/com-ports');
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setComPorts(data.ports || []);
      }
    } catch (_) {
    } finally {
      setScanningComPorts(false);
    }
  }

  const authToken =
    typeof localStorage !== 'undefined' ? localStorage.getItem('vrsec_auth_token') || '' : '';

  useEffect(() => {
    if (!isStrictAdminOrSubAdmin) return;
    let isMounted = true;

    async function pollZoneStatus() {
      try {
        const token = typeof localStorage !== 'undefined' ? localStorage.getItem('vrsec_auth_token') : null;
        const res = await fetch('/api/zones/live', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted || !data?.success) return;

        if (Array.isArray(data.zones) && data.zones.length === 9) {
          setZones(data.zones);
        }
        if (data.summary) setSummary(data.summary);
        if (data.camera) {
          setCameraInfo(data.camera);
          if (data.camera.online) setStreamError(false);
        }
        if (data.esp32) setEsp32Info(data.esp32);
        setHardwareConnected(Boolean(data.hardware_connected));
        setLastUpdated(new Date().toLocaleTimeString());
      } catch (_) {
        // Silent retry on transient polling failure
      }
    }

    pollZoneStatus();
    scanComPorts();
    const timer = setInterval(pollZoneStatus, 1000);
    return () => {
      isMounted = false;
      clearInterval(timer);
    };
  }, [isStrictAdminOrSubAdmin]);

  // Clean up local webcam stream on unmount or toggle off
  useEffect(() => {
    return () => {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
    };
  }, []);

  async function toggleLocalWebcamPreview(overrideDeviceId = null) {
    setLocalWebcamError('');
    const targetId =
      typeof overrideDeviceId === 'string' && overrideDeviceId
        ? overrideDeviceId
        : selectedCameraId || 'facing:user';

    if (localWebcamActive && typeof overrideDeviceId !== 'string') {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
      setLocalWebcamActive(false);
      return;
    }

    try {
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      }
      const stream = await openCameraStream({ deviceId: targetId, width: 640, height: 480 });
      mediaStreamRef.current = stream;
      setLocalWebcamActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 60);
    } catch (err) {
      setLocalWebcamError(formatCameraError(err));
    }
  }

  if (!isStrictAdminOrSubAdmin) {
    return (
      <div className="card" style={{ margin: '1.5rem 0', border: '1px solid #fecaca', background: '#fef2f2' }}>
        <div className="card-body" style={{ textAlign: 'center', padding: '2.5rem 1.5rem' }}>
          <ShieldAlert size={44} color="#dc2626" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#991b1b', marginBottom: '0.4rem' }}>
            Restricted to Admin &amp; Sub-Admin Only
          </h3>
          <p style={{ fontSize: '0.88rem', color: '#7f1d1d', margin: 0 }}>
            Live 3×3 Camera Zones &amp; Lights/Fans status monitoring is exclusively visible in Administrator and Substitute Admin logins.
          </p>
        </div>
      </div>
    );
  }

  const cctvStreamUrl = apiUrl(
    authToken
      ? `/api/zones/cctv-stream?token=${encodeURIComponent(authToken)}&v=${streamNonce}`
      : `/api/zones/cctv-stream?v=${streamNonce}`
  );

  return (
    <div
      className="card"
      style={{
        marginBottom: '1.5rem',
        border: '1px solid #c7d2fe',
        boxShadow: 'var(--shadow-sm)',
        borderRadius: 'var(--radius-lg)',
        background: '#ffffff',
      }}
    >
      {/* Header */}
      <div
        className="card-header flex-between"
        style={{
          borderBottom: '1px solid var(--neutral-200)',
          padding: '1rem 1.25rem',
          background: 'linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%)',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: '10px',
              background: '#1e3a8a',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Camera size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: '1.08rem', fontWeight: 800, margin: 0, color: 'var(--neutral-900)' }}>
                Camera 3×3 Zones — Lights &amp; Fans Live Monitor
              </h3>
              <span
                className="badge"
                style={{
                  background: '#e0e7ff',
                  color: '#3730a3',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                }}
              >
                Read-Only Watch (Admin &amp; Sub-Admin)
              </span>
            </div>
            <p className="text-muted" style={{ fontSize: '0.78rem', margin: '0.15rem 0 0' }}>
              Watch live 3×3 lab zones (Z1–Z9) and see which Light and Fan is currently ON or OFF.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {hardwareConnected && cameraInfo.online ? (
            <span className="badge badge-success text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Wifi size={12} /> Camera Online ({Number(cameraInfo.fps || 0).toFixed(1)} FPS)
            </span>
          ) : (
            <span className="badge badge-warning text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <WifiOff size={12} /> Lab Camera Standby
            </span>
          )}

          <span className="badge badge-primary text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <Lightbulb size={12} /> Lights ON: {summary.lights_on} / 9
          </span>

          <span
            className="badge text-xs"
            style={{
              background: '#e0f2fe',
              color: '#0369a1',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontWeight: 700,
            }}
          >
            <Fan size={12} /> Fans ON: {summary.fans_on} / 9
          </span>

          {lastUpdated && (
            <span className="text-xs text-muted" style={{ fontFamily: 'monospace' }}>
              {lastUpdated}
            </span>
          )}
        </div>
      </div>

      <div className="card-body" style={{ padding: '1.25rem' }}>
        {/* Main Two-Column Grid: Camera 3x3 Overlay + 3x3 Lights & Fans Matrix */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: '1.35rem',
            marginBottom: '1.35rem',
          }}
        >
          {/* LEFT: LIVE CAMERA FEED WITH 3x3 OVERLAY */}
          <div>
            <div className="flex-between" style={{ marginBottom: '0.6rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0, color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Video size={15} /> Live Camera Feed (3×3 Zone Overlay)
              </h4>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <CameraDeviceSelector
                  value={selectedCameraId}
                  onChange={async (nextId) => {
                    setSelectedCameraId(nextId);
                    if (localWebcamActive) {
                      await toggleLocalWebcamPreview(nextId);
                    }
                  }}
                  compact={true}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowGridOverlay((v) => !v)}
                  style={{ fontSize: '0.73rem', padding: '0.25rem 0.55rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  {showGridOverlay ? <EyeOff size={13} /> : <Eye size={13} />}
                  {showGridOverlay ? 'Hide 3×3 Grid' : 'Show 3×3 Grid'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    setStreamError(false);
                    setStreamNonce((n) => n + 1);
                  }}
                  style={{ fontSize: '0.73rem', padding: '0.25rem 0.55rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                  title="Reconnect live lab CCTV stream"
                >
                  <RefreshCw size={13} /> Reconnect
                </button>
              </div>
            </div>

            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16/10',
                background: '#0f172a',
                borderRadius: '10px',
                overflow: 'hidden',
                border: '1.5px solid #1e293b',
              }}
            >
              {/* Priority 1: Local Webcam Preview if toggled by Admin/Sub-Admin */}
              {localWebcamActive ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : hardwareConnected && cameraInfo.online && !streamError ? (
                /* Priority 2: Server Lab Camera MJPEG Stream */
                <img
                  src={cctvStreamUrl}
                  alt="Smart Lab 3x3 Camera Stream"
                  onError={() => setStreamError(true)}
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              ) : (
                /* Standby State */
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#cbd5e1',
                    textAlign: 'center',
                    padding: '1.25rem',
                    background: 'radial-gradient(circle at center, #1e293b 0%, #090d16 100%)',
                  }}
                >
                  <VideoOff size={34} color="#64748b" style={{ marginBottom: '0.6rem' }} />
                  <div style={{ fontWeight: 700, fontSize: '0.92rem', color: '#f1f5f9' }}>
                    Lab Camera Feed in Standby
                  </div>
                  <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '0.25rem', maxWidth: '300px' }}>
                    Run <code>start_zone_monitor.bat</code> on the lab server to stream live CCTV frames &amp; zone occupancy.
                  </div>
                </div>
              )}

              {/* 3x3 Zone Grid Overlay on top of Video */}
              {showGridOverlay && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gridTemplateRows: 'repeat(3, 1fr)',
                    pointerEvents: 'none',
                  }}
                >
                  {zones.map((z) => {
                    const lightOn = z.light_state === 'ON';
                    const fanOn = z.fan_state === 'ON';
                    return (
                      <div
                        key={z.id}
                        style={{
                          border: z.occupied
                            ? '1.5px solid rgba(56, 189, 248, 0.9)'
                            : '1px solid rgba(255, 255, 255, 0.28)',
                          background: z.occupied ? 'rgba(14, 165, 233, 0.14)' : 'transparent',
                          padding: '0.3rem 0.35rem',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              color: '#ffffff',
                              background: 'rgba(15, 23, 42, 0.72)',
                              padding: '0.08rem 0.3rem',
                              borderRadius: '4px',
                            }}
                          >
                            {z.id}
                          </span>
                          {z.occupied && (
                            <span
                              style={{
                                fontSize: '0.6rem',
                                fontWeight: 700,
                                color: '#ecfdf5',
                                background: 'rgba(22, 163, 74, 0.85)',
                                padding: '0.05rem 0.25rem',
                                borderRadius: '4px',
                              }}
                            >
                              {z.occupant_count || 1}P
                            </span>
                          )}
                        </div>

                        <div style={{ display: 'flex', gap: '0.2rem', flexWrap: 'wrap' }}>
                          <span
                            style={{
                              fontSize: '0.6rem',
                              fontWeight: 700,
                              padding: '0.06rem 0.28rem',
                              borderRadius: '3px',
                              background: lightOn ? 'rgba(22, 163, 74, 0.88)' : 'rgba(15, 23, 42, 0.7)',
                              color: lightOn ? '#ffffff' : '#cbd5e1',
                            }}
                          >
                            L:{lightOn ? 'ON' : 'OFF'}
                          </span>
                          <span
                            style={{
                              fontSize: '0.6rem',
                              fontWeight: 700,
                              padding: '0.06rem 0.28rem',
                              borderRadius: '3px',
                              background: fanOn ? 'rgba(2, 132, 199, 0.9)' : 'rgba(15, 23, 42, 0.7)',
                              color: fanOn ? '#ffffff' : '#cbd5e1',
                            }}
                          >
                            F:{fanOn ? 'ON' : 'OFF'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="text-xs text-muted">
                ESP32 Relays: <strong>R1 ({esp32Info.relay1 || 'OFF'})</strong> • <strong>R2 ({esp32Info.relay2 || 'OFF'})</strong>
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={toggleLocalWebcamPreview}
                style={{ fontSize: '0.73rem', padding: '0.25rem 0.6rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <Camera size={13} />
                {localWebcamActive ? 'Stop Local Webcam Preview' : 'Preview Local Webcam (3×3 View)'}
              </button>
            </div>
            {localWebcamError && (
              <div style={{ fontSize: '0.74rem', color: '#dc2626', marginTop: '0.25rem' }}>{localWebcamError}</div>
            )}
          </div>

          {/* RIGHT: 3x3 MATRIX STATUS CARDS (WATCH LIGHT & FAN ON/OFF) */}
          <div>
            <div className="flex-between" style={{ marginBottom: '0.6rem' }}>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 700, margin: 0, color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Users size={15} /> 3×3 Lab Zones Status (Lights &amp; Fans ON/OFF)
              </h4>
              <span className="text-xs text-muted">
                Occupied: <strong>{summary.occupied_zones} / 9</strong>
              </span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: '0.55rem',
                background: '#f8fafc',
                padding: '0.65rem',
                borderRadius: '10px',
                border: '1px solid var(--neutral-200)',
              }}
            >
              {zones.map((z) => {
                const isLightOn = z.light_state === 'ON';
                const isFanOn = z.fan_state === 'ON';
                const isPhysical = z.device_type === 'physical';
                const anyActive = isLightOn || isFanOn;

                return (
                  <div
                    key={z.id}
                    style={{
                      borderRadius: '8px',
                      border: anyActive
                        ? '1.5px solid #10b981'
                        : z.occupied
                        ? '1.5px solid #0284c7'
                        : '1px solid #cbd5e1',
                      background: anyActive ? '#f0fdf4' : z.occupied ? '#f0f9ff' : '#ffffff',
                      padding: '0.55rem',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '0.35rem',
                    }}
                  >
                    <div className="flex-between">
                      <span style={{ fontWeight: 800, fontSize: '0.86rem', color: '#0f172a' }}>{z.id}</span>
                      <span
                        style={{
                          fontSize: '0.58rem',
                          fontWeight: 700,
                          padding: '0.08rem 0.28rem',
                          borderRadius: '4px',
                          background: isPhysical ? '#dbeafe' : '#f1f5f9',
                          color: isPhysical ? '#1d4ed8' : '#64748b',
                        }}
                      >
                        {isPhysical && z.physical_pin ? `GPIO ${z.physical_pin}` : 'SIM'}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.66rem', color: '#475569', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={z.name}>
                      {z.name}
                    </div>

                    {/* Light ON/OFF Pill */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.35rem',
                        borderRadius: '5px',
                        background: isLightOn ? '#dcfce7' : '#f1f5f9',
                        color: isLightOn ? '#15803d' : '#64748b',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                        <Lightbulb size={12} /> Light
                      </span>
                      <span>{isLightOn ? 'ON' : 'OFF'}</span>
                    </div>

                    {/* Fan ON/OFF Pill */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.35rem',
                        borderRadius: '5px',
                        background: isFanOn ? '#e0f2fe' : '#f1f5f9',
                        color: isFanOn ? '#0369a1' : '#64748b',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.22rem' }}>
                        <Fan size={12} /> Fan
                      </span>
                      <span>{isFanOn ? 'ON' : 'OFF'}</span>
                    </div>

                    <div style={{ fontSize: '0.62rem', color: z.occupied ? '#0369a1' : '#94a3b8', fontWeight: z.occupied ? 700 : 500 }}>
                      {z.occupied
                        ? `● Occupied (${z.occupant_count || 1})`
                        : z.vacancy_timer_active
                        ? `⏳ OFF in ${z.vacancy_remaining_seconds}s`
                        : '○ Empty'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* BOTTOM: ZONE-BY-ZONE SUMMARY TABLE */}
        <div style={{ borderTop: '1px solid var(--neutral-200)', paddingTop: '1rem' }}>
          <h4 style={{ fontSize: '0.88rem', fontWeight: 700, marginBottom: '0.6rem', color: 'var(--neutral-800)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Cpu size={15} /> Zone-Wise Lights &amp; Fans Live Status (Z1–Z9)
          </h4>
          <div className="table-responsive">
            <table className="table" style={{ width: '100%', fontSize: '0.8rem', margin: 0 }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  <th>Zone</th>
                  <th>Area / Section</th>
                  <th>Occupancy</th>
                  <th>Light Status</th>
                  <th>Fan Status</th>
                  <th>Mode</th>
                  <th>Hardware Link</th>
                </tr>
              </thead>
              <tbody>
                {zones.map((z) => {
                  const isLightOn = z.light_state === 'ON';
                  const isFanOn = z.fan_state === 'ON';
                  return (
                    <tr key={z.id}>
                      <td style={{ fontWeight: 800 }}>{z.id}</td>
                      <td>{z.name}</td>
                      <td>
                        {z.occupied ? (
                          <span style={{ color: '#15803d', fontWeight: 700 }}>
                            ● Occupied ({z.occupant_count || 1})
                          </span>
                        ) : z.vacancy_timer_active ? (
                          <span style={{ color: '#b45309', fontWeight: 600 }}>
                            ⏳ Grace ({z.vacancy_remaining_seconds}s)
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>○ Empty</span>
                        )}
                      </td>
                      <td>
                        <span
                          style={{
                            fontWeight: 800,
                            padding: '0.18rem 0.5rem',
                            borderRadius: '4px',
                            background: isLightOn ? '#dcfce7' : '#f1f5f9',
                            color: isLightOn ? '#15803d' : '#64748b',
                          }}
                        >
                          {isLightOn ? 'ON' : 'OFF'}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontWeight: 800,
                            padding: '0.18rem 0.5rem',
                            borderRadius: '4px',
                            background: isFanOn ? '#e0f2fe' : '#f1f5f9',
                            color: isFanOn ? '#0369a1' : '#64748b',
                          }}
                        >
                          {isFanOn ? 'ON' : 'OFF'}
                        </span>
                      </td>
                      <td className="text-xs text-muted">{z.mode || 'AUTO'}</td>
                      <td className="text-xs">
                        {z.device_type === 'physical' && z.physical_pin ? (
                          <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                            ESP32 GPIO {z.physical_pin}
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Simulated Zone</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* BOTTOM: AUTO-DETECTED PC SERIAL / COM PORT HARDWARE */}
        <div
          style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            background: '#f8fafc',
            borderRadius: '8px',
            border: '1px solid #cbd5e1',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.6rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <Usb size={16} color="#1e3a8a" />
            <strong style={{ fontSize: '0.82rem', color: '#0f172a' }}>Connected PC Serial / COM Ports:</strong>
            {comPorts.length === 0 ? (
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                No USB-Serial hardware (ESP32 / Arduino / Scanner) detected right now
              </span>
            ) : (
              comPorts.map((p) => (
                <span
                  key={p.port}
                  className="badge badge-info"
                  style={{ fontSize: '0.74rem', fontFamily: 'monospace' }}
                  title={p.hwid || p.description}
                >
                  {p.port} · {p.device_category}
                </span>
              ))
            )}
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={scanComPorts}
            disabled={scanningComPorts}
            style={{ fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
          >
            <RefreshCw size={12} className={scanningComPorts ? 'spin' : ''} />
            {scanningComPorts ? 'Scanning...' : 'Scan COM Ports'}
          </button>
        </div>
      </div>
    </div>
  );
}
