'use client';

const STORAGE_KEY = 'flowtide_token';

let accessToken: string | null =
  typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;

export function setAccessToken(token: string): void {
  accessToken = token;
  if (typeof window !== 'undefined') localStorage.setItem(STORAGE_KEY, token);
}

export function clearAccessToken(): void {
  accessToken = null;
  if (typeof window !== 'undefined') localStorage.removeItem(STORAGE_KEY);
}

async function refreshToken(): Promise<boolean> {
  const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
  if (!res.ok) return false;
  const data = (await res.json()) as { data: { accessToken: string } };
  setAccessToken(data.data.accessToken);
  return true;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };

  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  let res = await fetch(path, { ...options, headers, credentials: 'include' });

  if (res.status === 401) {
    const refreshed = await refreshToken();
    if (refreshed) {
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
      res = await fetch(path, { ...options, headers, credentials: 'include' });
    } else {
      clearAccessToken();
      window.location.href = '/login';
      throw new Error('Session expired');
    }
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error: string }).error ?? res.statusText);
  }

  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => request<T>(`/api${path}`),
  post: <T>(path: string, body: unknown) =>
    request<T>(`/api${path}`, { method: 'POST', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) =>
    request<T>(`/api${path}`, { method: 'PATCH', body: JSON.stringify(body) }),
  delete: <T>(path: string) => request<T>(`/api${path}`, { method: 'DELETE' }),
};
