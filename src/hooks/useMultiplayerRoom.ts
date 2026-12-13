import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClientMessage,
  RoomPublicState,
  RoomSettings,
  ServerMessage,
} from '../../shared/types';
import { getOrCreateSessionPlayerId, saveNickname } from '../lib/storage';

export interface MultiplayerRoomClient {
  roomState: RoomPublicState | null;
  playerId: string;
  connected: boolean;
  error: string | null;
  feedback: { correct: boolean; locked: boolean; pointsEarned: number; message?: string } | null;
  clockOffsetMs: number;
  createRoom: (nickname: string) => Promise<void>;
  joinRoom: (code: string, nickname: string) => void;
  leaveRoom: () => void;
  setReady: (ready: boolean) => void;
  updateSettings: (patch: Partial<RoomSettings>) => void;
  startGame: () => void;
  submitAnswer: (value: string) => void;
  nextRound: () => void;
  returnToLobby: () => void;
}

export function useMultiplayerRoom(): MultiplayerRoomClient {
  const [playerId] = useState(() => getOrCreateSessionPlayerId());
  const [roomState, setRoomState] = useState<RoomPublicState | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<MultiplayerRoomClient['feedback']>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);

  const send = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const leaveRoom = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    setConnected(false);
    setRoomState(null);
    setFeedback(null);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  }, []);

  const connectToRoom = useCallback(
    (code: string, nickname: string) => {
      const normalized = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{4}$/.test(normalized)) {
        setError('請輸入正確的 4 碼房號');
        return;
      }

      saveNickname(nickname);
      setError(null);
      setFeedback(null);

      if (wsRef.current) {
        wsRef.current.close();
      }

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${proto}//${window.location.host}/api/rooms/${normalized}/ws`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const url = new URL(window.location.href);
      url.searchParams.set('room', normalized);
      window.history.replaceState({}, '', url.toString());

      ws.addEventListener('open', () => {
        setConnected(true);
        ws.send(JSON.stringify({ type: 'join', playerId, nickname } satisfies ClientMessage));
        ws.send(JSON.stringify({ type: 'ping', clientTime: Date.now() } satisfies ClientMessage));
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as ServerMessage;
          if (msg.type === 'state') {
            setRoomState((prev) => {
              if (
                prev?.currentRound?.roundIndex !== msg.state.currentRound?.roundIndex ||
                prev?.phase !== msg.state.phase
              ) {
                setFeedback(null);
              }
              return msg.state;
            });
          } else if (msg.type === 'answer_feedback') {
            setFeedback({
              correct: msg.correct,
              locked: msg.locked,
              pointsEarned: msg.pointsEarned,
              message: msg.message,
            });
          } else if (msg.type === 'error') {
            setError(msg.message);
          } else if (msg.type === 'pong') {
            const rtt = Date.now() - msg.clientTime;
            setClockOffsetMs(msg.serverTime + rtt / 2 - Date.now());
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.addEventListener('close', () => {
        setConnected(false);
      });

      ws.addEventListener('error', () => {
        setError('房間連線中斷，請重新加入');
      });
    },
    [playerId]
  );

  const createRoom = useCallback(
    async (nickname: string) => {
      setError(null);
      try {
        const res = await fetch('/api/rooms', { method: 'POST' });
        if (!res.ok) throw new Error('建立房間失敗');
        const data = (await res.json()) as { code: string };
        connectToRoom(data.code, nickname);
      } catch (err) {
        setError(err instanceof Error ? err.message : '建立房間失敗');
      }
    },
    [connectToRoom]
  );

  useEffect(() => {
    return () => {
      wsRef.current?.close();
    };
  }, []);

  return {
    roomState,
    playerId,
    connected,
    error,
    feedback,
    clockOffsetMs,
    createRoom,
    joinRoom: connectToRoom,
    leaveRoom,
    setReady: (ready) => send({ type: 'set_ready', ready }),
    updateSettings: (settings) => send({ type: 'update_settings', settings }),
    startGame: () => send({ type: 'start_game' }),
    submitAnswer: (value) => send({ type: 'submit_answer', value }),
    nextRound: () => send({ type: 'next_round' }),
    returnToLobby: () => send({ type: 'return_to_lobby' }),
  };
}
