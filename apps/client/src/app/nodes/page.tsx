'use client';
import { Header } from '@/components/layout/Header';
import { NodeCard } from '@/components/nodes/NodeCard';
import { useCluster } from '@/hooks/useCluster';
import { Server } from 'lucide-react';

export default function NodesPage() {
  const { nodes, loading } = useCluster();

  return (
    <>
      <Header title="Nodes" />
      <main className="flex-1 overflow-y-auto p-6">
        {loading ? (
          <p className="text-slate-500 text-sm">Loading...</p>
        ) : nodes.length === 0 ? (
          <div className="text-center py-20 text-slate-500">
            <Server className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="font-medium">No nodes connected</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {nodes.map((node) => (
              <NodeCard key={node.id} node={node} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}
