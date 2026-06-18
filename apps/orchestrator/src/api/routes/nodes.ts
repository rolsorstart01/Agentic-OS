import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../middleware/auth.middleware.js';

export async function nodeRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  // GET /api/nodes — all online nodes with hardware stats
  app.get('/', async (_request, reply) => {
    return reply.send({ success: true, data: app.nodeRegistry.getOnline() });
  });

  // GET /api/nodes/:id
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const node = app.nodeRegistry.get(request.params.id);
    if (!node) return reply.status(404).send({ success: false, error: 'Node not found' });
    return reply.send({ success: true, data: node });
  });
}
