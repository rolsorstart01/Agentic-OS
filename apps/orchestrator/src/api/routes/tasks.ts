import type { FastifyInstance } from 'fastify';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.middleware.js';
import { getTaskQueue } from '../../services/queue.js';

const CreateTaskSchema = z.object({
  agentId: z.string().uuid(),
  prompt: z.string().min(1).max(50_000),
  model: z.string().max(200).optional(),
  fallbackToCloud: z.boolean().default(false),
  sessionId: z.string().max(100).optional(),
});

export async function taskRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  // POST /api/tasks — submit a new task
  // Each task runs an LLM (and maybe a paid cloud model), so cap how fast one IP can start them.
  app.post('/', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (request, reply) => {
    const body = CreateTaskSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ success: false, error: body.error.flatten() });
    }

    const agent = app.db.prepare('SELECT * FROM agents WHERE id = ?').get(body.data.agentId) as
      | { id: string; model: string; fallback_model: string; capabilities: string; require_confirmation: number; name: string; type: string; system_prompt: string; max_context_tokens: number; created_at: number; updated_at: number }
      | undefined;

    if (!agent) {
      return reply.status(404).send({ success: false, error: 'Agent not found' });
    }

    const capabilities: string[] = JSON.parse(agent.capabilities);
    const model = body.data.model ?? agent.model;
    const sessionId = body.data.sessionId ?? uuidv4();
    const taskId = uuidv4();
    const now = Date.now();

    app.db.prepare(`
      INSERT INTO tasks (id, agent_id, session_id, user_id, prompt, model, fallback_to_cloud, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(taskId, body.data.agentId, sessionId, request.user.sub, body.data.prompt, model, body.data.fallbackToCloud ? 1 : 0, now);

    // Select optimal worker
    const worker = app.nodeRegistry.selectWorker(capabilities);

    if (!worker) {
      // Try to queue for retry when a worker comes online
      const queue = getTaskQueue();
      if (queue) {
        await queue.add('pending-task', {
          taskId, agentId: agent.id, sessionId,
          workerId: '', model,
          messages: [{ role: 'user', content: body.data.prompt }],
        }, { delay: 5000 });
        return reply.status(202).send({
          success: true,
          data: { taskId, sessionId, workerId: null, queued: true },
        });
      }
      app.db.prepare("UPDATE tasks SET status = 'error', error = ? WHERE id = ?")
        .run('No available worker nodes with required capabilities', taskId);
      return reply.status(503).send({
        success: false,
        error: 'No available worker nodes',
        code: 'NO_WORKER',
      });
    }

    // Increment worker task count optimistically
    worker.activeTaskCount++;
    if (worker.activeTaskCount >= worker.maxConcurrentTasks) worker.status = 'busy';

    app.db.prepare("UPDATE tasks SET status = 'running', worker_id = ? WHERE id = ?")
      .run(worker.id, taskId);

    // Dispatch to worker via WebSocket
    const dispatched = app.wsBroker.sendToNode(worker.id, 'TASK_DISPATCH', {
      taskId,
      agentId: agent.id,
      sessionId,
      userId: request.user.sub,
      prompt: body.data.prompt,
      model,
      fallbackToCloud: body.data.fallbackToCloud,
      capabilities,
      agentDefinition: {
        id: agent.id,
        name: agent.name,
        type: agent.type,
        model: agent.model,
        fallbackModel: agent.fallback_model,
        systemPrompt: agent.system_prompt,
        capabilities,
        maxContextTokens: agent.max_context_tokens,
        requireConfirmation: agent.require_confirmation === 1,
        createdAt: agent.created_at,
        updatedAt: agent.updated_at,
      },
    });

    if (!dispatched) {
      app.db.prepare("UPDATE tasks SET status = 'error', error = ? WHERE id = ?")
        .run('Failed to dispatch to worker', taskId);
      return reply.status(503).send({ success: false, error: 'Worker dispatch failed', code: 'DISPATCH_FAILED' });
    }

    return reply.status(202).send({ success: true, data: { taskId, sessionId, workerId: worker.id } });
  });

  // GET /api/tasks/:id
  app.get<{ Params: { id: string } }>('/:id', async (request, reply) => {
    // Only the user who created a task can read it.
    const task = app.db
      .prepare('SELECT * FROM tasks WHERE id = ? AND user_id = ?')
      .get(request.params.id, request.user.sub);
    if (!task) return reply.status(404).send({ success: false, error: 'Task not found' });
    return reply.send({ success: true, data: task });
  });

  // GET /api/tasks?status=&agentId=&limit=&offset=
  app.get<{
    Querystring: { status?: string; agentId?: string; limit?: number; offset?: number };
  }>('/', async (request, reply) => {
    const { status, agentId } = request.query;
    const limit = Math.min(Math.max(Number(request.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(request.query.offset) || 0, 0);
    let query = 'SELECT * FROM tasks WHERE user_id = ?';
    const params: unknown[] = [request.user.sub];

    if (status) { query += ' AND status = ?'; params.push(status); }
    if (agentId) { query += ' AND agent_id = ?'; params.push(agentId); }
    query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const tasks = app.db.prepare(query).all(...params);
    return reply.send({ success: true, data: tasks });
  });
}
