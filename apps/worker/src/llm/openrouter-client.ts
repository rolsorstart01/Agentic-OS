import OpenAI from 'openai';
import { config } from '../config.js';

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (!client) {
    if (!config.OPENROUTER_API_KEY) {
      throw new Error('OPENROUTER_API_KEY not set — cannot use cloud fallback');
    }
    client = new OpenAI({
      baseURL: 'https://openrouter.ai/api/v1',
      apiKey: config.OPENROUTER_API_KEY,
      defaultHeaders: {
        'HTTP-Referer': 'https://flowtide.os',
        'X-Title': 'Flowtide OS',
      },
    });
  }
  return client;
}

export async function openRouterStreamChat(
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  onChunk: (chunk: { content: string; done: boolean }) => void,
): Promise<string> {
  const stream = await getClient().chat.completions.create({
    model,
    messages,
    stream: true,
  });

  let full = '';
  for await (const chunk of stream) {
    const content = chunk.choices[0]?.delta?.content ?? '';
    full += content;
    const done = chunk.choices[0]?.finish_reason !== null;
    if (content) onChunk({ content, done });
  }

  return full;
}
