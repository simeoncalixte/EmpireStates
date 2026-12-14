import {
  PROTOCOL_VERSION,
  decodeServerMessage,
  encode,
  type ClientMessage,
  type LobbyPlayer,
  type LobbyState,
  type ServerMessage,
} from '@empire/shared';

export type NetStatus = 'disconnected' | 'connecting' | 'connected';

const PING_INTERVAL_MS = 2000;
const CONNECT_TIMEOUT_MS = 7000;

/**
 * WebSocket connection to the game server.
 *
 * `connect()` resolves once the server has welcomed us into the lobby, and
 * keeps the lobby state (players, empires, readiness, map settings) in sync.
 * Measures latency with regular pings.
 */
export class NetClient {
  status: NetStatus = 'disconnected';
  playerId: string | null = null;
  lobby: LobbyState | null = null;
  /** Round-trip time to the server in ms, or null before the first pong. */
  latencyMs: number | null = null;
  lastError: string | null = null;

  private ws: WebSocket | null = null;
  private pingTimer = 0;
  private readonly listeners = new Set<(message: ServerMessage) => void>();
  private readonly closeListeners = new Set<() => void>();

  get players(): LobbyPlayer[] {
    return this.lobby?.players ?? [];
  }

  get me(): LobbyPlayer | undefined {
    return this.players.find((p) => p.id === this.playerId);
  }

  get isHost(): boolean {
    return this.playerId !== null && this.lobby?.hostId === this.playerId;
  }

  /** Connect and join the lobby. Rejects with a readable message on failure. */
  connect(url: string, playerName: string): Promise<void> {
    this.disconnect();
    this.status = 'connecting';
    this.lastError = null;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (message: string) => {
        if (settled) return;
        settled = true;
        this.lastError = message;
        window.clearTimeout(timeout);
        this.disconnect();
        reject(new Error(message));
      };
      const timeout = window.setTimeout(() => fail('The server did not answer in time.'), CONNECT_TIMEOUT_MS);

      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        fail('That server address is not valid. It should look like ws://host:3001/ws');
        return;
      }
      this.ws = ws;

      ws.addEventListener('open', () => {
        this.send({ type: 'hello', protocol: PROTOCOL_VERSION, name: playerName });
        this.sendPing();
        this.pingTimer = window.setInterval(() => this.sendPing(), PING_INTERVAL_MS);
      });

      ws.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return;
        const message = decodeServerMessage(event.data);
        if (!message) return;
        if (!settled && message.type === 'error') {
          fail(message.message);
          return;
        }
        this.handle(message);
        if (!settled && message.type === 'welcome') {
          settled = true;
          window.clearTimeout(timeout);
          resolve();
        }
      });

      ws.addEventListener('close', () => {
        if (this.ws !== ws) return;
        window.clearInterval(this.pingTimer);
        this.ws = null;
        this.status = 'disconnected';
        if (!settled) fail('Could not connect to the server. Is it running?');
        else for (const listener of this.closeListeners) listener();
      });
    });
  }

  disconnect(): void {
    window.clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null;
    ws?.close(1000, 'Client disconnect');
    this.status = 'disconnected';
    this.playerId = null;
    this.lobby = null;
    this.latencyMs = null;
  }

  send(message: ClientMessage): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(encode(message));
  }

  /** Listen to every message from the server. Returns an unsubscribe function. */
  onMessage(listener: (message: ServerMessage) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Called when an established connection drops. Returns an unsubscribe function. */
  onClose(listener: () => void): () => void {
    this.closeListeners.add(listener);
    return () => this.closeListeners.delete(listener);
  }

  private handle(message: ServerMessage): void {
    switch (message.type) {
      case 'welcome':
        this.playerId = message.playerId;
        this.lobby = message.lobby;
        this.status = 'connected';
        break;
      case 'lobbyState':
      case 'matchStarted':
        this.lobby = message.lobby;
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
}
