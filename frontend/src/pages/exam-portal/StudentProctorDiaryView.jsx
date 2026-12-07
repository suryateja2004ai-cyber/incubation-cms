import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  BookOpen,
  Printer,
  RefreshCw,
  Award,
  CheckCircle2,
  FileUp,
  X,
} from 'lucide-react';
import { getStudentProctorDiary } from './examApi';
import ProctorAttendanceUploader from './ProctorAttendanceUploader';

/**
 * Student Unified 8-Column "My Proctor Diary" View:
 * Columns:
 *  1) Month 1 Attendance %
 *  2) Month 2 Attendance %
 *  3) Month 3 Attendance %
 *  4) Final Attendance %
 *  5) Class Test 1 Marks
 *  6) Class Test 2 Marks
 *  7) Sessional 1 Marks
 *  8) Sessional 2 Marks
 * Includes overall attendance average, exam totals, and Print / Save as PDF layout.
 */
export default function StudentProctorDiaryView({ rollNumber }) {
  const [diary, setDiary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showUploader, setShowUploader] = useState(false);

  useEffect(() => {
    loadDiary();
  }, [rollNumber]);

  async function loadDiary() {
    if (!rollNumber) return;
    setLoading(true);
    setError('');
    try {
      const data = await getStudentProctorDiary(rollNumber);
      setDiary(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function formatAtt(val, fractionText = null) {
    if (val === null || val === undefined) return <span style={{ color: '#94a3b8' }}>—</span>;
    const num = Number(val);
    const color = num >= 75 ? '#15803d' : num >= 65 ? '#b45309' : '#b91c1c';
    return (
      <div>
        <div style={{ fontWeight: 700, color }}>{num.toFixed(1)}%</div>
        {fractionText && (
          <div className="font-mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
            ({fractionText})
          </div>
        )}
      </div>
    );
  }

  function formatMarks(val, maxVal) {
    if (val === null || val === undefined) return <span style={{ color: '#94a3b8' }}>—</span>;
    return (
      <span style={{ fontWeight: 700, color: '#0f172a' }}>
        {val}
        {maxVal ? <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}> / {maxVal}</span> : null}
      </span>
    );
  }

  if (loading) {
    return (
      <div className="card" style={{ padding: '2.5rem', textAlign: 'center', background: '#ffffff' }}>
        <RefreshCw size={24} className="animate-spin" style={{ color: '#1e3a8a', margin: '0 auto 0.5rem' }} />
        <div className="text-muted">Loading your unified Proctor Diary...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="alert alert-danger" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <AlertCircle size={18} /> <span>{error}</span>
      </div>
    );
  }

  const student = diary?.student || {};
  const subjects = diary?.subjects || [];
  const summary = diary?.summary || {};

  return (
    <div id="proctor-diary-printable">
      <style>{`
        @media print {
          .proctor-no-print { display: none !important; }
          body { background: #ffffff !important; }
          #proctor-diary-printable { padding: 0 !important; box-shadow: none !important; }
        }
      `}</style>

      <div className="card" style={{ padding: '1.35rem', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px' }}>
        {/* Printable Official Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
            paddingBottom: '1rem',
            marginBottom: '1rem',
            borderBottom: '2px solid #e2e8f0',
          }}
        >
          <div>
            <div style={{ fontSize: '0.74rem', fontWeight: 800, color: '#1e3a8a', letterSpacing: '0.5px', textTransform: 'uppercase' }}>
              VRSEC Autonomous &middot; Student Proctor Diary Record
            </div>
            <h3 style={{ margin: '0.2rem 0 0.35rem', fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BookOpen size={20} color="#1e3a8a" />
              <span>My Proctor Diary</span>
              {student.is_cr && (
                <span className="badge badge-success" style={{ fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                  <Award size={11} /> Class Representative (CR)
                </span>
              )}
            </h3>
            <div style={{ fontSize: '0.86rem', color: '#334155' }}>
              <strong>{student.student_name}</strong> (<code style={{ fontWeight: 700 }}>{student.roll_number}</code>)
              &nbsp;|&nbsp; Class: <strong>{student.branch} · Year {student.year} · Sec {student.section}</strong>
            </div>
          </div>

          <div className="proctor-no-print" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setShowUploader((prev) => !prev)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                background: showUploader ? '#065f46' : '#047857',
                color: '#ffffff',
                border: 'none',
                fontWeight: 700,
              }}
            >
              {showUploader ? <X size={14} /> : <FileUp size={14} />}
              {showUploader ? 'Close Uploader' : 'Upload Attendance PDF'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={loadDiary}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => window.print()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', background: '#1e3a8a' }}
            >
              <Printer size={14} /> Print / Save as PDF
            </button>
          </div>
        </div>

        {/* Inline Cumulative Attendance PDF Uploader Drawer */}
        {showUploader && (
          <div className="proctor-no-print" style={{ marginBottom: '1.25rem' }}>
            <ProctorAttendanceUploader
              uploaderId={student.roll_number || rollNumber}
              uploaderRole="student"
              defaultBranch={student.branch || 'ECE'}
              defaultYear={student.year || 2}
              defaultSection={student.section || 'A'}
              lockClassScope={true}
              onPublished={() => {
                setShowUploader(false);
                loadDiary();
              }}
            />
          </div>
        )}

        {/* Overall Highlights Ribbon */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Overall Attendance Avg</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: (summary.overall_attendance_avg || 0) >= 75 ? '#15803d' : '#1e293b', marginTop: '0.15rem' }}>
              {summary.overall_attendance_avg !== null && summary.overall_attendance_avg !== undefined
                ? `${summary.overall_attendance_avg}%`
                : '—'}
            </div>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Subjects Listed</div>
            <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#0f172a', marginTop: '0.15rem' }}>
              {subjects.length}
            </div>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Class Tests Total</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#1e3a8a', marginTop: '0.15rem' }}>
              CT1: {summary.class_test_1_total ?? '—'} &nbsp;|&nbsp; CT2: {summary.class_test_2_total ?? '—'}
            </div>
          </div>
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Sessionals Total</div>
            <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#047857', marginTop: '0.15rem' }}>
              S1: {summary.sessional_1_total ?? '—'} &nbsp;|&nbsp; S2: {summary.sessional_2_total ?? '—'}
            </div>
          </div>
        </div>

        {/* Unified 8-Column Proctor Diary Table */}
        {subjects.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: '#64748b' }}>
            <BookOpen size={36} style={{ opacity: 0.3, margin: '0 auto 0.6rem', display: 'block' }} />
            <div style={{ fontWeight: 700, color: '#334155' }}>No attendance or exam records yet for {student.branch} Year {student.year} Sec {student.section}</div>
            <div style={{ fontSize: '0.84rem', marginTop: '0.25rem' }}>
              Click <strong>Upload Attendance PDF</strong> above to upload your class Cumulative Attendance PDF (Month 1–Final), or submit exam marks once published by faculty.
            </div>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table" style={{ width: '100%', fontSize: '0.85rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: '#eff6ff', color: '#1e3a8a' }}>
                  <th style={{ minWidth: '175px' }}>Subject</th>
                  <th style={{ textAlign: 'center' }}>1. Month 1 Att %</th>
                  <th style={{ textAlign: 'center' }}>2. Month 2 Att %</th>
                  <th style={{ textAlign: 'center' }}>3. Month 3 Att %</th>
                  <th style={{ textAlign: 'center' }}>4. Final Att %</th>
                  <th style={{ textAlign: 'center' }}>5. Class Test 1</th>
                  <th style={{ textAlign: 'center' }}>6. Class Test 2</th>
                  <th style={{ textAlign: 'center' }}>7. Sessional 1</th>
                  <th style={{ textAlign: 'center' }}>8. Sessional 2</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((sub) => (
                  <tr key={sub.subject_code}>
                    <td>
                      <div className="font-mono" style={{ fontWeight: 800, color: '#1e3a8a', fontSize: '0.82rem' }}>
                        {sub.subject_code}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                        {sub.subject_name}
                      </div>
                    </td>
                    <td style={{ textAlign: 'center' }}>{formatAtt(sub.month_1, sub.month_1_fraction)}</td>
                    <td style={{ textAlign: 'center' }}>{formatAtt(sub.month_2, sub.month_2_fraction)}</td>
                    <td style={{ textAlign: 'center' }}>{formatAtt(sub.month_3, sub.month_3_fraction)}</td>
                    <td style={{ textAlign: 'center' }}>{formatAtt(sub.final_attendance, sub.final_attendance_fraction)}</td>
                    <td style={{ textAlign: 'center' }}>{formatMarks(sub.class_test_1, sub.class_test_1_max)}</td>
                    <td style={{ textAlign: 'center' }}>{formatMarks(sub.class_test_2, sub.class_test_2_max)}</td>
                    <td style={{ textAlign: 'center' }}>{formatMarks(sub.sessional_1, sub.sessional_1_max)}</td>
                    <td style={{ textAlign: 'center' }}>{formatMarks(sub.sessional_2, sub.sessional_2_max)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: '#f1f5f9', fontWeight: 800, borderTop: '2px solid #cbd5e1' }}>
                  <td>
                    Overall Average / Totals
                    {summary.overall_attendance_avg !== null && summary.overall_attendance_avg !== undefined && (
                      <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 700 }}>
                        Overall Attendance Avg: {summary.overall_attendance_avg}%
                      </div>
                    )}
                  </td>
                  <td style={{ textAlign: 'center' }}>{formatAtt(summary.month_1_avg, summary.month_1_total_fraction)}</td>
                  <td style={{ textAlign: 'center' }}>{formatAtt(summary.month_2_avg, summary.month_2_total_fraction)}</td>
                  <td style={{ textAlign: 'center' }}>{formatAtt(summary.month_3_avg, summary.month_3_total_fraction)}</td>
                  <td style={{ textAlign: 'center' }}>{formatAtt(summary.final_attendance_avg, summary.final_attendance_total_fraction)}</td>
                  <td style={{ textAlign: 'center' }}>{formatMarks(summary.class_test_1_total, summary.class_test_1_max_total)}</td>
                  <td style={{ textAlign: 'center' }}>{formatMarks(summary.class_test_2_total, summary.class_test_2_max_total)}</td>
                  <td style={{ textAlign: 'center' }}>{formatMarks(summary.sessional_1_total, summary.sessional_1_max_total)}</td>
                  <td style={{ textAlign: 'center' }}>{formatMarks(summary.sessional_2_total, summary.sessional_2_max_total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        <div style={{ marginTop: '0.85rem', fontSize: '0.74rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <CheckCircle2 size={13} color="#047857" />
          <span>Attendance percentages and exam marks are pulled directly from the Exam Marks Portal database.</span>
        </div>
      </div>
    </div>
  );
}
