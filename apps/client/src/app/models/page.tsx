'use client';
import { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import type { WorkerNode } from '@flowtide/shared-types';
import { useCluster } from '@/hooks/useCluster';
import { Cpu, Download, Trash2, RefreshCw } from 'lucide-react';
import { clsx } from 'clsx';

interface ModelEntry {
  name: string;
  nodes: string[];
}

export default function ModelsPage() {
  const { nodes } = useCluster();
  const [pulling, setPulling] = useState<string | null>(null);
  const [pullInput, setPullInput] = useState('');
  const [status, setStatus] = useState('');

  // Deduplicate models across nodes
  const modelMap = new Map<string, string[]>();
  for (const node of nodes.filter((n) => n.status !== 'offline')) {
    for (const model of node.models) {
      const existing = modelMap.get(model) ?? [];
      existing.push(node.hostname);
      modelMap.set(model, existing);
    }
  }
  const models: ModelEntry[] = Array.from(modelMap.entries()).map(([name, nodeNames]) => ({ name, nodes: nodeNames }));

  const pullModel = async () => {
    if (!pullInput.trim()) return;
    setPulling(pullInput.trim());
    setStatus('Sending pull request...');
    try {
      await api.post('/models/pull', { model: pullInput.trim() });
      setStatus(`Pull of "${pullInput.trim()}" queued on worker nodes.`);
      setPullInput('');
    } catch (e) {
      setStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPulling(null);
    }
  };

  return (
    <>
      <Header title="Models" />
      <main className="flex-1 overflow-y-auto p-6">
        {/* Pull new model */}
        <div className="bg-surface-raised rounded-xl p-5 border border-white/5 mb-8">
          <h2 className="text-white font-medium mb-4">Pull a model</h2>
          <div className="flex gap-3">
            <input
              value={pullInput}
              onChange={(e) => setPullInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && pullModel()}
              placeholder="e.g. llama3.1:8b, qwen2.5-coder:7b, nomic-embed-text"
              className="flex-1 bg-surface rounded-lg px-4 py-2.5 text-sm text-white placeholder-slate-500 border border-white/10 focus:border-brand-500/50 focus:outline-none"
            />
            <button
              onClick={pullModel}
              disabled={!pullInput.trim() || !!pulling}
              className="flex items-center gap-2 px-5 py-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-40 text-white rounded-lg text-sm font-medium transition-colors"
            >
              <Download className="w-4 h-4" />
              Pull
            </button>
          </div>
          {status && <p className="text-slate-400 text-xs mt-3">{status}</p>}
        </div>

        {/* Model list */}
        <h2 className="text-white font-medium mb-4">Available models ({models.length})</h2>
        {models.length === 0 ? (
          <div className="text-center py-16 text-slate-500">
            <Cpu className="w-12 h-12 mx-auto mb-4 opacity-30" />
            <p>No models loaded. Pull one above or ensure a worker node is online with Ollama running.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {models.map((m) => (
              <div key={m.name} className="bg-surface-raised rounded-xl px-5 py-4 border border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Cpu className="w-5 h-5 text-slate-400 flex-shrink-0" />
                  <div>
                    <p className="text-white text-sm font-medium font-mono">{m.name}</p>
                    <p className="text-slate-500 text-xs">{m.nodes.join(', ')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>{m.nodes.length} node{m.nodes.length !== 1 ? 's' : ''}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Node model breakdown */}
        {nodes.length > 0 && (
          <>
            <h2 className="text-white font-medium mt-8 mb-4">By node</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {nodes.filter((n) => n.status !== 'offline').map((node) => (
                <div key={node.id} className="bg-surface-raised rounded-xl p-4 border border-white/5">
                  <p className="text-white text-sm font-medium mb-3">{node.hostname}</p>
                  {node.models.length === 0 ? (
                    <p className="text-slate-500 text-xs">No models loaded</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {node.models.map((m) => (
                        <span key={m} className="text-xs bg-surface px-2 py-1 rounded-md text-slate-300 font-mono">
                          {m}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
