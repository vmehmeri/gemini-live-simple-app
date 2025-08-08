import { useState, useEffect, useRef, useCallback } from 'react';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

export interface WebSocketMessage {
  mime_type: string;
  data: string | any;
  turn_complete?: boolean;
  interrupted?: boolean;
}

export interface UseWebSocketOptions {
  userId: string;
  isAudio: boolean;
  onMessage?: (message: WebSocketMessage) => void;
  onStatusChange?: (status: ConnectionStatus) => void;
}

export function useWebSocket({
  userId,
  isAudio,
  onMessage,
  onStatusChange,
}: UseWebSocketOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isConnectingRef = useRef<boolean>(false);
  const manualDisconnectRef = useRef<boolean>(false);

  const updateStatus = useCallback((newStatus: ConnectionStatus) => {
    setStatus(newStatus);
    onStatusChange?.(newStatus);
  }, [onStatusChange]);

  const connect = useCallback(() => {
    // Prevent multiple simultaneous connections
    if (isConnectingRef.current) {
      console.log('Already connecting, skipping...');
      return;
    }

    // Close existing connection if any
    if (wsRef.current && wsRef.current.readyState !== WebSocket.CLOSED) {
      manualDisconnectRef.current = true;
      wsRef.current.close();
      wsRef.current = null;
    }

    isConnectingRef.current = true;
    manualDisconnectRef.current = false;
    updateStatus('connecting');
    
    // Connect directly to the Python server running on port 8000
    const ws = new WebSocket(`ws://localhost:8000/ws/${userId}?is_audio=${isAudio}`);
    
    ws.onopen = () => {
      isConnectingRef.current = false;
      console.log('WebSocket connected');
      updateStatus('connected');
    };

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as WebSocketMessage;
        onMessage?.(message);
      } catch (error) {
        console.error('Failed to parse WebSocket message:', error);
      }
    };

    ws.onerror = (error) => {
      isConnectingRef.current = false;
      console.error('WebSocket error:', error);
      updateStatus('error');
    };

    ws.onclose = () => {
      isConnectingRef.current = false;
      console.log('WebSocket disconnected');
      updateStatus('disconnected');
      
      // Only attempt to reconnect if it wasn't a manual disconnect
      if (!manualDisconnectRef.current) {
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current);
        }
        reconnectTimeoutRef.current = setTimeout(() => {
          connect();
        }, 3000);
      }
    };

    wsRef.current = ws;
  }, [userId, isAudio, updateStatus, onMessage]);

  const disconnect = useCallback(() => {
    manualDisconnectRef.current = true;
    
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    
    updateStatus('disconnected');
  }, [updateStatus]);

  const sendMessage = useCallback((message: WebSocketMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(message));
    } else {
      console.error('WebSocket is not connected');
    }
  }, []);

  useEffect(() => {
    // Don't auto-connect, let the user manually connect
    return () => {
      disconnect();
    };
  }, [disconnect]);

  return {
    status,
    sendMessage,
    connect,
    disconnect,
  };
}