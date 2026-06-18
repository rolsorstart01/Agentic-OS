import type { FastifyInstance } from 'fastify';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';

const SetupSchema = z.object({
  username: z.string().min(2).max(64),
  password: z.string().min(8),
});

const LoginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // GET /api/auth/setup-status — check whether any users exist
  app.get('/setup-status', async (_request, reply) => {
    const existing = app.db.prepare('SELECT id FROM users LIMIT 1').get();
    return reply.send({ success: true, data: { needsSetup: !existing } });
  });

  // POST /api/auth/setup — first-time admin creation (only if no users exist)
  app.post('/setup', async (request, reply) => {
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
  app.post('/login', async (request, reply) => {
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
  app.post('/refresh', async (request, reply) => {
    const refreshToken = request.cookies['refresh_token'];
    if (!refreshToken) {
      return reply.status(401).send({ success: false, error: 'No refresh token' });
    }

    const db = app.db;
    const tokens = db
      .prepare('SELECT * FROM refresh_tokens WHERE expires_at > ?')
      .all(Date.now()) as Array<{
      id: string;
      user_id: string;
      token_hash: string;
      expires_at: number;
    }>;

    let matchedToken: (typeof tokens)[0] | undefined;
    for (const t of tokens) {
      if (await bcrypt.compare(refreshToken, t.token_hash)) {
        matchedToken = t;
        break;
      }
    }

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

  // POST /api/auth/logout
  app.post('/logout', async (request, reply) => {
    reply.clearCookie('refresh_token', { path: '/api/auth' });
    return reply.send({ success: true });
  });
}
