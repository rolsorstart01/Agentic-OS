'use client';
import { useState, useEffect } from 'react';
import { useWsEvent } from './useOrchestrator';
import type { WorkerNode, ClusterStatePayload } from '@flowtide/shared-types';
import { api } from '@/lib/api';

export function useCluster() {
  const [nodes, setNodes] = useState<WorkerNode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ data: WorkerNode[] }>('/nodes')
      .then((r) => setNodes(r.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useWsEvent('CLUSTER_STATE', (envelope) => {
    const payload = envelope.payload as ClusterStatePayload;
    setNodes(payload.nodes);
  });

  return { nodes, loading };
}
