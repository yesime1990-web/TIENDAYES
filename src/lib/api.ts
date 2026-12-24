let authTokenInMemory: string | null = null;
let adminTokenInMemory: string | null = null;
let fittingClientIdInMemory: string | null = null;

function normalizeApiBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return '';
}

const API_BASE_URL = normalizeApiBaseUrl(
  typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_API_BASE_URL as string | undefined) : ''
);

export function resolveApiUrl(path: string): string {
  if (!path || /^https?:\/\//i.test(path)) return path;
  if (!API_BASE_URL) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE_URL}${normalizedPath}`;
}

export function setAuthToken(token: string | null) {
  authTokenInMemory = token;
}

export function getAuthToken(): string | null {
  return authTokenInMemory;
}

export function setAdminToken(token: string | null) {
  adminTokenInMemory = token;
}

export function getAdminToken(): string | null {
  return adminTokenInMemory;
}

export function getFittingClientId(): string {
  if (fittingClientIdInMemory) return fittingClientIdInMemory;
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  fittingClientIdInMemory = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return fittingClientIdInMemory;
}

let adminSessionExpiredHandler: ((message: string) => void) | null = null;

export function setAdminSessionExpiredHandler(handler: ((message: string) => void) | null) {
  adminSessionExpiredHandler = handler;
}

export async function apiRequest<T>(
  url: string,
  options: RequestInit & { useAdminToken?: boolean } = {}
): Promise<T> {
  const { useAdminToken, headers, ...rest } = options;
  const token = useAdminToken ? adminTokenInMemory : authTokenInMemory;
  const finalHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Fitting-Client': getFittingClientId(),
    ...((headers as Record<string, string>) || {}),
  };
  if (token) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  const targetUrl = resolveApiUrl(url);
  const res = await fetch(targetUrl, {
    ...rest,
    headers: finalHeaders,
  });

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const isUnroutedApi404 =
      res.status === 404 && !data && (url.startsWith('/api/') || targetUrl.includes('/api/'));
    const errMsg =
      data?.error ||
      (isUnroutedApi404
        ? 'Error de solicitud (404): no se encontró el servidor API (/api/*). Si publicaste en Netlify, conecta tu backend Node/Express mediante VITE_API_BASE_URL o el proxy /api/* en netlify.toml.'
        : `Error de solicitud (${res.status})`);
    if (useAdminToken && (res.status === 401 || data?.code === 'SESSION_EXPIRED')) {
      adminTokenInMemory = null;
      if (adminSessionExpiredHandler) {
        adminSessionExpiredHandler(errMsg);
      }
    }
    const err = new Error(errMsg) as Error & { status?: number; payload?: unknown };
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}
