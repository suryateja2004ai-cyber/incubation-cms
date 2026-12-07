// src/pages/admin/ControlTab.jsx
// Power Consumption Section in the laboratory (Admin & Substitute Admin)
// Focuses exclusively on laboratory electrical power monitoring, consumption metrics, and tariff analytics.

import React, { useState, useEffect } from 'react';
import {
  Zap,
  RefreshCw,
  Database,
  IndianRupee,
  Clock,
  Activity,
  Layers,
} from 'lucide-react';
import {
  getPowerMonitoringStats,
  subscribeToDb,
} from '../../db/database';
import CameraZoneLightFanMonitor from '../../components/zones/CameraZoneLightFanMonitor';

export default function ControlTab({ currentUser, onToast }) {
  const [powerStats, setPowerStats] = useState(null);
  const [isSyncing, setIsSyncing] = useState(false);

  const normalizedRole = (currentUser?.role || '').trim().toLowerCase();
  const isStrictAdminOrSubAdmin =
    normalizedRole === 'admin' || normalizedRole === 'substitute_admin';

  const isAdminOrSubstitute =
    normalizedRole === 'admin' ||
    normalizedRole === 'substitute_admin' ||
    normalizedRole === 'sir' ||
    !currentUser?.role;

  useEffect(() => {
    loadData();
    const unsubscribe = subscribeToDb(() => loadData());
    return () => unsubscribe();
  }, [currentUser]);

  function loadData() {
    try {
      const stats = getPowerMonitoringStats(currentUser?.role || 'admin');
      setPowerStats(stats);
      if (stats && Array.isArray(stats.devices)) {
        syncPowerToPostgres(stats.devices, false);
      }
    } catch (e) {
      console.warn('Power stats read error:', e);
    }
  }

  async function syncPowerToPostgres(deviceList, showToastNotice = false) {
    const list = deviceList || powerStats?.devices;
    if (!list || list.length === 0) return;
    setIsSyncing(true);
    try {
      const res = await fetch('/api/power-consumption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ devices: list }),
      });
      if (res.ok && showToastNotice && onToast) {
        onToast('Laboratory power consumption records synchronized with PostgreSQL.');
      }
    } catch (err) {
      console.warn('[PostgreSQL Sync] Power consumption sync warning:', err);
    } finally {
      setIsSyncing(false);
    }
  }

  if (!isAdminOrSubstitute) {
    return (
      <div className="page-container" style={{ padding: '2rem 1.5rem', textAlign: 'center' }}>
        <p className="text-muted">Access to laboratory power consumption records is restricted to administrators.</p>
      </div>
    );
  }

  const tariff = powerStats?.tariffPerKwh || 7.5;
  const devices = powerStats?.devices || powerStats?.deviceStats || [];

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header */}
      <div className="flex-between" style={{ marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h2 style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--neutral-900)' }}>
            Power Consumption Section in the laboratory
          </h2>
          <p className="text-muted" style={{ fontSize: '0.88rem', marginTop: '0.2rem' }}>
            Monitors real-time electricity draw, operational hours, and monthly energy cost metrics for incubation laboratory equipment.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <span className="badge badge-primary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}>
            Tariff Rate: ₹{tariff} / kWh
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => syncPowerToPostgres(devices, true)}
            disabled={isSyncing}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
            {isSyncing ? 'Syncing...' : 'Sync to Database'}
          </button>
        </div>
      </div>

      {/* KPI METRIC CARDS */}
      <div className="stats-grid" style={{ marginBottom: '1.5rem' }}>
        {/* Today's Consumption */}
        <div className="stat-card" style={{ borderLeft: '4px solid #3b82f6', background: 'linear-gradient(135deg, #ffffff 0%, #eff6ff 100%)' }}>
          <div className="stat-card-left">
            <span className="stat-label">Today's Consumption</span>
            <span className="stat-value" style={{ color: '#1d4ed8' }}>
              {powerStats?.totalDailyKwh || 0} <small style={{ fontSize: '0.95rem' }}>kWh</small>
            </span>
            <span className="stat-subtext" style={{ color: '#1e40af' }}>
              Estimated: ₹{((powerStats?.totalDailyKwh || 0) * tariff).toFixed(2)}
            </span>
          </div>
          <div className="stat-icon-wrapper" style={{ background: '#dbeafe', color: '#1d4ed8' }}>
            <Zap size={24} />
          </div>
        </div>

        {/* This Week */}
        <div className="stat-card" style={{ borderLeft: '4px solid #10b981', background: 'linear-gradient(135deg, #ffffff 0%, #ecfdf5 100%)' }}>
          <div className="stat-card-left">
            <span className="stat-label">This Week</span>
            <span className="stat-value" style={{ color: '#047857' }}>
              {powerStats?.totalWeeklyKwh || 0} <small style={{ fontSize: '0.95rem' }}>kWh</small>
            </span>
            <span className="stat-subtext" style={{ color: '#065f46' }}>
              Estimated: ₹{((powerStats?.totalWeeklyKwh || 0) * tariff).toFixed(2)}
            </span>
          </div>
          <div className="stat-icon-wrapper" style={{ background: '#d1fae5', color: '#047857' }}>
            <Clock size={24} />
          </div>
        </div>

        {/* This Month */}
        <div className="stat-card" style={{ borderLeft: '4px solid #8b5cf6', background: 'linear-gradient(135deg, #ffffff 0%, #f5f3ff 100%)' }}>
          <div className="stat-card-left">
            <span className="stat-label">This Month</span>
            <span className="stat-value" style={{ color: '#6d28d9' }}>
              {powerStats?.totalMonthlyKwh || 0} <small style={{ fontSize: '0.95rem' }}>kWh</small>
            </span>
            <span className="stat-subtext" style={{ color: '#5b21b6', fontWeight: 700 }}>
              Est. Bill: ₹{powerStats?.totalEstimatedCostMonthly || powerStats?.estimatedMonthlyCostInr || 0}
            </span>
          </div>
          <div className="stat-icon-wrapper" style={{ background: '#ede9fe', color: '#6d28d9' }}>
            <IndianRupee size={24} />
          </div>
        </div>

        {/* Year to Date */}
        <div className="stat-card" style={{ borderLeft: '4px solid #f59e0b', background: 'linear-gradient(135deg, #ffffff 0%, #fffbeb 100%)' }}>
          <div className="stat-card-left">
            <span className="stat-label">Year to Date</span>
            <span className="stat-value" style={{ color: '#b45309' }}>
              {powerStats?.totalYearlyKwh || 0} <small style={{ fontSize: '0.95rem' }}>kWh</small>
            </span>
            <span className="stat-subtext" style={{ color: '#92400e' }}>
              Cumulative energy draw
            </span>
          </div>
          <div className="stat-icon-wrapper" style={{ background: '#fef3c7', color: '#b45309' }}>
            <Activity size={24} />
          </div>
        </div>
      </div>

      {/* READ-ONLY 3x3 CAMERA ZONES & LIGHTS/FANS MONITOR (STRICTLY ADMIN & SUB-ADMIN ONLY) */}
      {isStrictAdminOrSubAdmin && (
        <CameraZoneLightFanMonitor currentUser={currentUser} />
      )}

      {/* DETAILED POWER CONSUMPTION TABLE */}
      <div className="card" style={{ border: '1px solid #c7d2fe', background: '#ffffff', borderRadius: 'var(--radius-lg)' }}>
        <div className="card-header" style={{ background: '#f8fafc', padding: '1rem 1.25rem', borderBottom: '1px solid var(--neutral-200)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{ width: 36, height: 36, borderRadius: '8px', background: '#ede9fe', color: '#6d28d9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Zap size={20} />
            </div>
            <div>
              <h3 className="card-title" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--neutral-900)' }}>
                Zone & Laboratory Equipment Energy Breakdown
              </h3>
              <p className="text-xs text-muted">
                Detailed load consumption logged per electronic appliance across laboratory zones.
              </p>
            </div>
          </div>

          <span className="badge badge-success" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.75rem' }}>
            <Database size={13} /> Stored in PostgreSQL (public.power_consumption)
          </span>
        </div>

        <div className="card-body" style={{ padding: '0' }}>
          <div className="table-responsive">
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ padding: '0.85rem 1.25rem' }}>Device Name</th>
                  <th>Location / Zone</th>
                  <th>Rated Watts</th>
                  <th>Today (kWh)</th>
                  <th>This Week (kWh)</th>
                  <th>This Month (kWh)</th>
                  <th style={{ textAlign: 'right', paddingRight: '1.25rem' }}>Est. Monthly Cost</th>
                </tr>
              </thead>
              <tbody>
                {devices.length > 0 ? (
                  devices.map((d) => (
                    <tr key={d.id}>
                      <td style={{ fontWeight: 600, padding: '0.85rem 1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }} />
                          {d.name}
                        </div>
                      </td>
                      <td className="text-sm text-muted">{d.location || 'Incubation Lab'}</td>
                      <td>
                        <span className="badge badge-secondary" style={{ fontSize: '0.75rem' }}>
                          {d.powerRatingWatts || 60} W
                        </span>
                      </td>
                      <td>{d.dailyKwh || '0.00'}</td>
                      <td>{d.weeklyKwh || '0.00'}</td>
                      <td style={{ fontWeight: 700 }}>{d.monthlyKwh || '0.00'}</td>
                      <td style={{ fontWeight: 700, color: '#6d28d9', textAlign: 'right', paddingRight: '1.25rem' }}>
                        ₹{d.estimatedCostMonthly || d.estimatedMonthlyCostInr || 0}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: 'var(--neutral-500)' }}>
                      No power consumption device records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
