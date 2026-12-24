'use client';
import { useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { api, logout } from '@/lib/api';

// "Your data" panel: download everything stored about you, or delete your account.
export function AccountData() {
  const [password, setPassword] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function exportData() {
    setError(null);
    try {
      const data = await api.get<unknown>('/auth/me/export');
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'flowtide-export.json' });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed');
    }
  }

  async function deleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/me/delete', { password });
      await logout();
      window.location.href = '/login';
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the account');
    } finally {
      setBusy(false);
      setPassword('');
    }
  }

  return (
    <div className="bg-surface-raised rounded-xl border border-white/5 divide-y divide-white/5">
      <div className="flex items-center justify-between px-5 py-4">
        <div>
          <p className="text-white text-sm font-medium">Export my data</p>
          <p className="text-slate-500 text-xs">Your account, tasks and linked memory as a JSON file</p>
        </div>
        <button onClick={exportData} className="text-brand-400 text-xs hover:text-brand-300 flex items-center gap-1">
          <Download className="w-3 h-3" /> Download
        </button>
      </div>
      <div className="px-5 py-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-white text-sm font-medium">Delete my account</p>
            <p className="text-slate-500 text-xs">
              Permanently deletes your account, your tasks and their memory notes. Vector embeddings expire on their own. This cannot be undone.
            </p>
          </div>
          {!confirming && (
            <button onClick={() => setConfirming(true)} className="text-red-400 text-xs hover:text-red-300 flex items-center gap-1">
              <Trash2 className="w-3 h-3" /> Delete
            </button>
          )}
        </div>
        {confirming && (
          <form onSubmit={deleteAccount} className="mt-3 flex flex-wrap items-center gap-2">
            <input
              type="password"
              required
              autoComplete="current-password"
              placeholder="Enter your password to confirm"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="flex-1 min-w-[200px] bg-surface border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white"
            />
            <button disabled={busy} className="bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs px-3 py-1.5 rounded-lg">
              {busy ? 'Deleting…' : 'Delete permanently'}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-slate-400 text-xs px-2">
              Cancel
            </button>
          </form>
        )}
      </div>
      {error && <p className="px-5 py-3 text-red-300 text-xs">{error}</p>}
    </div>
  );
}
