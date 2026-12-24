import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyWebSocket from '@fastify/websocket';
import { readFileSync } from 'fs';
import type { WebSocket } from 'ws';
import { parseEnvelope, serializeEnvelope } from '@flowtide/ws-protocol';
import type { WsMessageType } from '@flowtide/shared-types';

import { env } from './config/env.js';
import { openDatabase, runMigrations } from './db/schema.js';
import { NodeRegistry } from './services/node-registry.js';
import { WsBroker } from './ws/broker.js';
import { registerNodeHandlers } from './ws/handlers/node.handler.js';
import { registerAgentHandlers } from './ws/handlers/agent.handler.js';
import { registerClientHandlers } from './ws/handlers/client.handler.js';
import { authRoutes } from './api/routes/auth.js';
import { agentRoutes } from './api/routes/agents.js';
import { taskRoutes } from './api/routes/tasks.js';
import { nodeRoutes } from './api/routes/nodes.js';
import { memoryRoutes } from './api/routes/memory.js';
import { modelRoutes } from './api/routes/models.js';
import { pluginRoutes } from './api/routes/plugins.js';
import { seedDefaultAgents } from './services/seed.js';
import { closeQueue } from './services/queue.js';
import type Database from 'better-sqlite3';

declare module 'fastify' {
  interface FastifyInstance {
    db: Database.Database;
    nodeRegistry: NodeRegistry;
    wsBroker: WsBroker;
  }
}

