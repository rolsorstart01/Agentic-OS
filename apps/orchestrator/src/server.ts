import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import fastifyCookie from '@fastify/cookie';
import fastifyCors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyWebSocket from '@fastify/websocket';
import { readFileSync } from 'fs';
import type { WebSocket } from 'ws';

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
  await app.register(fastifyCors, {
    origin: env.NODE_ENV === 'development' ? true : process.env['CORS_ORIGIN'] ?? false,
    credentials: true,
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
  app.get('/ws/node', { websocket: true }, (socket: WebSocket) => {
    socket.on('message', async (raw) => {
      await wsBroker.dispatch(raw.toString(), socket);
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
        const sessionId = msg.sessionId ?? payload.sub;
        wsBroker.registerClient(sessionId, socket);
        socket.send(JSON.stringify({ type: 'AUTH_OK', payload: { sessionId } }));

        socket.on('message', async (data) => {
          await wsBroker.dispatch(data.toString(), socket);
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
