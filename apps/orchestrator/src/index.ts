import { buildServer } from './server.js';
import { env } from './config/env.js';

const app = await buildServer();

await app.listen({ port: env.PORT, host: env.HOST });
console.log(`🌊 Flowtide OS Orchestrator running on http://${env.HOST}:${env.PORT}`);
