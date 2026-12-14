import {
  PROTOCOL_VERSION,
  decodeServerMessage,
  encode,
  type ClientMessage,
  type PlayerInfo,
  type ServerMessage,
} from '@empire/shared';

export type NetStatus = 'disconnected' | 'connecting' | 'connected';

const PING_INTERVAL_MS = 2000;
const MIN_RECONNECT_MS = 1000;
const MAX_RECONNECT_MS = 15_000;

/**
 * WebSocket connection to the game server.
 *
 * Reconnects automatically with backoff, measures latency, and keeps the
 * player list in sync. The game keeps running offline if no server is up.
 */
export class NetClient {
  status: NetStatus = 'disconnected';
  playerId: string | null = null;
  readonly players = new Map<string, PlayerInfo>();
  /** Round-trip time to the server in ms, or null before the first pong. */
  latencyMs: number | null = null;
  lastError: string | null = null;

  private ws: WebSocket | null = null;
  private pingTimer = 0;
  private reconnectTimer = 0;
  private reconnectDelay = MIN_RECONNECT_MS;
  private closedByUser = false;
  private readonly listeners = new Set<(message: ServerMessage) => void>();

  constructor(
    readonly url: string,
    private readonly playerName: string,
  ) {}

  connect(): void {
    this.closedByUser = false;
    window.clearTimeout(this.reconnectTimer);
    this.setStatus('connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: this.playerName });
      this.sendPing();
      this.pingTimer = window.setInterval(() => this.sendPing(), PING_INTERVAL_MS);
    });

    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      const message = decodeServerMessage(event.data);
      if (message) this.handle(message);
    });

    ws.addEventListener('close', () => {
      window.clearInterval(this.pingTimer);
      this.ws = null;
      this.playerId = null;
      this.players.clear();
      this.latencyMs = null;
      this.setStatus('disconnected');
      if (!this.closedByUser) this.scheduleReconnect();
    });
  }

  disconnect(): void {
    this.closedByUser = true;
    window.clearTimeout(this.reconnectTimer);
    this.ws?.close(1000, 'Client disconnect');
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encode(message));
  }

  /** Listen to every message from the server. Returns an unsubscribe function. */
  onMessage(listener: (message: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.playerId = message.playerId;
        this.players.clear();
        for (const p of message.players) this.players.set(p.id, p);
        this.reconnectDelay = MIN_RECONNECT_MS;
        this.lastError = null;
        this.setStatus('connected');
        break;
      case 'playerJoined':
        this.players.set(message.player.id, message.player);
        break;
      case 'playerLeft':
        this.players.delete(message.playerId);
        break;
      case 'pong':
        this.latencyMs = Math.round(performance.now() - message.clientTime);
        break;
      case 'error':
        this.lastError = message.message;
        console.warn(`[net] server error ${message.code}: ${message.message}`);
        break;
      default:
        break;
    }
    for (const listener of this.listeners) listener(message);
  }

  private sendPing(): void {
    this.send({ type: 'ping', clientTime: performance.now() });
  }

  private scheduleReconnect(): void {
    this.reconnectTimer = window.setTimeout(() => this.connect(), this.reconnectDelay);
    this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_MS);
  }

  private setStatus(status: NetStatus): void {
    this.status = status;
  }
}
