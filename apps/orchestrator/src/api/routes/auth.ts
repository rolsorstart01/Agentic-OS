import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.middleware.js';

const SetupSchema = z.object({
  username: z.string().min(2).max(64),
  password: z.string().min(8).max(200),
});

const LoginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(200),
});

const DeleteSchema = z.object({ password: z.string().min(1).max(200) });

// Tighter per-IP limits than the global 100/min on routes that check passwords.
const STRICT = { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } };
const REFRESH = { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } };

// Memory graph nodes are linked to users through the sessions of their tasks.
const USER_SESSIONS = 'SELECT session_id FROM tasks WHERE user_id = ?';

type RefreshRow = { id: string; user_id: string; token_hash: string; expires_at: number };

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/auth/setup-status — check whether any users exist
  app.get('/setup-status', async (_request, reply) => {
    const existing = app.db.prepare('SELECT id FROM users LIMIT 1').get();
    return reply.send({ success: true, data: { needsSetup: !existing } });
  });

  // POST /api/auth/setup — first-time admin creation (only if no users exist)
  app.post('/setup', STRICT, async (request, reply) => {
    const db = app.db;
    const existing = db.prepare('SELECT id FROM users LIMIT 1').get();
    if (existing) {
      return reply.status(409).send({ success: false, error: 'Setup already complete' });
    }

    const body = SetupSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ success: false, error: body.error.flatten() });
    }

    const passwordHash = await bcrypt.hash(body.data.password, 12);
    const id = uuidv4();
    const now = Date.now();

    db.prepare(
      'INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(id, body.data.username, passwordHash, 'admin', now);

    const accessToken = app.jwt.sign(
      { sub: id, username: body.data.username, role: 'admin' },
      { expiresIn: '15m' },
    );

    return reply.status(201).send({ success: true, data: { accessToken, expiresIn: 900 } });
  });

  // POST /api/auth/login
  app.post('/login', STRICT, async (request, reply) => {
    const body = LoginSchema.safeParse(request.body);
    if (!body.success) {
      return reply.status(400).send({ success: false, error: 'Invalid input' });
    }

    const db = app.db;
    const user = db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(body.data.username) as
      | { id: string; username: string; password_hash: string; role: string }
      | undefined;

    if (!user || !(await bcrypt.compare(body.data.password, user.password_hash))) {
      return reply.status(401).send({ success: false, error: 'Invalid credentials' });
    }

    const accessToken = app.jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      { expiresIn: '15m' },
    );

    const refreshToken = uuidv4();
    const refreshHash = await bcrypt.hash(refreshToken, 10);
    const refreshExpiry = Date.now() + 7 * 24 * 60 * 60 * 1000;

    db.prepare(
      'INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
    ).run(uuidv4(), user.id, refreshHash, refreshExpiry, Date.now());

    reply.setCookie('refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'strict',
      path: '/api/auth',
      maxAge: 7 * 24 * 60 * 60,
    });

    return reply.send({ success: true, data: { accessToken, expiresIn: 900 } });
  });

  // POST /api/auth/refresh
  app.post('/refresh', REFRESH, async (request, reply) => {
    const refreshToken = request.cookies['refresh_token'];
    if (!refreshToken) {
      return reply.status(401).send({ success: false, error: 'No refresh token' });
    }

    const db = app.db;
    const matchedToken = await findRefreshToken(refreshToken);

    if (!matchedToken) {
      return reply.status(401).send({ success: false, error: 'Invalid or expired refresh token' });
    }

    const user = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(matchedToken.user_id) as { id: string; username: string; role: string } | undefined;

    if (!user) {
      return reply.status(401).send({ success: false, error: 'User not found' });
    }

    const accessToken = app.jwt.sign(
      { sub: user.id, username: user.username, role: user.role },
      { expiresIn: '15m' },
    );

    return reply.send({ success: true, data: { accessToken, expiresIn: 900 } });
  });

  // POST /api/auth/logout — also revokes the refresh token on the server
  app.post('/logout', REFRESH, async (request, reply) => {
    const refreshToken = request.cookies['refresh_token'];
    if (refreshToken) {
      const t = await findRefreshToken(refreshToken);
      if (t) app.db.prepare('DELETE FROM refresh_tokens WHERE id = ?').run(t.id);
    }
    reply.clearCookie('refresh_token', { path: '/api/auth' });
    return reply.send({ success: true });
  });

  // GET /api/auth/me/export — everything stored about the signed-in user, as JSON
  app.get('/me/export', { preHandler: requireAuth }, async (request, reply) => {
    const userId = request.user.sub;
    const user = app.db
      .prepare('SELECT id, username, role, created_at FROM users WHERE id = ?')
      .get(userId);
    if (!user) return reply.status(404).send({ success: false, error: 'User not found' });
    const tasks = app.db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at').all(userId);
    const memory = app.db
      .prepare(`SELECT * FROM memory_nodes WHERE session_id IN (${USER_SESSIONS})`)
      .all(userId);
    const sessions = app.db
      .prepare('SELECT id, created_at, expires_at FROM refresh_tokens WHERE user_id = ?')
      .all(userId);
    reply.header('Cache-Control', 'no-store');
    reply.header('Content-Disposition', 'attachment; filename="flowtide-export.json"');
    return reply.send({ exportedAt: new Date().toISOString(), user, tasks, memory, sessions });
  });

  // POST /api/auth/me/delete — permanently deletes the signed-in user and their tasks.
  // Needs the password again so a stolen access token alone can't erase an account.
  app.post('/me/delete', { preHandler: requireAuth, ...STRICT }, async (request, reply) => {
    const body = DeleteSchema.safeParse(request.body);
    if (!body.success) return reply.status(400).send({ success: false, error: 'Password required' });

    const userId = request.user.sub;
    const user = app.db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(userId) as
      | { id: string; password_hash: string }
      | undefined;
    if (!user || !(await bcrypt.compare(body.data.password, user.password_hash))) {
      return reply.status(401).send({ success: false, error: 'Invalid credentials' });
    }

    app.db.transaction(() => {
      app.db.prepare('DELETE FROM refresh_tokens WHERE user_id = ?').run(userId);
      app.db.prepare(`DELETE FROM memory_nodes WHERE session_id IN (${USER_SESSIONS})`).run(userId);
      app.db.prepare('DELETE FROM tasks WHERE user_id = ?').run(userId);
      app.db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    })();

    reply.clearCookie('refresh_token', { path: '/api/auth' });
    return reply.send({ success: true });
  });

  async function findRefreshToken(token: string): Promise<RefreshRow | undefined> {
    const tokens = app.db
      .prepare('SELECT * FROM refresh_tokens WHERE expires_at > ?')
      .all(Date.now()) as RefreshRow[];
    for (const t of tokens) {
      if (await bcrypt.compare(token, t.token_hash)) return t;
    }
    return undefined;
  }
}
