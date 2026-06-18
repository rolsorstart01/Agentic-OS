import WebSocket from 'ws';
import os from 'os';
import { execSync } from 'child_process';
import { config } from './config.js';
import { createEnvelope, parseEnvelope } from '@flowtide/ws-protocol';
import type {
  WsEnvelope,
  TaskDispatchPayload,
  NodeHeartbeatPayload,
} from '@flowtide/shared-types';
import { listOllamaModels } from './llm/ollama-client.js';
import { executeTask } from './task-executor.js';

let nodeId = 'unknown';
let activeTasks = 0;
let ws: WebSocket | null = null;

function probeHardware() {
  let gpuModel = 'Unknown';
  let vramTotal = 0;
  let vramFree = 0;

  try {
    const raw = execSync('nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader,nounits', {
      timeout: 3000,
    }).toString().trim();
    const [name, total, free] = raw.split(', ');
    gpuModel = name ?? 'Unknown';
    vramTotal = parseInt(total ?? '0', 10);
    vramFree = parseInt(free ?? '0', 10);
  } catch {
    // No nvidia-smi or no GPU
  }

  const totalMem = Math.round(os.totalmem() / 1024 / 1024);
  const freeMem = Math.round(os.freemem() / 1024 / 1024);

  return { gpuModel, vramTotal, vramFree, ramTotal: totalMem, ramFree: freeMem };
}

function send(type: Parameters<typeof createEnvelope>[0], payload: unknown) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(createEnvelope(type, nodeId, payload)));
  }
}

async function startHeartbeat() {
  setInterval(async () => {
    const hardware = probeHardware();
    const models = await listOllamaModels();
    const heartbeat: NodeHeartbeatPayload = {
      hardware,
      activeTaskCount: activeTasks,
      models,
      status: activeTasks >= config.MAX_CONCURRENT_TASKS ? 'busy' : 'idle',
    };
    send('NODE_HEARTBEAT', heartbeat);
  }, 10_000);
}

async function handleMessage(envelope: WsEnvelope) {
  if (envelope.type === 'AUTH_OK') {
    const payload = envelope.payload as { nodeId: string };
    nodeId = payload.nodeId;
    console.log(`✅ Registered with orchestrator as node ${nodeId}`);
    await startHeartbeat();
    return;
  }

  if (envelope.type === 'AUTH_FAIL') {
    console.error('❌ Auth failed — check WORKER_JOIN_TOKEN');
    process.exit(1);
  }

  if (envelope.type === 'TASK_DISPATCH') {
    const payload = envelope.payload as TaskDispatchPayload & { type?: string; model?: string };

    // MODEL_PULL — pull a model from Ollama registry
    if (payload.type === 'MODEL_PULL' && payload.model) {
      console.log(`[worker] Pulling model ${payload.model}...`);
      try {
        const { execFile } = await import('child_process');
        execFile('ollama', ['pull', payload.model], (err, stdout, stderr) => {
          if (err) {
            console.error(`[worker] Model pull failed: ${stderr}`);
          } else {
            console.log(`[worker] Model ${payload.model} pulled successfully`);
          }
        });
      } catch (err) {
        console.error('[worker] Failed to invoke ollama pull:', err);
      }
      return;
    }

    // Standard task dispatch
    const task = payload as TaskDispatchPayload;
    activeTasks++;

    await executeTask(
      task,
      (chunk, tokenCount) => send('TASK_UPDATE', { taskId: task.taskId, chunk, tokenCount }),
      (result, totalTokens, model, durationMs) => {
        activeTasks = Math.max(0, activeTasks - 1);
        send('TASK_COMPLETE', { taskId: task.taskId, result, totalTokens, model, durationMs });
      },
      (error, code) => {
        activeTasks = Math.max(0, activeTasks - 1);
        send('TASK_ERROR', { taskId: task.taskId, error, code });
      },
    );
  }
}

export function connectToOrchestrator(retryCount = 0): void {
  const maxRetry = 50;
  const delay = Math.min(1000 * 2 ** retryCount, 30_000);

  ws = new WebSocket(config.ORCHESTRATOR_WS_URL);

  ws.on('open', async () => {
    console.log(`🔌 Connected to orchestrator at ${config.ORCHESTRATOR_WS_URL}`);
    const hardware = probeHardware();
    const models = await listOllamaModels();

    send('NODE_REGISTER', {
      hostname: os.hostname(),
      joinToken: config.WORKER_JOIN_TOKEN,
      hardware,
      capabilities: ['ollama', 'puppeteer', 'code-exec'],
      models,
      maxConcurrentTasks: config.MAX_CONCURRENT_TASKS,
    });
  });

  ws.on('message', async (raw) => {
    const envelope = parseEnvelope(raw.toString());
    if (envelope) await handleMessage(envelope);
  });

  ws.on('close', (code, reason) => {
    console.warn(`⚠️  Disconnected (${code}: ${reason}). Retrying in ${delay}ms...`);
    if (retryCount < maxRetry) {
      setTimeout(() => connectToOrchestrator(retryCount + 1), delay);
    } else {
      console.error('❌ Max reconnection attempts reached. Exiting.');
      process.exit(1);
    }
  });

  ws.on('error', (err) => {
    console.error('WS error:', err.message);
  });
}
