// Shared multi-camera detection & WebRTC stream helper
// Works across Windows PC built-in cameras, external USB webcams (any USB port),
// and Phone Front / Back cameras without hardcoded indices.

const CAMERA_PREF_KEY = 'vrsec_preferred_camera_id';

export function getSavedCameraSelection() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(CAMERA_PREF_KEY) || 'facing:user';
    }
  } catch (_) {}
  return 'facing:user';
}

export function saveCameraSelection(value) {
  try {
    if (typeof window !== 'undefined' && window.localStorage && value) {
      window.localStorage.setItem(CAMERA_PREF_KEY, value);
    }
  } catch (_) {}
}

export function isCameraApiSupported() {
  return Boolean(
    typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

export function isSecureCameraContext() {
  if (typeof window === 'undefined') return true;
  if (window.isSecureContext) return true;
  const host = window.location?.hostname || '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export async function listVideoInputDevices() {
  if (!navigator?.mediaDevices?.enumerateDevices) {
    return [];
  }
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    const videos = all.filter((d) => d.kind === 'videoinput');
    return videos.map((d, idx) => ({
      deviceId: d.deviceId,
      label: d.label && d.label.trim() ? d.label.trim() : `Camera ${idx + 1}`,
      groupId: d.groupId || '',
    }));
  } catch {
    return [];
  }
}

export function isBackCameraSelection(selection, devices = []) {
  if (selection === 'facing:environment') return true;
  if (!selection || selection === 'facing:user') return false;
  const found = devices.find((d) => d.deviceId === selection);
  if (!found?.label) return false;
  return /\b(back|rear|environment)\b/i.test(found.label);
}

export function formatCameraError(err) {
  if (!err) return 'Could not access camera.';
  const name = err.name || '';
  if (!isSecureCameraContext()) {
    return 'Mobile/LAN browsers block camera access over plain HTTP. Run `python backend/main.py --https` and open the HTTPS LAN URL.';
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access in your browser address bar and retry.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Selected camera is currently in use by another app or tab. Close the other camera app or choose another USB camera.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No matching camera device found. Plug in your USB webcam and click Refresh Cameras.';
  }
  if (name === 'OverconstrainedError') {
    return 'Selected camera does not support the requested resolution; try another camera option.';
  }
  return err.message || 'Unable to initialize camera.';
}

export async function openCameraStream({
  deviceId = 'facing:user',
  width = 640,
  height = 480,
} = {}) {
  if (!isCameraApiSupported()) {
    throw new Error(
      isSecureCameraContext()
        ? 'Browser camera API (MediaDevices) is unavailable in this browser.'
        : 'Mobile/LAN browsers require HTTPS or localhost for camera access. Start backend with `python backend/main.py --https`.'
    );
  }

  const selection = deviceId || 'facing:user';
  const attempts = [];

  if (selection === 'facing:environment' || selection === 'facing:user') {
    const mode = selection === 'facing:environment' ? 'environment' : 'user';
    attempts.push({ video: { width: { ideal: width }, height: { ideal: height }, facingMode: { ideal: mode } }, audio: false });
    attempts.push({ video: { facingMode: mode }, audio: false });
  } else {
    attempts.push({ video: { deviceId: { exact: selection }, width: { ideal: width }, height: { ideal: height } }, audio: false });
    attempts.push({ video: { deviceId: { exact: selection } }, audio: false });
  }
  attempts.push({ video: { width: { ideal: width }, height: { ideal: height } }, audio: false });
  attempts.push({ video: true, audio: false });

  let lastErr = null;
  for (const constraints of attempts) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (stream) return stream;
    } catch (err) {
      lastErr = err;
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        throw err;
      }
    }
  }
  throw lastErr || new Error('Could not open any connected camera.');
}
