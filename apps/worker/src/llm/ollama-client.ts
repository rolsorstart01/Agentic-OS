import { Ollama } from 'ollama';
import { config } from '../config.js';

const ollama = new Ollama({ host: config.OLLAMA_BASE_URL });

export interface StreamChunk {
  content: string;
  done: boolean;
}

export async function ollamaStreamChat(
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onChunk: (chunk: StreamChunk) => void,
): Promise<string> {
  const stream = await ollama.chat({ model, messages, stream: true });
  let full = '';

  for await (const part of stream) {
    const content = part.message.content;
    full += content;
    onChunk({ content, done: part.done });
  }

  return full;
}

export async function listOllamaModels(): Promise<string[]> {
  try {
    const { models } = await ollama.list();
    return models.map((m) => m.name);
  } catch {
    return [];
  }
}

export async function pullOllamaModel(model: string): Promise<void> {
  await ollama.pull({ model, stream: false });
}

export async function isModelAvailable(model: string): Promise<boolean> {
  const models = await listOllamaModels();
  return models.some((m) => m === model || m.startsWith(model));
}
