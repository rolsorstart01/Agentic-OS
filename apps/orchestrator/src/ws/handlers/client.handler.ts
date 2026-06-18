import type { WsEnvelope } from '@flowtide/shared-types';
import type { WsBroker } from '../broker.js';
import type { NodeRegistry } from '../../services/node-registry.js';

export function registerClientHandlers(broker: WsBroker, registry: NodeRegistry): void {
  // Client subscribes to a specific task's stream
  broker.on('CLIENT_TASK_SUB', async (envelope: WsEnvelope) => {
    const payload = envelope.payload as { taskId: string };
    if (envelope.sessionId) {
      broker.subscribeClientToTask(envelope.sessionId, payload.taskId);
    }
  });

  // Client requests current cluster snapshot
  broker.on('CLUSTER_STATE', async (envelope: WsEnvelope) => {
    if (envelope.sessionId) {
      broker.sendToClient(envelope.sessionId, 'CLUSTER_STATE', {
        nodes: registry.getOnline(),
        timestamp: Date.now(),
      });
    }
  });
}
