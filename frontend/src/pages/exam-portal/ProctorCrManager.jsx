import React, { useState, useEffect } from 'react';
import { Award, Search, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { getCrStudents, assignCrRole } from './examApi';

/**
 * Class Representative (CR) Assignment panel for Faculty & Admin.
 * Filters students by Branch + Year + Section and toggles `is_cr` cleanly.
 */
export default function ProctorCrManager({ actorRole = 'faculty', actorId = '' }) {
  const [branch, setBranch] = useState('ECE');
  const [year, setYear] = useState('2');
  const [section, setSection] = useState('A');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [togglingRoll, setTogglingRoll] = useState('');
  const [banner, setBanner] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    loadStudents();
  }, [branch, year, section]);

  async function loadStudents() {
    setLoading(true);
    setError('');
    try {
      const rows = await getCrStudents({ branch, year, section, search });
      setStudents(rows);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggleCr(stud) {
    setBanner('');
    setError('');
    setTogglingRoll(stud.roll_number);
    try {
      const res = await assignCrRole({
        rollNumber: stud.roll_number,
        isCr: !stud.is_cr,
        actorRole,
        actorId,
      });
      setBanner(res.message);
      setStudents((prev) =>
        prev.map((s) =>
          s.roll_number === stud.roll_number ? { ...s, is_cr: res.is_cr } : s
        )
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setTogglingRoll('');
    }
  }

  const visibleStudents = students.filter((s) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      s.roll_number.toLowerCase().includes(q) ||
      (s.student_name || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="card" style={{ padding: '1.35rem', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <UserCheck size={20} color="#4f46e5" /> Class Representative (CR) Assignment
          </h3>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Designate Class Representatives per Branch + Year + Section to upload digital Attendance PDFs for their class.
          </p>
        </div>
      </div>

      {banner && <div className="alert alert-success" style={{ marginBottom: '1rem' }}>{banner}</div>}
      {error && <div className="alert alert-danger" style={{ marginBottom: '1rem' }}>{error}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
        <div>
          <label className="input-label">Branch</label>
          <select className="select-field" value={branch} onChange={(e) => setBranch(e.target.value)}>
            <option value="ALL">All Branches</option>
            <option value="ECE">ECE</option>
            <option value="CSE">CSE</option>
            <option value="IT">IT</option>
            <option value="MECH">MECH</option>
            <option value="CIVIL">CIVIL</option>
            <option value="EEE">EEE</option>
          </select>
        </div>
        <div>
          <label className="input-label">Year</label>
          <select className="select-field" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="">All Years</option>
            <option value="1">1st Year</option>
            <option value="2">2nd Year</option>
            <option value="3">3rd Year</option>
            <option value="4">4th Year</option>
          </select>
        </div>
        <div>
          <label className="input-label">Section</label>
          <select className="select-field" value={section} onChange={(e) => setSection(e.target.value)}>
            <option value="ALL">All Sections</option>
            <option value="A">Sec A</option>
            <option value="B">Sec B</option>
            <option value="C">Sec C</option>
            <option value="D">Sec D</option>
          </select>
        </div>
        <div>
          <label className="input-label">Search Roll / Name</label>
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
            <input
              type="text"
              className="input-field"
              placeholder="Search student..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: '2rem' }}
            />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-muted text-sm" style={{ padding: '1.5rem 0', textAlign: 'center' }}>
          Loading students...
        </div>
      ) : visibleStudents.length === 0 ? (
        <div className="text-muted text-sm" style={{ padding: '1.5rem 0', textAlign: 'center' }}>
          <Users size={28} style={{ opacity: 0.35, margin: '0 auto 0.4rem', display: 'block' }} />
          No registered students found matching this Branch + Year + Section filter.
        </div>
      ) : (
        <div className="table-responsive" style={{ maxHeight: '360px', overflowY: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Roll Number</th>
                <th>Student Name</th>
                <th>Class</th>
                <th>CR Status</th>
                <th style={{ textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleStudents.map((s) => (
                <tr key={s.roll_number}>
                  <td className="font-mono" style={{ fontWeight: 700 }}>{s.roll_number}</td>
                  <td>{s.student_name}</td>
                  <td style={{ fontSize: '0.82rem', color: '#475569' }}>
                    {s.branch} · Yr {s.year} · Sec {s.section}
                  </td>
                  <td>
                    {s.is_cr ? (
                      <span
                        className="badge badge-success"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                      >
                        <Award size={12} /> Designated CR
                      </span>
                    ) : (
                      <span className="badge badge-secondary">Student</span>
                    )}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button
                      type="button"
                      disabled={togglingRoll === s.roll_number}
                      className={`btn btn-sm ${s.is_cr ? 'btn-secondary' : 'btn-primary'}`}
                      onClick={() => handleToggleCr(s)}
                    >
                      {togglingRoll === s.roll_number
                        ? 'Saving...'
                        : s.is_cr
                        ? 'Revoke CR'
                        : 'Assign CR'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
