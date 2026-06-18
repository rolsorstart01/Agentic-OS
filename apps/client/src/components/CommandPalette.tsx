'use client';
import { useEffect, useRef, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, MessageSquare, Server, Brain, Puzzle, Settings, LogOut } from 'lucide-react';
import { clsx } from 'clsx';
import { clearAccessToken } from '@/lib/api';

interface Command {
  id: string;
  label: string;
  description?: string;
  icon: React.ElementType;
  action: () => void;
  keywords?: string[];
}

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const commands: Command[] = [
    { id: 'agents', label: 'Open Agents', icon: MessageSquare, action: () => router.push('/'), keywords: ['chat', 'talk'] },
    { id: 'nodes', label: 'Open Nodes', description: 'View cluster worker nodes', icon: Server, action: () => router.push('/nodes'), keywords: ['cluster', 'workers', 'gpu'] },
    { id: 'memory', label: 'Open Memory Graph', description: 'Explore the knowledge graph', icon: Brain, action: () => router.push('/memory'), keywords: ['graph', 'knowledge', 'embeddings'] },
    { id: 'models', label: 'Open Models', description: 'Manage and pull Ollama models', icon: Brain, action: () => router.push('/models'), keywords: ['ollama', 'pull', 'llm'] },
    { id: 'plugins', label: 'Open Plugins', description: 'View plugin status and config', icon: Puzzle, action: () => router.push('/plugins'), keywords: ['github', 'obsidian', 'trading'] },
    { id: 'settings', label: 'Open Settings', icon: Settings, action: () => router.push('/settings'), keywords: ['config', 'preferences'] },
    {
      id: 'logout', label: 'Sign Out', description: 'Clear session and return to login', icon: LogOut,
      action: () => { clearAccessToken(); router.push('/login'); },
      keywords: ['logout', 'signout', 'exit'],
    },
  ];

  const filtered = query.trim()
    ? commands.filter((c) => {
        const q = query.toLowerCase();
        return (
          c.label.toLowerCase().includes(q) ||
          c.description?.toLowerCase().includes(q) ||
          c.keywords?.some((k) => k.includes(q))
        );
      })
    : commands;

  const run = useCallback(
    (cmd: Command) => {
      setOpen(false);
      setQuery('');
      cmd.action();
    },
    [],
  );

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        setQuery('');
        setSelected(0);
      }
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === 'Enter') {
      const cmd = filtered[selected];
      if (cmd) run(cmd);
    }
  };

  useEffect(() => {
    const el = listRef.current?.children[selected] as HTMLElement | undefined;
    el?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/60 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg mx-4 bg-surface-raised border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search bar */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/5">
          <Search className="w-4 h-4 text-slate-500 flex-shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search commands..."
            className="flex-1 bg-transparent text-white placeholder-slate-600 text-sm focus:outline-none"
          />
          <kbd className="text-slate-600 text-xs border border-white/10 rounded px-1.5 py-0.5 font-mono">ESC</kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="py-1.5 max-h-80 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-slate-600 text-sm">No commands found</p>
          ) : (
            filtered.map((cmd, i) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.id}
                  onClick={() => run(cmd)}
                  className={clsx(
                    'w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
                    i === selected ? 'bg-white/5' : 'hover:bg-white/[0.03]',
                  )}
                >
                  <div className={clsx('w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0',
                    i === selected ? 'bg-brand-600' : 'bg-surface',
                  )}>
                    <Icon className="w-3.5 h-3.5 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-sm font-medium leading-none mb-0.5">{cmd.label}</p>
                    {cmd.description && (
                      <p className="text-slate-500 text-xs truncate">{cmd.description}</p>
                    )}
                  </div>
                  {i === selected && (
                    <kbd className="text-slate-500 text-xs border border-white/10 rounded px-1.5 py-0.5 font-mono flex-shrink-0">
                      ↵
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-white/5 flex items-center gap-4 text-slate-600 text-xs">
          <span><kbd className="font-mono">↑↓</kbd> navigate</span>
          <span><kbd className="font-mono">↵</kbd> select</span>
          <span><kbd className="font-mono">⌘K</kbd> toggle</span>
        </div>
      </div>
    </div>
  );
}
