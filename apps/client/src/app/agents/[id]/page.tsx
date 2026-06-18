'use client';
import { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { AgentChat } from '@/components/agents/AgentChat';
import { api } from '@/lib/api';
import type { AgentDefinition } from '@flowtide/shared-types';
import { useParams } from 'next/navigation';

export default function AgentPage() {
  const params = useParams<{ id: string }>();
  const [agent, setAgent] = useState<AgentDefinition | null>(null);

  useEffect(() => {
    api.get<{ data: AgentDefinition }>(`/agents/${params.id}`)
      .then((r) => setAgent(r.data))
      .catch(console.error);
  }, [params.id]);

  if (!agent) return null;

  return (
    <>
      <Header title={agent.name} />
      <div className="flex-1 overflow-hidden">
        <AgentChat agentId={agent.id} agentName={agent.name} />
      </div>
    </>
  );
}
