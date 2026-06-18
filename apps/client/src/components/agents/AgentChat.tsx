'use client';
import { useState, useRef } from 'react';
import { useTask } from '@/hooks/useTask';
import { StreamingText } from './StreamingText';
import { ToolConfirmModal } from './ToolConfirmModal';
import { Send, Loader2 } from 'lucide-react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  id: string;
}

interface Props {
  agentId: string;
  agentName: string;
}

export function AgentChat({ agentId, agentName }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const { state, submitTask, confirmTool } = useTask(agentId);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || state.status === 'running') return;

    const userMsg: Message = { role: 'user', content: input, id: crypto.randomUUID() };
    setMessages((m) => [...m, userMsg]);
    setInput('');

    await submitTask(input);
  };

  // When task completes, add assistant message
  const prevStatus = useRef(state.status);
  if (prevStatus.current === 'running' && state.status === 'complete' && state.fullText) {
    prevStatus.current = 'complete';
    setMessages((m) => [
      ...m,
      { role: 'assistant', content: state.fullText, id: crypto.randomUUID() },
    ]);
  } else if (prevStatus.current !== state.status) {
    prevStatus.current = state.status;
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit(e as unknown as React.FormEvent);
    }
  };

  return (
    <div className="flex flex-col h-full">
      {state.pendingConfirm && (
        <ToolConfirmModal confirm={state.pendingConfirm} onConfirm={confirmTool} />
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 && (
          <div className="text-center text-slate-500 mt-20">
            <p className="text-lg font-medium text-slate-400 mb-2">{agentName}</p>
            <p className="text-sm">Start a conversation</p>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={msg.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
            <div
              className={
                msg.role === 'user'
                  ? 'max-w-xl bg-brand-500/20 text-brand-100 rounded-2xl rounded-tr-sm px-4 py-3 text-sm'
                  : 'max-w-2xl bg-surface-raised rounded-2xl rounded-tl-sm px-4 py-3'
              }
            >
              {msg.role === 'assistant' ? (
                <StreamingText text={msg.content} isStreaming={false} />
              ) : (
                <p className="whitespace-pre-wrap">{msg.content}</p>
              )}
            </div>
          </div>
        ))}

        {/* Live streaming */}
        {state.status === 'running' && state.fullText && (
          <div className="flex justify-start">
            <div className="max-w-2xl bg-surface-raised rounded-2xl rounded-tl-sm px-4 py-3">
              <StreamingText text={state.fullText} isStreaming />
            </div>
          </div>
        )}

        {state.status === 'error' && (
          <div className="flex justify-start">
            <div className="max-w-xl bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl px-4 py-3 text-sm">
              {state.error}
            </div>
          </div>
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="p-4 border-t border-white/5 bg-surface flex items-end gap-3"
      >
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Message the agent... (Enter to send, Shift+Enter for newline)"
          rows={1}
          className="flex-1 resize-none bg-surface-raised rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 border border-white/10 focus:border-brand-500/50 focus:outline-none focus:ring-1 focus:ring-brand-500/30 transition-colors max-h-40 overflow-y-auto"
        />
        <button
          type="submit"
          disabled={!input.trim() || state.status === 'running'}
          className="flex-shrink-0 w-10 h-10 rounded-xl bg-brand-500 hover:bg-brand-600 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
        >
          {state.status === 'running' ? (
            <Loader2 className="w-4 h-4 text-white animate-spin" />
          ) : (
            <Send className="w-4 h-4 text-white" />
          )}
        </button>
      </form>
    </div>
  );
}
