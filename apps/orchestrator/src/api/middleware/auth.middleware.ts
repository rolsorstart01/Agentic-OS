import type { FastifyRequest, FastifyReply } from 'fastify';
import type { JwtPayload } from '@flowtide/shared-types';

declare module 'fastify' {
  interface FastifyRequest {
    user: JwtPayload;
  }
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  try {
    await request.jwtVerify();
  } catch {
    await reply.status(401).send({ success: false, error: 'Unauthorized', code: 'AUTH_REQUIRED' });
  }
}

export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  await requireAuth(request, reply);
  if (reply.sent) return;
  if (request.user?.role !== 'admin') {
    await reply.status(403).send({ success: false, error: 'Forbidden', code: 'ADMIN_REQUIRED' });
  }
}
