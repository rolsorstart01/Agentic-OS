'use client';
import { useEffect, useRef } from 'react';
import { wsClient } from '@/lib/ws-client';
import type { WsEnvelope, WsMessageType } from '@flowtide/shared-types';

let initialized = false;

export function useOrchestrator(accessToken: string | null, sessionId: string | null) {
  useEffect(() => {
    if (!accessToken || !sessionId || initialized) return;
    initialized = true;

    const wsUrl = process.env['NEXT_PUBLIC_WS_URL'] ?? 'ws://localhost:3001/ws/client';
    wsClient.connect(wsUrl, accessToken, sessionId);

    return () => {
      initialized = false;
      wsClient.disconnect();
    };
  }, [accessToken, sessionId]);

  return wsClient;
}

export function useWsEvent(
  type: WsMessageType,
  handler: (envelope: WsEnvelope) => void,
  deps: unknown[] = [],
) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const unsub = wsClient.on(type, (envelope) => handlerRef.current(envelope));
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, ...deps]);
}
