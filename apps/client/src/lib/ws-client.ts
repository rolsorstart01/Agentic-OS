'use client';
import { parseEnvelope, serializeEnvelope, createEnvelope } from '@flowtide/ws-protocol';
import type { WsEnvelope, WsMessageType } from '@flowtide/shared-types';

type MessageHandler = (envelope: WsEnvelope) => void;

class OrchestratorWsClient {
  private ws: WebSocket | null = null;
  private handlers = new Map<WsMessageType, Set<MessageHandler>>();
  private sessionId: string | null = null;
  private reconnectAttempts = 0;
  private readonly maxReconnects = 20;

  connect(url: string, accessToken: string, sessionId: string): void {
    this.sessionId = sessionId;
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.ws?.send(JSON.stringify({ type: 'AUTH', token: accessToken, sessionId }));
    };

    this.ws.onmessage = (event: MessageEvent<string>) => {
      const envelope = parseEnvelope(event.data);
      if (!envelope) return;
      const handlers = this.handlers.get(envelope.type);
      handlers?.forEach((h) => h(envelope));
    };

    this.ws.onclose = () => {
      const delay = Math.min(1000 * 2 ** this.reconnectAttempts, 30_000);
      this.reconnectAttempts++;
      if (this.reconnectAttempts <= this.maxReconnects) {
        setTimeout(() => this.connect(url, accessToken, sessionId), delay);
      }
    };

    this.ws.onerror = (e) => console.error('[ws] error', e);
  }

  on(type: WsMessageType, handler: MessageHandler): () => void {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(handler);
    return () => this.handlers.get(type)?.delete(handler);
  }

  send(type: WsMessageType, payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(
        serializeEnvelope(createEnvelope(type, this.sessionId ?? 'client', payload, this.sessionId ?? undefined)),
      );
    }
  }

  subscribeToTask(taskId: string): void {
    this.send('CLIENT_TASK_SUB', { taskId });
  }

  disconnect(): void {
    this.ws?.close();
    this.ws = null;
  }
}

export const wsClient = new OrchestratorWsClient();
