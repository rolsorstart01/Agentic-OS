import { v4 as uuidv4 } from 'uuid';
import type { WsEnvelope, WsMessageType } from '@flowtide/shared-types';

export function createEnvelope(
  type: WsMessageType,
  nodeId: string,
  payload: unknown,
  sessionId?: string,
): WsEnvelope {
  return {
    id: uuidv4(),
    type,
    nodeId,
    sessionId,
    payload,
    timestamp: Date.now(),
  };
}

export function parseEnvelope(raw: string): WsEnvelope | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('id' in parsed) ||
      !('type' in parsed) ||
      !('nodeId' in parsed) ||
      !('timestamp' in parsed) ||
      !('payload' in parsed)
    ) {
      return null;
    }
    return parsed as WsEnvelope;
  } catch {
    return null;
  }
}

export function serializeEnvelope(envelope: WsEnvelope): string {
  return JSON.stringify(envelope);
}

export type { WsEnvelope, WsMessageType };
