import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(3001),
  HOST: z.string().default('0.0.0.0'),

  JWT_PRIVATE_KEY_PATH: z.string(),
  JWT_PUBLIC_KEY_PATH: z.string(),

  WORKER_JOIN_TOKEN: z.string().min(16, 'WORKER_JOIN_TOKEN must be at least 16 characters'),

  REDIS_URL: z.string().optional(),

  DATABASE_PATH: z.string().default('./data/flowtide.db'),

  AGENT_ENGINE_URL: z.string().default('http://localhost:8001'),
  AGENT_ENGINE_SECRET: z.string().min(16),

  FLOWTIDE_CONFIG_PATH: z.string().default('./flowtide.config.yml'),
});

function loadEnv() {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Invalid environment variables:');
    console.error(result.error.flatten().fieldErrors);
    process.exit(1);
  }
  return result.data;
}

export const env = loadEnv();
export type Env = typeof env;
