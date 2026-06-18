'use client';
import { useCluster } from '@/hooks/useCluster';
import { NodeCard } from '@/components/nodes/NodeCard';
import { Activity, Bot, Server, Zap } from 'lucide-react';

export function DashboardContent() {
  const { nodes, loading } = useCluster();
  const online = nodes.filter((n) => n.status !== 'offline');
  const busy = nodes.filter((n) => n.status === 'busy');

  return (
    <main className="flex-1 overflow-y-auto p-6">
      {/* Stats row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { icon: Server, label: 'Online Nodes', value: online.length, color: 'text-emerald-400' },
          { icon: Activity, label: 'Busy Nodes', value: busy.length, color: 'text-amber-400' },
          { icon: Zap, label: 'Total VRAM', value: `${Math.round(online.reduce((s, n) => s + n.hardware.vramTotal, 0) / 1024)}GB`, color: 'text-brand-400' },
          { icon: Bot, label: 'Total Models', value: new Set(online.flatMap((n) => n.models)).size, color: 'text-violet-400' },
        ].map(({ icon: Icon, label, value, color }) => (
          <div key={label} className="bg-surface-raised rounded-xl p-5 border border-white/5">
            <div className="flex items-center gap-3 mb-3">
              <Icon className={`w-5 h-5 ${color}`} />
              <span className="text-slate-400 text-sm">{label}</span>
            </div>
            <p className="text-2xl font-bold text-white">{value}</p>
          </div>
        ))}
      </div>

      {/* Node grid */}
      <h2 className="text-white font-medium mb-4">Cluster Nodes</h2>
      {loading ? (
        <div className="text-slate-500 text-sm">Loading...</div>
      ) : nodes.length === 0 ? (
        <div className="text-center py-20 text-slate-500">
          <Server className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="font-medium">No nodes connected</p>
          <p className="text-sm mt-1">Start a worker node to get going</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {nodes.map((node) => (
            <NodeCard key={node.id} node={node} />
          ))}
        </div>
      )}
    </main>
  );
}
