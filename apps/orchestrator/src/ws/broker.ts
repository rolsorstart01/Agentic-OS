import type { WebSocket } from 'ws';
import { createEnvelope, parseEnvelope, serializeEnvelope } from '@flowtide/ws-protocol';
import type { WsEnvelope, WsMessageType } from '@flowtide/shared-types';

type MessageHandler = (envelope: WsEnvelope, ws: WebSocket) => void | Promise<void>;

export class WsBroker {
  // nodeId → WebSocket (worker nodes)
  private nodeConnections = new Map<string, WebSocket>();
  // sessionId → WebSocket (browser clients)
  private clientConnections = new Map<string, WebSocket>();
  // taskId → sessionId (for routing task updates back to clients)
  private taskSubscriptions = new Map<string, string>();

  private handlers = new Map<WsMessageType, MessageHandler[]>();

  on(type: WsMessageType, handler: MessageHandler): void {
    const existing = this.handlers.get(type) ?? [];
    existing.push(handler);
    this.handlers.set(type, existing);
  }

  async dispatch(raw: string, ws: WebSocket): Promise<void> {
    const envelope = parseEnvelope(raw);
    if (!envelope) return;

    const handlers = this.handlers.get(envelope.type) ?? [];
    for (const handler of handlers) {
      await handler(envelope, ws);
    }
  }

  // ─── Node connections ───────────────────────────────────────────────────────

  registerNode(nodeId: string, ws: WebSocket): void {
    this.nodeConnections.set(nodeId, ws);
    ws.on('close', () => this.nodeConnections.delete(nodeId));
  }

  sendToNode(nodeId: string, type: WsMessageType, payload: unknown): boolean {
    const ws = this.nodeConnections.get(nodeId);
    if (!ws || ws.readyState !== ws.OPEN) return false;
    ws.send(serializeEnvelope(createEnvelope(type, 'orchestrator', payload)));
    return true;
  }

  getNodeIdForSocket(ws: WebSocket): string | null {
    for (const [nodeId, socket] of this.nodeConnections) if (socket === ws) return nodeId;
    return null;
  }

  getConnectedNodeIds(): string[] {
    return Array.from(this.nodeConnections.keys());
  }

  // ─── Client connections ──────────────────────────────────────────────────────

  registerClient(sessionId: string, ws: WebSocket): void {
    this.clientConnections.set(sessionId, ws);
    ws.on('close', () => {
      this.clientConnections.delete(sessionId);
      // Clean up task subscriptions for this session
      for (const [taskId, sid] of this.taskSubscriptions.entries()) {
        if (sid === sessionId) this.taskSubscriptions.delete(taskId);
      }
    });
  }

  sendToClient(sessionId: string, type: WsMessageType, payload: unknown): boolean {
    const ws = this.clientConnections.get(sessionId);
    if (!ws || ws.readyState !== ws.OPEN) return false;
    ws.send(serializeEnvelope(createEnvelope(type, 'orchestrator', payload, sessionId)));
    return true;
  }

  broadcastToClients(type: WsMessageType, payload: unknown): void {
    const envelope = serializeEnvelope(createEnvelope(type, 'orchestrator', payload));
    for (const ws of this.clientConnections.values()) {
      if (ws.readyState === ws.OPEN) ws.send(envelope);
    }
  }

  // ─── Task subscriptions ──────────────────────────────────────────────────────

  subscribeClientToTask(sessionId: string, taskId: string): void {
    this.taskSubscriptions.set(taskId, sessionId);
  }

  forwardTaskUpdate(taskId: string, type: WsMessageType, payload: unknown): void {
    const sessionId = this.taskSubscriptions.get(taskId);
    if (sessionId) this.sendToClient(sessionId, type, payload);
  }
}
