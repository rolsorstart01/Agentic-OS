import { config } from './config.js';
import type { TaskDispatchPayload } from '@flowtide/shared-types';
import { isModelAvailable, ollamaStreamChat } from './llm/ollama-client.js';
import { openRouterStreamChat } from './llm/openrouter-client.js';

export type ChunkCallback = (chunk: string, tokenCount: number) => void;
export type CompleteCallback = (result: string, totalTokens: number, model: string, durationMs: number) => void;
export type ErrorCallback = (error: string, code: string) => void;

export async function executeTask(
  task: TaskDispatchPayload,
  onChunk: ChunkCallback,
  onComplete: CompleteCallback,
  onError: ErrorCallback,
): Promise<void> {
  const start = Date.now();
  const model = task.model ?? config.OLLAMA_DEFAULT_MODEL;
  let tokenCount = 0;
  let full = '';

  const messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: task.agentDefinition.systemPrompt },
    { role: 'user', content: task.prompt },
  ];

  const handleChunk = (chunk: { content: string; done: boolean }) => {
    tokenCount++;
    full += chunk.content;
    onChunk(chunk.content, tokenCount);
  };

  try {
    // Route: local Ollama first, OpenRouter fallback
    const localAvailable = await isModelAvailable(model);

    if (localAvailable) {
      await ollamaStreamChat(model, messages, handleChunk);
    } else if (task.fallbackToCloud && config.OPENROUTER_API_KEY) {
      const cloudModel = task.agentDefinition.fallbackModel ?? config.OPENROUTER_DEFAULT_MODEL;
      await openRouterStreamChat(cloudModel, messages, handleChunk);
    } else {
      onError(
        `Model "${model}" not available locally and cloud fallback is disabled`,
        'MODEL_NOT_AVAILABLE',
      );
      return;
    }

    onComplete(full, tokenCount, model, Date.now() - start);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    onError(message, 'EXECUTION_ERROR');
  }
}
