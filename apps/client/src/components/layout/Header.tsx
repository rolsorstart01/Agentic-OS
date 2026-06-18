'use client';
import { useCluster } from '@/hooks/useCluster';
import { Activity, Wifi, WifiOff } from 'lucide-react';
import { clsx } from 'clsx';

export function Header({ title }: { title: string }) {
  const { nodes } = useCluster();
  const online = nodes.filter((n) => n.status !== 'offline').length;
  const busy = nodes.filter((n) => n.status === 'busy').length;

  return (
    <header className="flex items-center justify-between h-16 px-6 border-b border-white/5 bg-surface">
      <h1 className="text-white font-semibold text-lg">{title}</h1>

      <div className="flex items-center gap-4">
        {/* Active tasks indicator */}
        {busy > 0 && (
          <div className="flex items-center gap-1.5 text-amber-400 text-sm">
            <Activity className="w-4 h-4 animate-pulse" />
            <span>{busy} active</span>
          </div>
        )}

        {/* Cluster status */}
        <div
          className={clsx(
            'flex items-center gap-1.5 text-sm px-3 py-1 rounded-full',
            online > 0 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400',
          )}
        >
          {online > 0 ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{online} node{online !== 1 ? 's' : ''}</span>
        </div>
      </div>
    </header>
  );
}
