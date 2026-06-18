import { z } from 'zod';
import yaml from 'js-yaml';
import { readFileSync } from 'fs';

export const FlowtideConfigSchema = z.object({
  flowtide: z.object({
    version: z.string(),
    name: z.string(),
  }),

  orchestrator: z.object({
    port: z.number().default(3001),
    host: z.string().default('0.0.0.0'),
    database: z.object({
      path: z.string().default('./data/flowtide.db'),
    }),
    redis: z
      .object({
        url: z.string(),
      })
      .optional(),
  }),

  worker: z.object({
    orchestratorUrl: z.string(),
    joinToken: z.string(),
    ollama: z.object({
      baseUrl: z.string().default('http://localhost:11434'),
      defaultModel: z.string().default('llama3.1:8b'),
    }),
    maxConcurrentTasks: z.number().default(2),
    puppeteer: z.object({
      timeout: z.number().default(45000),
      headless: z.boolean().default(true),
    }),
  }),

  agents: z.object({
    manager: z.object({
      model: z.string(),
      fallbackModel: z.string(),
      maxContextTokens: z.number().default(8192),
      memoryTopK: z.number().default(10),
    }),
    developer: z.object({
      model: z.string(),
      fallbackModel: z.string(),
      allowedPaths: z.array(z.string()),
      requireConfirmationForWrite: z.boolean().default(true),
      requireConfirmationForTerminal: z.boolean().default(true),
    }),
  }),

  memory: z.object({
    graphPath: z.string().default('./data/memory.db'),
    vectorPath: z.string().default('./data/chroma'),
    embeddingModel: z.string().default('nomic-embed-text'),
    idleFlushMinutes: z.number().default(5),
    vectorTtlDays: z.number().default(90),
  }),

  plugins: z.object({
    github: z.object({
      enabled: z.boolean().default(false),
      token: z.string().optional(),
    }),
    obsidian: z.object({
      enabled: z.boolean().default(false),
      vaultPath: z.string().optional(),
    }),
    trading: z.object({
      enabled: z.boolean().default(false),
      provider: z.enum(['alphaVantage', 'polygon']).default('alphaVantage'),
      apiKey: z.string().optional(),
      cronSchedule: z.string().default('0 2 * * *'),
    }),
  }),

  cloud: z.object({
    openrouter: z.object({
      apiKey: z.string().optional(),
      defaultModel: z.string().default('anthropic/claude-sonnet-4-6'),
      budgetLimitUsdPerDay: z.number().default(5.0),
    }),
  }),
});

export type FlowtideConfig = z.infer<typeof FlowtideConfigSchema>;

export function loadConfig(configPath: string): FlowtideConfig {
  const raw = readFileSync(configPath, 'utf-8');
  const parsed = yaml.load(raw);
  return FlowtideConfigSchema.parse(parsed);
}
