import type { FastifyInstance } from 'fastify';
import { requireAuth } from '../middleware/auth.middleware.js';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

interface PluginManifest {
  name: string;
  version: string;
  description: string;
  requiredEnvVars: string[];
  capabilities: string[];
}

const PLUGIN_DIR = join(process.cwd(), '../../plugins');

function loadPlugins(): Array<{ name: string; enabled: boolean; configured: boolean; missingEnvVars: string[] }> {
  const pluginNames = ['github', 'obsidian', 'trading'];
  return pluginNames.map((name) => {
    const manifestPath = join(PLUGIN_DIR, name, 'manifest.json');
    if (!existsSync(manifestPath)) {
      return { name, enabled: false, configured: false, missingEnvVars: [] };
    }

    const manifest: PluginManifest = JSON.parse(readFileSync(manifestPath, 'utf-8'));
    const missingEnvVars = manifest.requiredEnvVars.filter((v) => !process.env[v]);
    const configured = missingEnvVars.length === 0;

    // Check if enabled in config (simplified: check env pattern)
    const enabled = configured && (
      (name === 'github' && !!process.env['GITHUB_TOKEN']) ||
      (name === 'obsidian' && !!process.env['OBSIDIAN_VAULT_PATH']) ||
      (name === 'trading' && (!!process.env['ALPHA_VANTAGE_KEY'] || !!process.env['POLYGON_API_KEY']))
    );

    return { name, enabled, configured, missingEnvVars, version: manifest.version };
  });
}

export async function pluginRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requireAuth);

  app.get('/', async (_request, reply) => {
    return reply.send({ success: true, data: loadPlugins() });
  });
}
