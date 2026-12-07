// src/services/biometric/faceApiService.js
// Client API for High-Accuracy Local InsightFace Biometric Service
// Zero image retention: Webcam frames are processed in-memory and immediately discarded.
// Automatically targets unified intranet backend (/api/face/...) with localhost:8001 fallback.

import { API_BASE, apiUrl } from '../../utils/apiConfig';

const LOCAL_FACE_DIRECT = 'http://127.0.0.1:8001';

// Clear legacy fake client-side template cache if present
if (typeof window !== 'undefined' && window.localStorage) {
  try {
    localStorage.removeItem('cms_face_embeddings_v2');
  } catch (_) {}
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
  const controller = new AbortController();
  let timedOut = false;

  const id = setTimeout(() => {
    timedOut = true;
    try {
      controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError'));
    } catch (e) {
      controller.abort();
    }
  }, timeoutMs);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err) {
    clearTimeout(id);
    if (timedOut) {
      throw new Error(`Face service request timed out (${timeoutMs / 1000}s). The model may still be processing.`);
    }
    if (err.name === 'AbortError') {
      const explicitReason = controller.signal?.reason?.message;
      if (explicitReason) {
        throw new Error(explicitReason);
      }
      throw new Error('Request was cancelled.');
    }
    if (err.name === 'TypeError' && err.message?.includes('Failed to fetch')) {
      throw new Error(`Cannot reach face service. Please verify server is running.`);
    }
    throw err;
  }
}

async function faceFetch(endpoint, options = {}, timeoutMs = 12000) {
  let lastError = null;

  // 1. Try unified backend endpoint (/api/face/... or VITE_API_URL/api/face/...)
  try {
    const res = await fetchWithTimeout(apiUrl(`/api/face${endpoint}`), options, timeoutMs);
    if (res.ok) {
      return await res.json();
    }
    const errData = await res.json().catch(() => null);
    if (errData && (errData.detail || errData.error || errData.message)) {
      const msg = errData.detail || errData.error || errData.message;
      throw new Error(msg);
    }
    if (res.status === 502 || res.status === 503) {
      throw new Error(`Service temporarily unavailable (${res.status})`);
    }
    throw new Error(`Request failed with status ${res.status}`);
  } catch (proxyErr) {
    if (
      proxyErr.message &&
      !proxyErr.message.includes('unavailable') &&
      !proxyErr.message.includes('Cannot reach') &&
      !proxyErr.message.includes('Failed to fetch')
    ) {
      throw proxyErr;
    }
    lastError = proxyErr;
  }

  // 2. Fallback to direct port 8001 only when running locally without remote VITE_API_URL
  if (!API_BASE && typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    for (const url of [`${LOCAL_FACE_DIRECT}/api/face${endpoint}`, `${LOCAL_FACE_DIRECT}${endpoint}`]) {
      try {
        const directRes = await fetchWithTimeout(url, options, timeoutMs);
        if (directRes.ok) {
          return await directRes.json();
        }
        const errData = await directRes.json().catch(() => null);
        if (errData && (errData.detail || errData.error || errData.message)) {
          throw new Error(errData.detail || errData.error || errData.message);
        }
      } catch (directErr) {
        if (
          directErr.message &&
          !directErr.message.includes('Cannot reach') &&
          !directErr.message.includes('Failed to fetch')
        ) {
          throw directErr;
        }
        lastError = directErr;
      }
    }
  }

  throw lastError || new Error(`Face biometrics service offline. Please ensure backend server is running.`);
}

export const faceApiService = {
  /**
   * Health & readiness check for local InsightFace recognition service.
   */
  async checkHealth() {
    try {
      const data = await faceFetch('/health', { method: 'GET' }, 4000);
      return {
        online: data.status === 'online',
        data,
      };
    } catch (err) {
      return {
        online: false,
        error: err.message,
      };
    }
  },

  /**
   * Get all registered students with biometric templates.
   */
  async getStudents() {
    return await faceFetch('/students', { method: 'GET' }, 6000);
  },

  /**
   * Check biometric enrollment status for a specific roll number.
   */
  async getStudentStatus(rollNumber) {
    if (!rollNumber) return { registered: false };
    const cleanRoll = encodeURIComponent(rollNumber.trim().toUpperCase());
    return await faceFetch(`/students/${cleanRoll}`, { method: 'GET' }, 6000);
  },

  /**
   * Permanently delete a student's biometric embeddings.
   */
  async deleteStudent(rollNumber) {
    const cleanRoll = encodeURIComponent(rollNumber.trim().toUpperCase());
    return await faceFetch(`/students/${cleanRoll}`, { method: 'DELETE' }, 6000);
  },

  /**
   * Start an atomic 10-embedding registration session.
   */
  async startRegistrationSession(rollNumber, name) {
    return await faceFetch('/register/session/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ roll_number: rollNumber, name }),
    }, 8000);
  },

  /**
   * Send one video frame (base64) to the active registration session.
   * InsightFace processes frame in-memory and immediately discards it.
   */
  async sendRegistrationFrame(sessionId, imageBase64) {
    if (!sessionId) {
      throw new Error('Registration session ID is missing. Please restart the session.');
    }
    return await faceFetch('/register/session/frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId, image_base64: imageBase64 }),
    }, 30000);
  },

  /**
   * Cancel an active registration session and purge uncommitted embeddings.
   */
  async cancelRegistrationSession(sessionId) {
    return await faceFetch('/register/session/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    }, 5000);
  },

  /**
   * Live frame recognition: detects faces with RetinaFace, computes 512-d ArcFace embedding,
   * calculates cosine similarity against enrolled templates, evaluates ambiguity, and returns result.
   */
  async recognizeFrame(
    imageBase64,
    simThreshold = 0.38,
    minEligibilityThreshold = 0.30,
    ambiguityMargin = 0.08
  ) {
    return await faceFetch('/recognize-frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_base64: imageBase64,
        sim_threshold: simThreshold,
        min_eligibility_threshold: minEligibilityThreshold,
        ambiguity_margin: ambiguityMargin,
      }),
    }, 12000);
  },

  /**
   * Direct candidate evaluation for 512-dim embedding (testing and simulation).
   */
  async matchCandidates(
    embedding,
    simThreshold = 0.38,
    minEligibilityThreshold = 0.30,
    ambiguityMargin = 0.08
  ) {
    return await faceFetch('/match-candidates', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        embedding,
        sim_threshold: simThreshold,
        min_eligibility_threshold: minEligibilityThreshold,
        ambiguity_margin: ambiguityMargin,
      }),
    }, 8000);
  },
};