export async function buildServer() {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'development' ? 'info' : 'warn',
      transport: env.NODE_ENV === 'development'
        ? { target: 'pino-pretty', options: { colorize: true } }
        : undefined,
    },
  });

  // ─── Database ───────────────────────────────────────────────────────────────
  const db = openDatabase(env.DATABASE_PATH);
  runMigrations(db);
  seedDefaultAgents(db);
  app.decorate('db', db);

  // ─── Services ───────────────────────────────────────────────────────────────
  const nodeRegistry = new NodeRegistry();
  const wsBroker = new WsBroker();
  app.decorate('nodeRegistry', nodeRegistry);
  app.decorate('wsBroker', wsBroker);

  // ─── Plugins ────────────────────────────────────────────────────────────────
  // In production only the origins listed in CORS_ORIGIN (comma-separated) may call the API.
  const corsOrigins = (process.env['CORS_ORIGIN'] ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  await app.register(fastifyCors, {
    origin: env.NODE_ENV === 'development' ? true : corsOrigins.length ? corsOrigins : false,
    credentials: true,
  });

  // Security headers on every API response.
  app.addHook('onSend', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    if (request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https') {
      reply.header('Strict-Transport-Security', 'max-age=31536000');
    }
    if (request.url.startsWith('/api/auth')) reply.header('Cache-Control', 'no-store');
  });

  await app.register(fastifyRateLimit, { max: 100, timeWindow: '1 minute' });
  await app.register(fastifyCookie);

  const privateKey = readFileSync(env.JWT_PRIVATE_KEY_PATH, 'utf-8');
  const publicKey = readFileSync(env.JWT_PUBLIC_KEY_PATH, 'utf-8');

  await app.register(fastifyJwt, {
    secret: { private: privateKey, public: publicKey },
    sign: { algorithm: 'RS256' },
  });

  await app.register(fastifyWebSocket);

  // ─── WebSocket handlers ──────────────────────────────────────────────────────
  registerNodeHandlers(wsBroker, nodeRegistry);
  registerAgentHandlers(wsBroker, nodeRegistry, db);
  registerClientHandlers(wsBroker, nodeRegistry);

  // ─── WebSocket endpoint ─────────────────────────────────────────────────────
  // Each socket may only send the message types meant for its side, and the
  // server (not the sender) decides which node or session a message comes from.
  const NODE_MESSAGES = new Set<WsMessageType>([
    'NODE_HEARTBEAT', 'NODE_DEREGISTER', 'TASK_UPDATE', 'TASK_COMPLETE', 'TASK_ERROR', 'TOOL_CONFIRM',
  ]);
  const CLIENT_MESSAGES = new Set<WsMessageType>(['CLIENT_TASK_SUB', 'CLUSTER_STATE', 'TOOL_CONFIRM_RESPONSE']);
  // sessionId → user id, so one user can't attach to another user's session.
  const sessionOwners = new Map<string, string>();
  const taskOwner = db.prepare('SELECT user_id, worker_id FROM tasks WHERE id = ?');
  const ownTask = (taskId: unknown, userId: string): { worker_id: string | null } | null => {
    if (typeof taskId !== 'string') return null;
    const row = taskOwner.get(taskId) as { user_id: string; worker_id: string | null } | undefined;
    return row && row.user_id === userId ? row : null;
  };

  app.get('/ws/node', { websocket: true }, (socket: WebSocket) => {
    let nodeId: string | null = null;
    // A worker must present the join token within 10 seconds.
    const joinTimeout = setTimeout(() => { if (!nodeId) socket.close(4001, 'Join timeout'); }, 10_000);
    socket.on('close', () => clearTimeout(joinTimeout));

    socket.on('message', async (raw) => {
      const envelope = parseEnvelope(raw.toString());
      if (!envelope) return;
      if (!nodeId) {
        // Drop anything else until the worker has registered (the join timeout closes idle sockets).
        if (envelope.type !== 'NODE_REGISTER') return;
        await wsBroker.dispatch(raw.toString(), socket);
        nodeId = wsBroker.getNodeIdForSocket(socket);
        if (nodeId) clearTimeout(joinTimeout);
        return;
      }
      if (!NODE_MESSAGES.has(envelope.type)) return;
      envelope.nodeId = nodeId;
      await wsBroker.dispatch(serializeEnvelope(envelope), socket);
    });
  });

  app.get('/ws/client', { websocket: true }, async (socket: WebSocket, request) => {
    // Clients authenticate with JWT in first message
    const authTimeout = setTimeout(() => socket.close(4001, 'Auth timeout'), 10_000);

    socket.once('message', async (raw) => {
      clearTimeout(authTimeout);
      try {
        const msg = JSON.parse(raw.toString()) as { type: string; token: string; sessionId?: string };
        if (msg.type !== 'AUTH') { socket.close(4001, 'Expected AUTH message'); return; }

        const payload = app.jwt.verify(msg.token) as { sub: string };
        const sessionId = typeof msg.sessionId === 'string' && msg.sessionId.length <= 100 ? msg.sessionId : payload.sub;
        const owner = sessionOwners.get(sessionId);
        if (owner && owner !== payload.sub) { socket.close(4003, 'Session belongs to another user'); return; }
        sessionOwners.set(sessionId, payload.sub);
        wsBroker.registerClient(sessionId, socket);
        socket.send(JSON.stringify({ type: 'AUTH_OK', payload: { sessionId } }));

        socket.on('message', async (data) => {
          const envelope = parseEnvelope(data.toString());
          if (!envelope || !CLIENT_MESSAGES.has(envelope.type)) return;
          envelope.sessionId = sessionId;
          // Task streams and tool approvals only for the caller's own tasks.
          if (envelope.type !== 'CLUSTER_STATE') {
            const body = (envelope.payload ?? {}) as { taskId?: unknown; workerNodeId?: unknown };
            const task = ownTask(body.taskId, payload.sub);
            if (!task) return;
            // A tool approval goes to the worker running that task, not one the client names.
            if (envelope.type === 'TOOL_CONFIRM_RESPONSE') {
              if (!task.worker_id) return;
              envelope.payload = { ...body, workerNodeId: task.worker_id };
            }
          }
          await wsBroker.dispatch(serializeEnvelope(envelope), socket);
        });
      } catch {
        socket.close(4001, 'Invalid auth token');
      }
    });
  });

  // ─── REST routes ─────────────────────────────────────────────────────────────
  await app.register(authRoutes, { prefix: '/api/auth' });
  await app.register(agentRoutes, { prefix: '/api/agents' });
  await app.register(taskRoutes, { prefix: '/api/tasks' });
  await app.register(nodeRoutes, { prefix: '/api/nodes' });
  await app.register(memoryRoutes, { prefix: '/api/memory' });
  await app.register(modelRoutes, { prefix: '/api/models' });
  await app.register(pluginRoutes, { prefix: '/api/plugins' });

  app.get('/health', async () => ({ status: 'ok', timestamp: Date.now() }));

  // ─── Graceful shutdown ───────────────────────────────────────────────────────
  const shutdown = async () => {
    await app.close();
    await closeQueue();
    nodeRegistry.destroy();
    db.close();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  return app;
}
