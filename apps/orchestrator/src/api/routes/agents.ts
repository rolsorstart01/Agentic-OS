import type { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { requireAdmin, requireAuth } from '../middleware/auth.middleware.js';

const CreateAgentSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['manager', 'developer', 'custom']),
  model: z.string().min(1).max(200),
  fallbackModel: z.string().max(200),
  systemPrompt: z.string().max(20_000),
  capabilities: z.array(z.string().max(100)).max(50).default([]),
  maxContextTokens: z.number().int().min(256).max(1_000_000).default(8192),
  requireConfirmation: z.boolean().default(true),
});

export async function agentRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  // GET /api/agents
  app.get('/', async (request, reply) => {
    const agents = app.db.prepare('SELECT * FROM agents ORDER BY created_at DESC').all();
    return reply.send({ success: true, data: agents.map(deserializeAgent) });
  });

  // GET /api/agents/:id
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    const agent = app.db.prepare('SELECT * FROM agents WHERE id = ?').get(request.params.id);
    if (!agent) return reply.status(404).send({ success: false, error: 'Agent not found' });
    return reply.send({ success: true, data: deserializeAgent(agent as RawAgent) });
  });

  // POST /api/agents
  // Changing agents (their prompts, models and tools) is admin-only.
  app.post('/', { preHandler: requireAdmin }, async (request, reply) => {
    const body = CreateAgentSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ success: false, error: body.error.flatten() });
    }

    const now = Date.now();
    const id = uuidv4();
    const { name, type, model, fallbackModel, systemPrompt, capabilities, maxContextTokens, requireConfirmation } = body.data;

    app.db.prepare(`
      INSERT INTO agents (id, name, type, model, fallback_model, system_prompt, capabilities,
        max_context_tokens, require_confirmation, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, name, type, model, fallbackModel, systemPrompt,
      JSON.stringify(capabilities), maxContextTokens, requireConfirmation ? 1 : 0, now, now);

    const agent = app.db.prepare('SELECT * FROM agents WHERE id = ?').get(id);
    return reply.status(201).send({ success: true, data: deserializeAgent(agent as RawAgent) });
  });

  // PATCH /api/agents/:id
  app.patch<{ Params: { id: string } }>('/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const existing = app.db.prepare('SELECT * FROM agents WHERE id = ?').get(request.params.id);
    if (!existing) return reply.status(404).send({ success: false, error: 'Agent not found' });

    const body = CreateAgentSchema.partial().safeParse(request.body);
    if (!body.success) return reply.status(400).send({ success: false, error: body.error.flatten() });

    const updates: string[] = [];
    const values: unknown[] = [];

    const d = body.data;
    if (d.name !== undefined) { updates.push('name = ?'); values.push(d.name); }
    if (d.model !== undefined) { updates.push('model = ?'); values.push(d.model); }
    if (d.fallbackModel !== undefined) { updates.push('fallback_model = ?'); values.push(d.fallbackModel); }
    if (d.systemPrompt !== undefined) { updates.push('system_prompt = ?'); values.push(d.systemPrompt); }
    if (d.capabilities !== undefined) { updates.push('capabilities = ?'); values.push(JSON.stringify(d.capabilities)); }
    if (d.maxContextTokens !== undefined) { updates.push('max_context_tokens = ?'); values.push(d.maxContextTokens); }
    if (d.requireConfirmation !== undefined) { updates.push('require_confirmation = ?'); values.push(d.requireConfirmation ? 1 : 0); }

    if (updates.length === 0) return reply.send({ success: true, data: deserializeAgent(existing as RawAgent) });

    updates.push('updated_at = ?');
    values.push(Date.now());
    values.push(request.params.id);

    app.db.prepare(`UPDATE agents SET ${updates.join(', ')} WHERE id = ?`).run(...values);

    const updated = app.db.prepare('SELECT * FROM agents WHERE id = ?').get(request.params.id);
    return reply.send({ success: true, data: deserializeAgent(updated as RawAgent) });
  });

  // DELETE /api/agents/:id
  app.delete<{ Params: { id: string } }>('/:id', { preHandler: requireAdmin }, async (request, reply) => {
    const result = app.db.prepare('DELETE FROM agents WHERE id = ?').run(request.params.id);
    if (result.changes === 0) return reply.status(404).send({ success: false, error: 'Agent not found' });
    return reply.send({ success: true });
  });
}

interface RawAgent {
  id: string;
  name: string;
  type: string;
  model: string;
  fallback_model: string;
  system_prompt: string;
  capabilities: string;
  max_context_tokens: number;
  require_confirmation: number;
  created_at: number;
  updated_at: number;
}

function deserializeAgent(raw: RawAgent) {
  return {
    id: raw.id,
    name: raw.name,
    type: raw.type,
    model: raw.model,
    fallbackModel: raw.fallback_model,
    systemPrompt: raw.system_prompt,
    capabilities: JSON.parse(raw.capabilities) as string[],
    maxContextTokens: raw.max_context_tokens,
    requireConfirmation: raw.require_confirmation === 1,
    createdAt: raw.created_at,
    updatedAt: raw.updated_at,
  };
}
