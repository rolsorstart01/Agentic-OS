import type { WebSocket } from 'ws';
import type { WsEnvelope, NodeRegisterPayload, NodeHeartbeatPayload } from '@flowtide/shared-types';
import type { WsBroker } from '../broker.js';
import type { NodeRegistry } from '../../services/node-registry.js';
import { createHash, timingSafeEqual } from 'crypto';
import { env } from '../../config/env.js';

// Constant-time comparison so the join token can't be guessed from response timing.
function tokenMatches(given: unknown): boolean {
  const a = createHash('sha256').update(String(given ?? '')).digest();
  const b = createHash('sha256').update(env.WORKER_JOIN_TOKEN).digest();
  return timingSafeEqual(a, b);
}

export function registerNodeHandlers(broker: WsBroker, registry: NodeRegistry): void {
  broker.on('NODE_REGISTER', async (envelope: WsEnvelope, ws: WebSocket) => {
    const payload = envelope.payload as NodeRegisterPayload;

    if (!tokenMatches(payload?.joinToken)) {
      ws.send(JSON.stringify({ type: 'AUTH_FAIL', payload: { reason: 'Invalid join token' } }));
      ws.close(4001, 'Invalid join token');
      return;
    }

    const node = registry.register({
      hostname: payload.hostname,
      hardware: payload.hardware,
      capabilities: payload.capabilities,
      models: payload.models,
      maxConcurrentTasks: payload.maxConcurrentTasks,
    });

    broker.registerNode(node.id, ws);

    broker.sendToNode(node.id, 'AUTH_OK', { nodeId: node.id });

    // Broadcast updated cluster state to all clients
    broker.broadcastToClients('CLUSTER_STATE', {
      nodes: registry.getOnline(),
      timestamp: Date.now(),
    });

    console.log(`[node-registry] Worker ${node.hostname} joined as ${node.id}`);
  });

  broker.on('NODE_HEARTBEAT', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as NodeHeartbeatPayload;
    registry.heartbeat(envelope.nodeId, payload);
  });

  broker.on('NODE_DEREGISTER', async (envelope: WsEnvelope) => {
    registry.deregister(envelope.nodeId);
    broker.broadcastToClients('CLUSTER_STATE', {
      nodes: registry.getOnline(),
      timestamp: Date.now(),
    });
    console.log(`[node-registry] Worker ${envelope.nodeId} left`);
  });
}
