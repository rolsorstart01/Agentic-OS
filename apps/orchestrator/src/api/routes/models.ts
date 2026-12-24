import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';

// Ollama model names look like llama3.1:8b or org/model:tag.
const PullSchema = z.object({ model: z.string().min(1).max(200).regex(/^[\w.\-/:]+$/) });

export async function modelRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  // GET /api/models — deduplicated models across all online nodes
  app.get('/', async (_request, reply) => {
    const nodes = app.nodeRegistry.getOnline();
    const modelMap = new Map<string, string[]>();

    for (const node of nodes) {
      for (const model of node.models) {
        const hosts = modelMap.get(model) ?? [];
        hosts.push(node.hostname);
        modelMap.set(model, hosts);
      }
    }

    const models = Array.from(modelMap.entries()).map(([name, nodes]) => ({ name, nodes }));
    return reply.send({ success: true, data: models });
  });

  // POST /api/models/pull — broadcast pull request to all online workers
  app.post('/pull', { preHandler: requireAdmin }, async (request, reply) => {
    const body = PullSchema.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ success: false, error: body.error.flatten() });

    const nodes = app.nodeRegistry.getOnline();
    if (nodes.length === 0) {
      return reply.status(503).send({ success: false, error: 'No online worker nodes' });
    }

    let dispatched = 0;
    for (const node of nodes) {
      if (app.wsBroker.sendToNode(node.id, 'TASK_DISPATCH', {
        type: 'MODEL_PULL',
        model: body.data.model,
      })) {
        dispatched++;
      }
    }

    return reply.send({
      success: true,
      data: { model: body.data.model, dispatchedToNodes: dispatched },
    });
  });
}
