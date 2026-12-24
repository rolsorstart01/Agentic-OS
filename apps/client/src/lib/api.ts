'use client';

// The short-lived access token is kept in memory only, never in localStorage, so a
// script injected into the page can't read it from storage. After a reload the app
// gets a fresh one from /api/auth/refresh, which uses the HttpOnly refresh cookie.
let accessToken: string | null = null;

// Remove the token older versions stored in localStorage.
if (typeof window !== 'undefined') localStorage.removeItem('flowtide_token');

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string): void {
  accessToken = token;
}

export function clearAccessToken(): void {
  accessToken = null;
}

async function refreshToken(): Promise<boolean> {
  try {
    const res = await fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' });
    if (!res.ok) return false;
    const data = (await res.json()) as { data: { accessToken: string } };
    setAccessToken(data.data.accessToken);
    return true;
  } catch {
    return false;
  }
}

// Used on page load: true if the refresh cookie still gives us a session.
export async function restoreSession(): Promise<boolean> {
  return accessToken ? true : refreshToken();
}

export async function logout(): Promise<void> {
  clearAccessToken();
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => undefined);
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options?.headers as Record<string, string> | undefined),
  };

  if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`;

  let res = await fetch(path, { ...options, headers, credentials: 'include' });

  if (res.status === 401 && !/^\/api\/auth\/(login|setup|refresh|logout)\b/.test(path)) {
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
