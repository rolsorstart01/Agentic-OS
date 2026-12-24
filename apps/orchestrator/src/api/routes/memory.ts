import type { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.middleware.js';

const CreateNodeSchema = z.object({
  label: z.string().min(1).max(200),
  type: z.enum(['concept', 'entity', 'preference', 'fact']),
  content: z.string().min(1).max(20_000),
  agentId: z.string().max(100).optional(),
  sessionId: z.string().max(100).optional(),
});

const CreateEdgeSchema = z.object({
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
  relation: z.string().min(1).max(100),
  weight: z.number().min(0).max(10).default(1.0),
});

export async function memoryRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  // GET /api/memory/search?q=&limit=
  app.get<{ Querystring: { q: string; limit?: number } }>('/search', async (request, reply) => {
    const { q } = request.query;
    const limit = Math.min(Math.max(Number(request.query.limit) || 20, 1), 100);
    if (!q?.trim()) return reply.send({ success: true, data: [] });
    if (q.length > 200) return reply.status(400).send({ success: false, error: 'Query too long' });

    const rows = app.db.prepare(`
      SELECT n.* FROM memory_nodes n
      JOIN memory_fts f ON n.id = f.id
      WHERE memory_fts MATCH ? ORDER BY rank LIMIT ?
    `).all(`${q}*`, limit);

    return reply.send({ success: true, data: rows });
  });

  // GET /api/memory/nodes/:id/neighbors — 2-hop graph expansion
  app.get<{ Params: { id: string }; Querystring: { hops?: number } }>(
    '/nodes/:id/neighbors',
    async (request, reply) => {
      const { id } = request.params;
      const hops = Math.min(Math.max(Number(request.query.hops) || 2, 1), 3);

      const visited = new Set<string>([id]);
      const queue = [id];
      const edges: unknown[] = [];

      for (let hop = 0; hop < hops && queue.length > 0; hop++) {
        const current = queue.splice(0);
        const placeholders = current.map(() => '?').join(',');
        const newEdges = app.db.prepare(`
          SELECT * FROM memory_edges WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})
        `).all(...current, ...current) as Array<{ source_id: string; target_id: string }>;

        for (const edge of newEdges) {
          edges.push(edge);
          [edge.source_id, edge.target_id].forEach((nid) => {
            if (!visited.has(nid)) { visited.add(nid); queue.push(nid); }
          });
        }
      }

      const nodeIds = Array.from(visited);
      const placeholders = nodeIds.map(() => '?').join(',');
      const nodes = app.db.prepare(`SELECT * FROM memory_nodes WHERE id IN (${placeholders})`).all(...nodeIds);

      return reply.send({ success: true, data: { nodes, edges } });
    },
  );

  // POST /api/memory/nodes
  app.post('/nodes', async (request, reply) => {
    const body = CreateNodeSchema.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ success: false, error: body.error.flatten() });

    const id = uuidv4();
    const now = Date.now();
    app.db.prepare(`
      INSERT INTO memory_nodes (id, label, type, content, created_at, updated_at, agent_id, session_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, body.data.label, body.data.type, body.data.content, now, now, body.data.agentId ?? null, body.data.sessionId ?? null);

    const node = app.db.prepare('SELECT * FROM memory_nodes WHERE id = ?').get(id);
    return reply.status(201).send({ success: true, data: node });
  });

  // POST /api/memory/edges
  app.post('/edges', async (request, reply) => {
    const body = CreateEdgeSchema.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ success: false, error: body.error.flatten() });

    const id = uuidv4();
    const now = Date.now();
    app.db.prepare(`
      INSERT OR REPLACE INTO memory_edges (id, source_id, target_id, relation, weight, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, body.data.sourceId, body.data.targetId, body.data.relation, body.data.weight, now);

    return reply.status(201).send({ success: true, data: { id, ...body.data, createdAt: now } });
  });

  // DELETE /api/memory/nodes/:id
  app.delete<{ Params: { id: string } }>('/nodes/:id', async (request, reply) => {
    const result = app.db.prepare('DELETE FROM memory_nodes WHERE id = ?').run(request.params.id);
    if (result.changes === 0) return reply.status(404).send({ success: false, error: 'Node not found' });
    return reply.send({ success: true });
  });
}
