'use client';
import type { ToolConfirmPayload } from '@flowtide/shared-types';
import { ShieldAlert, CheckCircle, XCircle } from 'lucide-react';

interface Props {
  confirm: ToolConfirmPayload;
  onConfirm: (confirmed: boolean) => void;
}

export function ToolConfirmModal({ confirm, onConfirm }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
      <div className="bg-surface-raised border border-amber-500/30 rounded-xl p-6 max-w-lg w-full mx-4 shadow-2xl">
        <div className="flex items-center gap-3 mb-4">
          <ShieldAlert className="w-6 h-6 text-amber-400 flex-shrink-0" />
          <h2 className="text-white font-semibold text-lg">Action requires confirmation</h2>
        </div>

        <p className="text-slate-300 text-sm mb-4">{confirm.description}</p>

        <div className="bg-surface rounded-lg p-4 mb-6 font-mono text-xs text-slate-300 overflow-auto max-h-48">
          <div className="text-slate-500 mb-2">Tool: {confirm.tool}</div>
          <pre>{JSON.stringify(confirm.args, null, 2)}</pre>
        </div>

        <div className="flex gap-3 justify-end">
          <button
            onClick={() => onConfirm(false)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors text-sm font-medium"
          >
            <XCircle className="w-4 h-4" /> Deny
          </button>
          <button
            onClick={() => onConfirm(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors text-sm font-medium"
          >
            <CheckCircle className="w-4 h-4" /> Approve
          </button>
        </div>
      </div>
    </div>
  );
}
