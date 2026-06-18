import { Queue, Worker, type Job } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env.js';

export interface TaskJobData {
  taskId: string;
  agentId: string;
  sessionId: string;
  workerId: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  tools?: string[];
}

let connection: IORedis | null = null;
let taskQueue: Queue<TaskJobData> | null = null;

function getConnection(): IORedis {
  if (!connection) {
    connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return connection;
}

export function getTaskQueue(): Queue<TaskJobData> | null {
  if (!env.REDIS_URL) return null;
  if (!taskQueue) {
    taskQueue = new Queue<TaskJobData>('tasks', {
      connection: getConnection(),
      defaultJobOptions: {
        attempts: 2,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 100,
        removeOnFail: 50,
      },
    });
  }
  return taskQueue;
}

export function createTaskWorker(
  processor: (job: Job<TaskJobData>) => Promise<void>,
): Worker<TaskJobData> | null {
  if (!env.REDIS_URL) return null;

  const worker = new Worker<TaskJobData>('tasks', processor, {
    connection: getConnection(),
    concurrency: 5,
  });

  worker.on('failed', (job, err) => {
    console.error(`[queue] Task job ${job?.id} failed:`, err.message);
  });

  return worker;
}

export async function closeQueue(): Promise<void> {
  await taskQueue?.close();
  await connection?.quit();
}
