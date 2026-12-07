import React, { useState } from 'react';
import { ArrowLeft, Award, BookOpen, FileUp } from 'lucide-react';
import StudentProctorDiaryView from './StudentProctorDiaryView';
import ProctorAttendanceUploader from './ProctorAttendanceUploader';

/**
 * Student / Class Proctor Diary Hub inside Exam Marks Portal (Port 8000).
 * Any logged-in student in the Branch + Year + Section can view "My Proctor Diary"
 * and click "Upload Attendance PDF" to publish their class Cumulative Attendance PDF.
 */
export default function StudentProctorPortal({ student, onExit }) {
  const [activeTab, setActiveTab] = useState('diary'); // 'diary' | 'cr_upload'
  const [diaryKey, setDiaryKey] = useState(0);

  return (
    <div style={{ minHeight: '100vh', background: '#f8fafc', color: '#0f172a' }}>
      <header
        className="proctor-no-print"
        style={{
          background: 'linear-gradient(135deg, #047857 0%, #0f172a 100%)',
          color: '#ffffff',
          padding: '1rem 1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: '8px',
              background: 'rgba(255,255,255,0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <BookOpen size={21} color="#ffffff" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0 }}>
              Exam Marks Portal · Proctor Diary Hub
            </h1>
            <div style={{ fontSize: '0.8rem', opacity: 0.9 }}>
              {student.student_name} (<code>{student.roll_number}</code>) · {student.branch} Year {student.year} Sec {student.section}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setActiveTab('diary')}
            style={{
              background: activeTab === 'diary' ? '#ffffff' : 'rgba(255,255,255,0.15)',
              color: activeTab === 'diary' ? '#047857' : '#ffffff',
              border: 'none',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <BookOpen size={14} /> My Proctor Diary
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setActiveTab('cr_upload')}
            style={{
              background: activeTab === 'cr_upload' ? '#ffffff' : 'rgba(255,255,255,0.15)',
              color: activeTab === 'cr_upload' ? '#1e3a8a' : '#ffffff',
              border: 'none',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <FileUp size={14} /> Upload Attendance PDF
          </button>

          <button
            type="button"
            className="btn btn-sm"
            onClick={onExit}
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.25)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
            }}
          >
            <ArrowLeft size={14} /> Back to Portal Login
          </button>
        </div>
      </header>

      <main style={{ maxWidth: '1220px', margin: '0 auto', padding: '1.5rem 1rem' }}>
        {activeTab === 'diary' ? (
          <StudentProctorDiaryView key={diaryKey} rollNumber={student.roll_number} />
        ) : (
          <ProctorAttendanceUploader
            uploaderId={student.roll_number}
            uploaderRole="student"
            defaultBranch={student.branch}
            defaultYear={student.year}
            defaultSection={student.section}
            lockClassScope={true}
            onPublished={() => {
              setDiaryKey((k) => k + 1);
              setActiveTab('diary');
            }}
          />
        )}
      </main>
    </div>
  );
}
