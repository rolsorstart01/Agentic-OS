'use client';
import { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import Link from 'next/link';
import { api } from '@/lib/api';
import type { AgentDefinition } from '@flowtide/shared-types';
import { Bot, Plus, Trash2 } from 'lucide-react';

export default function AgentsPage() {
  const [agents, setAgents] = useState<AgentDefinition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ data: AgentDefinition[] }>('/agents')
      .then((r) => setAgents(r.data))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const deleteAgent = async (id: string) => {
    await api.delete(`/agents/${id}`);
    setAgents((a) => a.filter((x) => x.id !== id));
  };

  return (
    <>
      <Header title="Agents" />
      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex items-center justify-between mb-6">
          <p className="text-slate-400 text-sm">{agents.length} agent{agents.length !== 1 ? 's' : ''}</p>
          <button className="flex items-center gap-2 px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white rounded-lg text-sm font-medium transition-colors">
            <Plus className="w-4 h-4" /> New Agent
          </button>
        </div>

        {loading ? (
          <p className="text-slate-500 text-sm">Loading...</p>
        ) : agents.length === 0 ? (
          <div className="text-center py-20 text-slate-500">
            <Bot className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p className="font-medium">No agents yet</p>
            <p className="text-sm mt-1">Create your first agent to get started</p>
          </div>
        ) : (
          <div className="space-y-3">
            {agents.map((agent) => (
              <div key={agent.id} className="bg-surface-raised rounded-xl p-4 border border-white/5 flex items-center justify-between">
                <Link href={`/agents/${agent.id}`} className="flex items-center gap-4 flex-1 min-w-0 hover:opacity-80 transition-opacity">
                  <div className="w-10 h-10 rounded-lg bg-brand-500/20 flex items-center justify-center">
                    <Bot className="w-5 h-5 text-brand-400" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-white font-medium text-sm">{agent.name}</p>
                    <p className="text-slate-500 text-xs capitalize">{agent.type} · {agent.model}</p>
                  </div>
                </Link>
                <button
                  onClick={() => deleteAgent(agent.id)}
                  className="p-2 text-slate-500 hover:text-red-400 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
