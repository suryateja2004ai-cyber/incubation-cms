// Shared API Base URL configuration for hybrid Vercel + Cloudflare Tunnel deployment
// - On Vercel: reads import.meta.env.VITE_API_URL (e.g. https://xxxx.trycloudflare.com)
// - On local FastAPI (:8000) or Vite dev (:5173): defaults to '' (relative same-origin)

const RAW_VITE_API_URL =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_URL)
    ? String(import.meta.env.VITE_API_URL).trim().replace(/\/+$/, '')
    : '';

export const API_BASE = RAW_VITE_API_URL;

export function getApiBase() {
  if (API_BASE) return API_BASE;
  return typeof window !== 'undefined' ? '' : 'http://127.0.0.1:8000';
}

export function apiUrl(path) {
  if (!path) return getApiBase();
  if (/^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${getApiBase()}${normalized}`;
}

function isBackendPath(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/storage/') ||
    pathname.startsWith('/storage_data/') ||
    pathname.startsWith('/local_storage/')
  );
}

/**
 * Wraps window.fetch so any relative /api/* or /storage/* call in any module
 * automatically targets VITE_API_URL when deployed remotely on Vercel.
 */
export function installGlobalApiFetchInterceptor() {
  if (typeof window === 'undefined' || typeof window.fetch !== 'function' || !API_BASE) {
    return;
  }
  if (window.__vrsecFetchWrapped) return;
  const nativeFetch = window.fetch.bind(window);
  window.__vrsecFetchWrapped = true;

  window.fetch = (input, init) => {
    if (typeof input === 'string' && isBackendPath(input)) {
      return nativeFetch(apiUrl(input), init);
    }
    if (typeof Request !== 'undefined' && input instanceof Request) {
      try {
        const parsed = new URL(input.url, window.location.origin);
        if (parsed.origin === window.location.origin && isBackendPath(parsed.pathname)) {
          return nativeFetch(new Request(`${API_BASE}${parsed.pathname}${parsed.search}`, input), init);
        }
      } catch (_) {}
    }
    return nativeFetch(input, init);
  };
}
