'use client';
import { useState } from 'react';
import { Header } from '@/components/layout/Header';
import { Settings, Key, Server, Brain, Shield, ExternalLink, UserCog } from 'lucide-react';
import { AccountData } from '@/components/AccountData';

interface Section {
  icon: React.ElementType;
  title: string;
  items: { label: string; description: string; value?: string; type: 'info' | 'link' | 'secret' }[];
}

export default function SettingsPage() {
  const [showSecrets, setShowSecrets] = useState(false);

  const sections: Section[] = [
    {
      icon: Server,
      title: 'Orchestrator',
      items: [
        { label: 'API URL', description: 'REST API endpoint', value: process.env['NEXT_PUBLIC_ORCHESTRATOR_URL'] ?? 'http://localhost:3001', type: 'info' },
        { label: 'WebSocket URL', description: 'Real-time connection', value: process.env['NEXT_PUBLIC_WS_URL'] ?? 'ws://localhost:3001/ws/client', type: 'info' },
      ],
    },
    {
      icon: Brain,
      title: 'Agent Engine',
      items: [
        { label: 'Embedding model', description: 'Used for vector memory (local Ollama)', value: 'nomic-embed-text', type: 'info' },
        { label: 'Idle flush', description: 'Minutes until idle agents serialize to disk', value: '5 min', type: 'info' },
        { label: 'Vector TTL', description: 'Days before old embeddings are pruned', value: '90 days', type: 'info' },
      ],
    },
    {
      icon: Shield,
      title: 'Security',
      items: [
        { label: 'JWT algorithm', description: 'RS256 — asymmetric, nodes only need public key', value: 'RS256', type: 'info' },
        { label: 'Access token TTL', description: 'Short-lived bearer tokens', value: '15 minutes', type: 'info' },
        { label: 'Refresh token TTL', description: 'httpOnly cookie, revoked on sign-out', value: '7 days', type: 'info' },
      ],
    },
    {
      icon: ExternalLink,
      title: 'Remote Access',
      items: [
        { label: 'Cloudflare Tunnel docs', description: 'Secure public access without port forwarding', type: 'link', value: 'https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/' },
        { label: 'Tailscale', description: 'Private mesh network across all your devices', type: 'link', value: 'https://tailscale.com' },
      ],
    },
  ];

  return (
    <>
      <Header title="Settings" />
      <main className="flex-1 overflow-y-auto p-6 max-w-3xl">
        <div className="space-y-8">
          {sections.map(({ icon: Icon, title, items }) => (
            <div key={title}>
              <div className="flex items-center gap-2 mb-4">
                <Icon className="w-5 h-5 text-slate-400" />
                <h2 className="text-white font-medium">{title}</h2>
              </div>
              <div className="bg-surface-raised rounded-xl border border-white/5 divide-y divide-white/5">
                {items.map((item) => (
                  <div key={item.label} className="flex items-center justify-between px-5 py-4">
                    <div>
                      <p className="text-white text-sm font-medium">{item.label}</p>
                      <p className="text-slate-500 text-xs">{item.description}</p>
                    </div>
                    {item.type === 'link' ? (
                      <a
                        href={item.value}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-brand-400 text-xs hover:text-brand-300 flex items-center gap-1"
                      >
                        Open <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : item.value ? (
                      <code className="text-slate-300 text-xs bg-surface px-2 py-1 rounded font-mono max-w-xs truncate">
                        {item.value}
                      </code>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Your data: export and account deletion */}
          <div>
            <div className="flex items-center gap-2 mb-4">
              <UserCog className="w-5 h-5 text-slate-400" />
              <h2 className="text-white font-medium">Your data</h2>
            </div>
            <AccountData />
            <p className="text-slate-600 text-xs mt-2">
              <a href="/privacy" className="hover:text-slate-400">Privacy Policy</a>
              {' · '}
              <a href="/terms" className="hover:text-slate-400">Terms</a>
            </p>
          </div>

          {/* Config file hint */}
          <div className="bg-amber-500/5 border border-amber-500/20 rounded-xl p-5">
            <div className="flex items-start gap-3">
              <Key className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-amber-300 font-medium text-sm mb-1">Configuration is file-based</p>
                <p className="text-amber-200/60 text-xs leading-relaxed">
                  All settings are controlled via <code className="bg-amber-500/10 px-1 rounded">.env</code> and{' '}
                  <code className="bg-amber-500/10 px-1 rounded">flowtide.config.yml</code> in the project root.
                  Changes require a service restart. See the README for full documentation.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
