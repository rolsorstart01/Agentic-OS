'use client';
import { useState, useEffect } from 'react';
import { Header } from '@/components/layout/Header';
import { api } from '@/lib/api';
import { Puzzle, Github, BookOpen, TrendingUp, CheckCircle, XCircle } from 'lucide-react';
import { clsx } from 'clsx';

interface PluginStatus {
  name: string;
  enabled: boolean;
  configured: boolean;
  missingEnvVars: string[];
}

const PLUGIN_META: Record<string, { icon: React.ElementType; label: string; description: string; color: string }> = {
  github: {
    icon: Github,
    label: 'GitHub',
    description: 'Manage repos, issues, and pull requests. Requires a Personal Access Token.',
    color: 'text-white',
  },
  obsidian: {
    icon: BookOpen,
    label: 'Obsidian',
    description: 'Read and write notes in your Obsidian vault via direct filesystem access.',
    color: 'text-violet-400',
  },
  trading: {
    icon: TrendingUp,
    label: 'Trading Sandbox',
    description: 'Market data, strategy analysis, and backtesting. No live order execution.',
    color: 'text-emerald-400',
  },
};

export default function PluginsPage() {
  const [plugins, setPlugins] = useState<PluginStatus[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get<{ data: PluginStatus[] }>('/plugins')
      .then((r) => setPlugins(r.data))
      .catch(() => {
        // Fallback to static display if endpoint not yet wired
        setPlugins([
          { name: 'github', enabled: false, configured: false, missingEnvVars: ['GITHUB_TOKEN'] },
          { name: 'obsidian', enabled: false, configured: false, missingEnvVars: ['OBSIDIAN_VAULT_PATH'] },
          { name: 'trading', enabled: false, configured: false, missingEnvVars: ['ALPHA_VANTAGE_KEY'] },
        ]);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <Header title="Plugins" />
      <main className="flex-1 overflow-y-auto p-6">
        <p className="text-slate-400 text-sm mb-6">
          Enable plugins by setting the required environment variables in your <code className="bg-surface px-1 py-0.5 rounded text-xs">.env</code> file and
          setting <code className="bg-surface px-1 py-0.5 rounded text-xs">enabled: true</code> in <code className="bg-surface px-1 py-0.5 rounded text-xs">flowtide.config.yml</code>, then restart.
        </p>

        <div className="space-y-4">
          {(loading ? Object.keys(PLUGIN_META) : plugins.map((p) => p.name)).map((name) => {
            const meta = PLUGIN_META[name];
            if (!meta) return null;
            const plugin = plugins.find((p) => p.name === name);
            const Icon = meta.icon;

            return (
              <div key={name} className="bg-surface-raised rounded-xl p-5 border border-white/5">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div className="w-10 h-10 rounded-lg bg-surface flex items-center justify-center flex-shrink-0">
                      <Icon className={clsx('w-5 h-5', meta.color)} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="text-white font-medium">{meta.label}</h3>
                        {plugin && (
                          <div className={clsx('flex items-center gap-1 text-xs px-2 py-0.5 rounded-full',
                            plugin.enabled && plugin.configured
                              ? 'bg-emerald-500/10 text-emerald-400'
                              : plugin.enabled
                              ? 'bg-amber-500/10 text-amber-400'
                              : 'bg-surface text-slate-500'
                          )}>
                            {plugin.enabled && plugin.configured ? (
                              <><CheckCircle className="w-3 h-3" /> Active</>
                            ) : plugin.enabled ? (
                              <><XCircle className="w-3 h-3" /> Missing config</>
                            ) : (
                              'Disabled'
                            )}
                          </div>
                        )}
                      </div>
                      <p className="text-slate-400 text-sm">{meta.description}</p>

                      {plugin?.missingEnvVars && plugin.missingEnvVars.length > 0 && (
                        <div className="mt-3">
                          <p className="text-amber-400 text-xs mb-1">Missing environment variables:</p>
                          <div className="flex flex-wrap gap-1.5">
                            {plugin.missingEnvVars.map((v) => (
                              <code key={v} className="text-xs bg-amber-500/10 text-amber-300 px-2 py-0.5 rounded">
                                {v}
                              </code>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </>
  );
}
