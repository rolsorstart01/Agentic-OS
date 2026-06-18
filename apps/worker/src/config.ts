import { z } from 'zod';

const WorkerEnvSchema = z.object({
  ORCHESTRATOR_WS_URL: z.string().url(),
  WORKER_JOIN_TOKEN: z.string().min(16),
  OLLAMA_BASE_URL: z.string().url().default('http://localhost:11434'),
  OLLAMA_DEFAULT_MODEL: z.string().default('llama3.1:8b'),
  OPENROUTER_API_KEY: z.string().optional(),
  OPENROUTER_DEFAULT_MODEL: z.string().default('anthropic/claude-sonnet-4-6'),
  AGENT_ENGINE_URL: z.string().url().default('http://localhost:8001'),
  AGENT_ENGINE_SECRET: z.string().min(16),
  MAX_CONCURRENT_TASKS: z.coerce.number().default(2),
  PUPPETEER_TIMEOUT: z.coerce.number().default(45000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

function loadEnv() {
  const result = WorkerEnvSchema.safeParse(process.env);
  if (!result.success) {
    console.error('❌ Worker env validation failed:');
    console.error(result.error.flatten().fieldErrors);
    process.exit(1);
  }
  return result.data;
}

export const config = loadEnv();
