import type { ClientMessage, ServerMessage, Song, SongLanguage } from '../shared/types';
import type { CooldownState } from '../shared/cooldown';
import { RoomEngine } from './roomLogic';
import type { Env } from './index';

const COOLDOWN_STORAGE_KEY = 'cooldownState';

export class RoomDO {
  private engine: RoomEngine | null = null;
  private cooldownLoadPromise: Promise<void> | null = null;
  private sockets = new Map<WebSocket, string>();
  private shardCache = new Map<SongLanguage, Song[]>();

  constructor(private ctx: DurableObjectState, private env: Env) {}

  private ensureEngine(code: string): RoomEngine {
    if (!this.engine) {
      this.engine = new RoomEngine(code);
    }
    return this.engine;
  }

  private ensureCooldownLoaded(engine: RoomEngine): Promise<void> {
    if (!this.cooldownLoadPromise) {
      this.cooldownLoadPromise = (async () => {
        try {
          const saved = await this.ctx.storage.get<CooldownState>(COOLDOWN_STORAGE_KEY);
          if (saved) {
            engine.loadCooldownState(saved);
          }
        } catch {
          // Non-fatal: continue with fresh in-memory cooldown state
        }
      })();
    }
    return this.cooldownLoadPromise;
  }

  private async persistCooldown(): Promise<void> {
    if (!this.engine) return;
    try {
      await this.ctx.storage.put(COOLDOWN_STORAGE_KEY, this.engine.exportCooldownState());
    } catch {
      // Non-fatal storage write error
    }
  }

  private send(ws: WebSocket, msg: ServerMessage) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      // Socket already closed
    }
  }

  private broadcastState() {
    if (!this.engine) return;
    const state = this.engine.getPublicSnapshot(Date.now());
    const payload = JSON.stringify({ type: 'state', state } satisfies ServerMessage);
    for (const ws of this.sockets.keys()) {
      try {
        ws.send(payload);
      } catch {
        // Ignore dead socket
      }
    }
  }

  private async syncAlarm() {
    const alarmAt = this.engine?.getNextAlarmAt();
    if (alarmAt) {
      await this.ctx.storage.setAlarm(alarmAt);
    } else {
      await this.ctx.storage.deleteAlarm();
    }
  }

  private async loadCatalog(origin: string, languages: SongLanguage[]): Promise<Song[]> {
    const langs: SongLanguage[] = languages.length ? languages : ['ja'];
    const combined: Song[] = [];
    for (const lang of langs) {
      let shard = this.shardCache.get(lang);
      if (!shard) {
        let res = await this.env.ASSETS.fetch(new Request(`${origin}/data/songs-${lang}.json`));
        if (!res.ok && lang === 'ja') {
          res = await this.env.ASSETS.fetch(new Request(`${origin}/data/songs.json`));
        }
        if (res.ok) {
          shard = ((await res.json()) as Song[]).map((s) => ({ ...s, language: s.language ?? lang }));
          this.shardCache.set(lang, shard);
        } else {
          shard = [];
        }
      }
      combined.push(...shard);
    }
    return combined;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const code = (url.searchParams.get('code') ?? 'ROOM').toUpperCase();
    const engine = this.ensureEngine(code);
    await this.ensureCooldownLoaded(engine);

    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return Response.json(engine.getPublicSnapshot(Date.now()));
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();

    const origin = url.origin;

    server.addEventListener('message', (event) => {
      void this.handleMessage(server, String(event.data), origin);
    });

    const handleClose = () => {
      const playerId = this.sockets.get(server);
      this.sockets.delete(server);
      if (playerId) {
        const stillConnectedOnNewSocket = Array.from(this.sockets.values()).includes(playerId);
        if (!stillConnectedOnNewSocket) {
          engine.disconnectPlayer(playerId, Date.now());
          void this.syncAlarm();
          this.broadcastState();
        }
      }
    };

    server.addEventListener('close', handleClose);
    server.addEventListener('error', handleClose);

    return new Response(null, { status: 101, webSocket: client });
  }

  private async handleMessage(ws: WebSocket, raw: string, origin: string) {
    if (!this.engine) return;
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      this.send(ws, { type: 'error', message: '無效的訊息格式' });
      return;
    }

    const now = Date.now();

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', clientTime: msg.clientTime, serverTime: now });
      return;
    }

    if (msg.type === 'join') {
      const result = this.engine.joinPlayer(msg.playerId, msg.nickname, now);
      if (!result.ok) {
        this.send(ws, { type: 'error', message: result.error });
        ws.close(1008, result.error);
        return;
      }
      for (const [oldWs, existingPlayerId] of this.sockets.entries()) {
        if (existingPlayerId === msg.playerId && oldWs !== ws) {
          this.sockets.delete(oldWs);
          try {
            oldWs.close(1000, 'Reconnected in another tab');
          } catch {
            // ignore close error
          }
        }
      }
      this.sockets.set(ws, msg.playerId);
      this.broadcastState();
      return;
    }

    const playerId = this.sockets.get(ws);
    if (!playerId) {
      this.send(ws, { type: 'error', message: '請先加入房間' });
      return;
    }

    if (msg.type === 'set_ready') {
      this.engine.setReady(playerId, msg.ready);
      this.broadcastState();
      return;
    }

    if (msg.type === 'update_settings') {
      this.engine.updateSettings(playerId, msg.settings);
      this.broadcastState();
      return;
    }

    if (msg.type === 'start_game') {
      try {
        const snapshot = this.engine.getPublicSnapshot(now);
        const catalog = await this.loadCatalog(origin, snapshot.settings.languages);
        const res = this.engine.startGame(playerId, catalog, Date.now());
        if (!res.ok) {
          this.send(ws, { type: 'error', message: res.error });
          return;
        }
        await this.persistCooldown();
        await this.syncAlarm();
        this.broadcastState();
      } catch {
        this.send(ws, { type: 'error', message: '曲庫載入失敗，請稍後重試' });
      }
      return;
    }

    if (msg.type === 'submit_answer') {
      const fb = this.engine.submitAnswer(playerId, msg.value, now);
      // Do not spoil correctness or points until REVEAL phase!
      this.send(ws, {
        type: 'answer_feedback',
        correct: false,
        locked: fb.locked,
        pointsEarned: 0,
        message: fb.locked ? '已鎖定作答，等待揭曉結果…' : fb.message,
      });
      await this.syncAlarm();
      this.broadcastState();
      return;
    }

    if (msg.type === 'next_round') {
      this.engine.hostNextRound(playerId, now);
      if (this.engine.getPhase() === 'LOADING') {
        await this.persistCooldown();
      }
      await this.syncAlarm();
      this.broadcastState();
      return;
    }

    if (msg.type === 'return_to_lobby') {
      this.engine.returnToLobby(playerId);
      await this.syncAlarm();
      this.broadcastState();
    }
  }

  async alarm() {
    if (!this.engine) return;
    this.engine.onAlarm(Date.now());
    if (this.engine.getPhase() === 'LOADING') {
      await this.persistCooldown();
    }
    await this.syncAlarm();
    this.broadcastState();
  }
}
