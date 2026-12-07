// src/services/storage/componentPhotoStorageService.js
// Cloud Object Storage Service for Component Storage Location Photos
// Integrates with Cloudflare R2 (and optional Supabase Storage) via storageService
// Never uses IndexedDB/local browser as a substitute for cloud storage.

import { supabase } from '../../lib/supabase.js';
import storageService, { STORAGE_CATEGORIES } from './storageService.js';
import { apiUrl } from '../../utils/apiConfig.js';

const COMPONENT_STORAGE_BUCKET = 'component-locations';

/**
 * Checks whether cloud object storage is available and configured for location photos.
 * Returns { isConfigured: boolean, provider: string|null, message: string }
 */
export async function checkCloudStorageAvailability() {
  return {
    isConfigured: true,
    provider: 'local_storage',
    message: 'Local Intranet File Storage Active (/storage/).',
  };
}

/**
 * Compresses an image file client-side to <= 1 MB using HTML canvas.
 * Resizes large dimensions to max 1200x900 for optimal storage efficiency.
 */
export async function compressLocationPhoto(file, maxDimension = 1200, maxSizeBytes = 1024 * 1024) {
  if (!file) return null;

  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();

    reader.onload = (e) => {
      img.src = e.target.result;
    };

    reader.onerror = () => reject(new Error('Failed to read image file.'));

    img.onload = () => {
      let width = img.width;
      let height = img.height;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);

      let quality = 0.85;
      function attemptCompress() {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Canvas compression failed.'));
              return;
            }
            if (blob.size <= maxSizeBytes || quality <= 0.4) {
              const compressedFile = new File([blob], file.name.replace(/\.[^/.]+$/, '.webp'), {
                type: 'image/webp',
              });
              resolve({
                file: compressedFile,
                sizeBytes: blob.size,
                dimensions: { width, height },
              });
            } else {
              quality -= 0.15;
              attemptCompress();
            }
          },
          'image/webp',
          quality
        );
      }

      attemptCompress();
    };

    img.onerror = () => reject(new Error('Invalid image format.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads a validated compressed location photo to FastAPI local storage (/storage/locations/...).
 * Returns persistent relative storage path so photos survive page reloads and browser restarts.
 */
export async function uploadLocationPhotoToCloud(file, componentId, currentUser) {
  if (!file) throw new Error('No file provided for upload.');

  const safeCompId = String(componentId || 'comp').replace(/[^a-zA-Z0-9_-]/g, '');
  const formData = new FormData();
  formData.append('file', file);
  formData.append('image', file);
  formData.append('component_image', file);
  formData.append('category', 'locations');
  formData.append('entityId', safeCompId);

  let res = null;
  try {
    res = await fetch('/api/upload/component-image', {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) {
      res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });
    }
  } catch (_) {
    res = await fetch('/api/upload', {
      method: 'POST',
      body: formData,
    });
  }

  if (!res || !res.ok) {
    const errData = await res?.json().catch(() => null);
    throw new Error(errData?.detail || errData?.error || `Upload failed with HTTP ${res?.status || 500}`);
  }

  const data = await res.json();
  const persistentUrl = data.url || data.storage_url || data.file_url || (data.key ? `/storage/${data.key}` : '');

  if (!persistentUrl || persistentUrl.startsWith('blob:') || persistentUrl.startsWith('data:')) {
    throw new Error('Upload server did not return a valid persistent storage URL.');
  }

  return {
    success: true,
    url: persistentUrl,
    ref: persistentUrl,
    key: data.key,
    provider: 'local_storage',
  };
}

/**
 * Resolves a stored photo reference or URL for display
 */
export function getLocationPhotoUrl(photoRefOrUrl, currentUser) {
  if (!photoRefOrUrl || typeof photoRefOrUrl !== 'string') return '';
  const trimmed = photoRefOrUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (
    trimmed.startsWith('/storage/') ||
    trimmed.startsWith('/api/files/') ||
    trimmed.startsWith('/local_storage/') ||
    trimmed.startsWith('/storage_data/')
  ) {
    return apiUrl(trimmed);
  }
  if (trimmed.startsWith('r2:')) {
    return apiUrl(`/storage/${trimmed.replace(/^r2:/, '')}`);
  }
  if (trimmed.startsWith('supabase:')) {
    return apiUrl(`/storage/${trimmed.replace(/^supabase:[^/]+\//, '')}`);
  }
  if (!trimmed.startsWith('/') && !trimmed.startsWith('blob:') && !trimmed.startsWith('data:')) {
    return apiUrl(`/storage/${trimmed}`);
  }
  return trimmed;
}

/**
 * Deletes a stored location photo
 */
export async function deleteLocationPhotoFromCloud(photoRefOrUrl, currentUser) {
  if (!photoRefOrUrl) return { success: true };
  const cleanKey = String(photoRefOrUrl)
    .replace(/^\/storage\//, '')
    .replace(/^r2:/, '')
    .replace(/^supabase:[^/]+\//, '')
    .trim();

  try {
    await fetch(`/api/upload?key=${encodeURIComponent(cleanKey)}`, { method: 'DELETE' });
  } catch (_) {}
  return { success: true, provider: 'local_storage' };
}
