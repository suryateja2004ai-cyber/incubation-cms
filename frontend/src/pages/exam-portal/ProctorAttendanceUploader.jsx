import React, { useState, useEffect } from 'react';
import {
  FileUp,
  CheckCircle2,
  AlertCircle,
  FileText,
  Upload,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  parseAttendancePdf,
  publishAttendanceRows,
  getPublishedAttendance,
} from './examApi';

const MONTH_PERIODS = ['Month 1', 'Month 2', 'Month 3', 'Final'];

/**
 * Cumulative Digital PDF Attendance Uploader (FastAPI + pdfplumber) for any Class Student & Faculty.
 * Parses VRSEC Cumulative Attendance PDFs containing all course code columns (e.g. 23EC7301, 23EC7302, 23EC7303A...)
 * with per-subject fractions (29/37), unenrolled '-' markers, plus TOTAL and overall %.
 */
export default function ProctorAttendanceUploader({
  uploaderId,
  uploaderRole = 'student', // 'student' | 'faculty'
  defaultBranch = 'ECE',
  defaultYear = 2,
  defaultSection = 'A',
  defaultSubjectCode = '',
  lockClassScope = false,
  onPublished,
}) {
  const [branch, setBranch] = useState(defaultBranch || 'ECE');
  const [year, setYear] = useState(Number(defaultYear) || 2);
  const [section, setSection] = useState(defaultSection || 'A');
  const [monthSlot, setMonthSlot] = useState('Month 1');
  const [pdfFile, setPdfFile] = useState(null);

  // Optional single-subject override only if uploading a legacy single-subject PDF without header course codes
  const [showSingleOverride, setShowSingleOverride] = useState(false);
  const [subjectCode, setSubjectCode] = useState(defaultSubjectCode || '');
  const [subjectName, setSubjectName] = useState('');

  const [parseMode, setParseMode] = useState('cumulative');
  const [previewSubjects, setPreviewSubjects] = useState([]);
  const [previewRows, setPreviewRows] = useState([]);
  const [isParsing, setIsParsing] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [recentRecords, setRecentRecords] = useState([]);

  useEffect(() => {
    setBranch(defaultBranch || 'ECE');
    setYear(Number(defaultYear) || 2);
    setSection(defaultSection || 'A');
  }, [defaultBranch, defaultYear, defaultSection]);

  useEffect(() => {
    loadRecent();
  }, [branch, year, section]);

  async function loadRecent() {
    try {
      const list = await getPublishedAttendance({ branch, year, section });
      setRecentRecords(list);
    } catch {
      // keep silent if empty
    }
  }

  async function handleParsePdf(e) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!pdfFile) {
      setErrorMsg('Please select the computer-generated VRSEC Cumulative Attendance PDF file.');
      return;
    }

    setIsParsing(true);
    try {
      const res = await parseAttendancePdf({
        file: pdfFile,
        branch,
        year,
        section,
        subjectCode: showSingleOverride ? subjectCode.trim().toUpperCase() : '',
        subjectName: showSingleOverride ? subjectName.trim() : '',
        monthSlot,
        uploaderId,
        uploaderRole,
      });
      setParseMode(res.mode || 'cumulative');
      setPreviewSubjects(res.subjects || []);
      setPreviewRows(res.rows || []);
      const subjCount = (res.subjects || []).length;
      setSuccessMsg(
        `Extracted ${res.count} student records across ${subjCount} course code${subjCount === 1 ? '' : 's'} from PDF. Review below and click "Confirm & Publish".`
      );
    } catch (err) {
      setPreviewSubjects([]);
      setPreviewRows([]);
      setErrorMsg(err.message);
    } finally {
      setIsParsing(false);
    }
  }

  function handleUpdateSubjectTitle(code, newTitle) {
    setPreviewSubjects((prev) =>
      prev.map((s) => (s.subject_code === code ? { ...s, subject_name: newTitle } : s))
    );
  }

  function handleRemovePreviewRow(idx) {
    setPreviewRows((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleConfirmPublish() {
    if (previewRows.length === 0) return;
    setErrorMsg('');
    setSuccessMsg('');
    setIsPublishing(true);
    try {
      const normalizedRows = previewRows.map((r) => ({
        roll_number: r.roll_number,
        student_name: r.student_name || '',
        subjects: r.subjects || {},
        total_fraction: r.total_fraction || null,
        total_attended: r.total_attended ?? null,
        total_classes: r.total_classes ?? null,
        overall_percentage: r.overall_percentage ?? r.attendance_percentage ?? null,
      }));
      const res = await publishAttendanceRows({
        branch,
        year,
        section,
        subjectCode: parseMode === 'single' ? previewSubjects[0]?.subject_code : undefined,
        subjectName: parseMode === 'single' ? previewSubjects[0]?.subject_name : undefined,
        monthSlot,
        uploadedBy: uploaderId,
        uploaderRole,
        subjects: previewSubjects,
        rows: normalizedRows,
      });
      setSuccessMsg(res.message);
      setPreviewSubjects([]);
      setPreviewRows([]);
      setPdfFile(null);
      await loadRecent();
      if (onPublished) onPublished(res);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setIsPublishing(false);
    }
  }

  // Group recently published records by Subject Code + Month Slot for quick verification
  const publishedSummary = Object.values(
    recentRecords.reduce((acc, r) => {
      const key = `${r.subject_code}__${r.month_slot}`;
      if (!acc[key]) {
        acc[key] = {
          subject_code: r.subject_code,
          subject_name: r.subject_name,
          month_slot: r.month_slot,
          count: 0,
          uploaded_by: r.uploaded_by,
        };
      }
      acc[key].count += 1;
      return acc;
    }, {})
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="card" style={{ padding: '1.35rem', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <FileUp size={20} color="#1e3a8a" />
            <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
              Upload Cumulative Attendance PDF
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowSingleOverride((prev) => !prev)}
            style={{ fontSize: '0.76rem', color: '#475569' }}
          >
            {showSingleOverride ? 'Hide Single-Subject Override' : 'Legacy Single-Subject PDF?'}
          </button>
        </div>

        <p style={{ margin: '0 0 1.15rem', fontSize: '0.84rem', color: '#64748b' }}>
          Upload the VRSEC combined class Cumulative Attendance <code>.pdf</code> (with course code columns like <code>23EC7301</code>, <code>23EC7302</code>, <code>23EC7303A</code>, <code>TOTAL</code>, and <code>%</code>) for <code>Month 1</code>, <code>Month 2</code>, <code>Month 3</code>, or <code>Final</code>. Electives marked <code>-</code> are automatically excluded per student.
        </p>

        {errorMsg && (
          <div className="alert alert-danger" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={17} /> <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="alert alert-success" style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={17} /> <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleParsePdf}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.85rem', marginBottom: '0.9rem' }}>
            <div>
              <label className="input-label">Branch *</label>
              <select
                className="select-field"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                disabled={lockClassScope}
              >
                <option value="ECE">ECE</option>
                <option value="CSE">CSE</option>
                <option value="IT">IT</option>
                <option value="MECH">MECH</option>
                <option value="CIVIL">CIVIL</option>
                <option value="EEE">EEE</option>
              </select>
            </div>
            <div>
              <label className="input-label">Year *</label>
              <select
                className="select-field"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                disabled={lockClassScope}
              >
                <option value={1}>1st Year</option>
                <option value={2}>2nd Year</option>
                <option value={3}>3rd Year</option>
                <option value={4}>4th Year</option>
              </select>
            </div>
            <div>
              <label className="input-label">Section *</label>
              <select
                className="select-field"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                disabled={lockClassScope}
              >
                <option value="A">Sec A</option>
                <option value="B">Sec B</option>
                <option value="C">Sec C</option>
                <option value="D">Sec D</option>
              </select>
            </div>
            <div>
              <label className="input-label">Period *</label>
              <select
                className="select-field"
                value={monthSlot}
                onChange={(e) => setMonthSlot(e.target.value)}
              >
                {MONTH_PERIODS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          {showSingleOverride && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem', marginBottom: '0.9rem', padding: '0.75rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
              <div>
                <label className="input-label">Subject Code (Single-Subject Only)</label>
                <input
                  type="text"
                  className="input-field font-mono uppercase-input"
                  placeholder="e.g. 23EC7301"
                  value={subjectCode}
                  onChange={(e) => setSubjectCode(e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label className="input-label">Subject Name (Optional)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. Digital Signal Processing"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                />
              </div>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.85rem', alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: '250px' }}>
              <label className="input-label">Cumulative Attendance PDF File (.pdf) *</label>
              <input
                type="file"
                accept=".pdf,application/pdf"
                className="input-field"
                onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                style={{ padding: '0.45rem' }}
                required
              />
            </div>
            <button
              type="submit"
              disabled={isParsing}
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', background: '#1e3a8a', height: '42px' }}
            >
              {isParsing ? <RefreshCw size={15} className="animate-spin" /> : <Upload size={15} />}
              <span>{isParsing ? 'Extracting PDF Courses...' : 'Parse Attendance PDF'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Confirmation Preview Matrix */}
      {previewRows.length > 0 && (
        <div className="card" style={{ padding: '1.35rem', background: '#ffffff', border: '2px solid #2563eb', borderRadius: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#1e3a8a' }}>
                Confirmation Preview — {branch} Year {year} Sec {section} · {monthSlot}
              </h4>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                {previewRows.length} student rows &times; {previewSubjects.length} course columns extracted. Cells showing <code>—</code> will stay hidden for that student.
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setPreviewRows([]);
                  setPreviewSubjects([]);
                }}
                disabled={isPublishing}
              >
                Discard Preview
              </button>
              <button
                type="button"
                className="btn btn-success btn-sm"
                onClick={handleConfirmPublish}
                disabled={isPublishing}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <CheckCircle2 size={15} />
                <span>{isPublishing ? 'Publishing...' : 'Confirm & Publish'}</span>
              </button>
            </div>
          </div>

          {/* Extracted Course Codes & Editable Titles */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.9rem', padding: '0.7rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            {previewSubjects.map((s) => (
              <div key={s.subject_code} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: '#ffffff', padding: '0.3rem 0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                <span className="font-mono" style={{ fontWeight: 800, fontSize: '0.78rem', color: '#1e3a8a' }}>
                  {s.subject_code}
                </span>
                <input
                  type="text"
                  value={s.subject_name || ''}
                  onChange={(e) => handleUpdateSubjectTitle(s.subject_code, e.target.value)}
                  placeholder="Course title"
                  style={{ border: 'none', borderBottom: '1px dashed #cbd5e1', fontSize: '0.75rem', width: '130px', outline: 'none', color: '#334155' }}
                />
              </div>
            ))}
          </div>

          <div className="table-responsive" style={{ maxHeight: '380px', overflowY: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: '0.8rem' }}>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Roll Number</th>
                  <th>Student Name</th>
                  {previewSubjects.map((s) => (
                    <th key={s.subject_code} className="font-mono" style={{ textAlign: 'center' }}>
                      {s.subject_code}
                    </th>
                  ))}
                  <th style={{ textAlign: 'center' }}>TOTAL</th>
                  <th style={{ textAlign: 'center' }}>%</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, idx) => (
                  <tr key={row.roll_number}>
                    <td>{idx + 1}</td>
                    <td className="font-mono" style={{ fontWeight: 700 }}>{row.roll_number}</td>
                    <td>{row.student_name || <span className="text-muted">—</span>}</td>
                    {previewSubjects.map((s) => {
                      const cell = row.subjects?.[s.subject_code];
                      if (!cell) {
                        return (
                          <td key={s.subject_code} style={{ textAlign: 'center', color: '#94a3b8' }}>
                            —
                          </td>
                        );
                      }
                      return (
                        <td key={s.subject_code} style={{ textAlign: 'center' }}>
                          <div className="font-mono" style={{ fontWeight: 700, color: '#0f172a' }}>
                            {cell.fraction || `${Number(cell.percentage).toFixed(1)}%`}
                          </div>
                          {cell.fraction && (
                            <div style={{ fontSize: '0.68rem', color: Number(cell.percentage) >= 75 ? '#15803d' : '#b45309' }}>
                              {Number(cell.percentage).toFixed(1)}%
                            </div>
                          )}
                        </td>
                      );
                    })}
                    <td className="font-mono" style={{ textAlign: 'center', fontWeight: 700 }}>
                      {row.total_fraction || <span style={{ color: '#94a3b8' }}>—</span>}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: (row.overall_percentage || 0) >= 75 ? '#15803d' : '#b91c1c' }}>
                      {row.overall_percentage !== null && row.overall_percentage !== undefined
                        ? `${Number(row.overall_percentage).toFixed(1)}%`
                        : '—'}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => handleRemovePreviewRow(idx)}
                        title="Remove row"
                        style={{ color: '#ef4444' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Published Class Attendance Ledger Summary */}
      {publishedSummary.length > 0 && (
        <div className="card" style={{ padding: '1.15rem 1.35rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.75rem', fontWeight: 700, fontSize: '0.9rem', color: '#334155' }}>
            <FileText size={16} color="#047857" />
            <span>Published Attendance Uploads for {branch} Year {year} Sec {section}</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem' }}>
            {publishedSummary.map((item) => (
              <span
                key={`${item.subject_code}-${item.month_slot}`}
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '0.4rem 0.7rem',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#1e293b',
                }}
              >
                <strong className="font-mono">{item.subject_code}</strong> ({item.month_slot}) · {item.count} students
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
