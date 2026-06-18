import type {
  WsEnvelope,
  TaskUpdatePayload,
  TaskCompletePayload,
  TaskErrorPayload,
  ToolConfirmPayload,
} from '@flowtide/shared-types';
import type { WsBroker } from '../broker.js';
import type { NodeRegistry } from '../../services/node-registry.js';
import type Database from 'better-sqlite3';

export function registerAgentHandlers(
  broker: WsBroker,
  registry: NodeRegistry,
  db: Database.Database,
): void {
  // Streaming chunk from worker → forward to subscribed client
  broker.on('TASK_UPDATE', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as TaskUpdatePayload;
    broker.forwardTaskUpdate(payload.taskId, 'CLIENT_STREAM', payload);
  });

  // Task finished successfully
  broker.on('TASK_COMPLETE', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as TaskCompletePayload;
    const now = Date.now();

    db.prepare(`
      UPDATE tasks
      SET status = 'complete', result = ?, completed_at = ?, total_tokens = ?, duration_ms = ?
      WHERE id = ?
    `).run(payload.result, now, payload.totalTokens, payload.durationMs, payload.taskId);

    broker.forwardTaskUpdate(payload.taskId, 'TASK_COMPLETE', payload);

    // Update node load count
    const node = registry.get(envelope.nodeId);
    if (node) {
      node.activeTaskCount = Math.max(0, node.activeTaskCount - 1);
      if (node.activeTaskCount === 0) node.status = 'idle';
    }
  });

  // Task failed
  broker.on('TASK_ERROR', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as TaskErrorPayload;

    db.prepare(`
      UPDATE tasks SET status = 'error', error = ?, completed_at = ? WHERE id = ?
    `).run(payload.error, Date.now(), payload.taskId);

    broker.forwardTaskUpdate(payload.taskId, 'TASK_ERROR', payload);

    const node = registry.get(envelope.nodeId);
    if (node) {
      node.activeTaskCount = Math.max(0, node.activeTaskCount - 1);
      if (node.activeTaskCount === 0) node.status = 'idle';
    }
  });

  // Tool confirmation request: worker → orchestrator → client
  broker.on('TOOL_CONFIRM', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as ToolConfirmPayload;
    broker.forwardTaskUpdate(payload.taskId, 'TOOL_CONFIRM', payload);
  });

  // Tool confirmation response: client → orchestrator → worker
  broker.on('TOOL_CONFIRM_RESPONSE', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as { taskId: string; confirmed: boolean; workerNodeId: string };
    broker.sendToNode(payload.workerNodeId, 'TOOL_CONFIRM_RESPONSE', payload);
  });
}
