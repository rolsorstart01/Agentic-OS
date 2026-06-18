'use client';
import type { WorkerNode } from '@flowtide/shared-types';
import { clsx } from 'clsx';
import { Server, Cpu, MemoryStick } from 'lucide-react';

function GaugeBar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-slate-500">
        <span>{Math.round(value / 1024)}GB / {Math.round(max / 1024)}GB</span>
        <span>{pct}%</span>
      </div>
      <div className="h-1.5 bg-surface rounded-full overflow-hidden">
        <div
          className={clsx('h-full rounded-full transition-all', color)}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

const STATUS_COLORS: Record<WorkerNode['status'], string> = {
  idle: 'bg-emerald-400',
  busy: 'bg-amber-400',
  draining: 'bg-orange-400',
  offline: 'bg-red-400',
};

export function NodeCard({ node }: { node: WorkerNode }) {
  const vramUsed = node.hardware.vramTotal - node.hardware.vramFree;
  const ramUsed = node.hardware.ramTotal - node.hardware.ramFree;

  return (
    <div className="bg-surface-raised rounded-xl p-5 border border-white/5 space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Server className="w-5 h-5 text-slate-400" />
          <div>
            <p className="text-white font-medium text-sm">{node.hostname}</p>
            <p className="text-slate-500 text-xs font-mono">{node.id.slice(0, 8)}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <div className={clsx('w-2 h-2 rounded-full', STATUS_COLORS[node.status])} />
          <span className="text-xs text-slate-400 capitalize">{node.status}</span>
        </div>
      </div>

      {/* GPU info */}
      {node.hardware.gpuModel !== 'Unknown' && (
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2">
            <Cpu className="w-3.5 h-3.5" />
            <span>{node.hardware.gpuModel}</span>
          </div>
          <GaugeBar value={vramUsed} max={node.hardware.vramTotal} color="bg-brand-500" />
        </div>
      )}

      {/* RAM */}
      <div className="space-y-1">
        <div className="flex items-center gap-1.5 text-xs text-slate-400 mb-2">
          <MemoryStick className="w-3.5 h-3.5" />
          <span>RAM</span>
        </div>
        <GaugeBar value={ramUsed} max={node.hardware.ramTotal} color="bg-violet-500" />
      </div>

      {/* Tasks + models */}
      <div className="flex items-center justify-between text-xs text-slate-400 pt-1 border-t border-white/5">
        <span>{node.activeTaskCount}/{node.maxConcurrentTasks} tasks</span>
        <span>{node.models.length} model{node.models.length !== 1 ? 's' : ''}</span>
      </div>
    </div>
  );
}
