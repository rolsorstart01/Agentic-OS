'use client';
import { useState, useCallback } from 'react';
import { useWsEvent } from './useOrchestrator';
import { wsClient } from '@/lib/ws-client';
import { api } from '@/lib/api';
import type {
  TaskUpdatePayload,
  TaskCompletePayload,
  TaskErrorPayload,
  ToolConfirmPayload,
} from '@flowtide/shared-types';

export interface TaskState {
  taskId: string | null;
  status: 'idle' | 'running' | 'complete' | 'error';
  chunks: string[];
  fullText: string;
  error: string | null;
  pendingConfirm: ToolConfirmPayload | null;
}

export function useTask(agentId: string) {
  const [state, setState] = useState<TaskState>({
    taskId: null,
    status: 'idle',
    chunks: [],
    fullText: '',
    error: null,
    pendingConfirm: null,
  });

  const submitTask = useCallback(
    async (prompt: string, options?: { model?: string; fallbackToCloud?: boolean }) => {
      setState({ taskId: null, status: 'running', chunks: [], fullText: '', error: null, pendingConfirm: null });

      const result = await api.post<{ data: { taskId: string; sessionId: string } }>('/tasks', {
        agentId,
        prompt,
        model: options?.model,
        fallbackToCloud: options?.fallbackToCloud ?? false,
      });

      const { taskId } = result.data;
      setState((s) => ({ ...s, taskId }));
      wsClient.subscribeToTask(taskId);
    },
    [agentId],
  );

  useWsEvent('CLIENT_STREAM', (envelope) => {
    const payload = envelope.payload as TaskUpdatePayload;
    if (payload.taskId !== state.taskId) return;
    setState((s) => ({
      ...s,
      chunks: [...s.chunks, payload.chunk],
      fullText: s.fullText + payload.chunk,
    }));
  });

  useWsEvent('TASK_COMPLETE', (envelope) => {
    const payload = envelope.payload as TaskCompletePayload;
    if (payload.taskId !== state.taskId) return;
    setState((s) => ({ ...s, status: 'complete', fullText: payload.result }));
  });

  useWsEvent('TASK_ERROR', (envelope) => {
    const payload = envelope.payload as TaskErrorPayload;
    if (payload.taskId !== state.taskId) return;
    setState((s) => ({ ...s, status: 'error', error: payload.error }));
  });

  useWsEvent('TOOL_CONFIRM', (envelope) => {
    const payload = envelope.payload as ToolConfirmPayload;
    if (payload.taskId !== state.taskId) return;
    setState((s) => ({ ...s, pendingConfirm: payload }));
  });

  const confirmTool = useCallback(
    (confirmed: boolean) => {
      if (!state.pendingConfirm || !state.taskId) return;
      wsClient.send('TOOL_CONFIRM_RESPONSE', {
        taskId: state.taskId,
        confirmed,
      });
      setState((s) => ({ ...s, pendingConfirm: null }));
    },
    [state.pendingConfirm, state.taskId],
  );

  return { state, submitTask, confirmTool };
}
