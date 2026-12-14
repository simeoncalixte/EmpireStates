import { randomUUID } from 'node:crypto';
import type { WebSocket, WebSocketServer } from 'ws';
import {
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  SERVER_TICK_RATE,
  decodeClientMessage,
  encode,
  sanitizeChat,
  sanitizeName,
  type ClientMessage,
  type PlayerInfo,
  type PlayerSnapshot,
  type Pose,
  type ServerErrorCode,
  type ServerMessage,
} from '@empire/shared';
import { log } from './log.js';

const PLAYER_COLORS = ['#e4572e', '#29a3d6', '#f3c13a', '#76b041', '#a259d9', '#ff8fab', '#17bebb', '#f0f0f0'];
/** Close connections that haven't said hello within this time. */
const HELLO_TIMEOUT_MS = 5000;
/** How often to check that connections are still alive. */
const HEARTBEAT_MS = 10_000;
/** Largest message accepted from a client, in bytes. */
export const MAX_MESSAGE_BYTES = 16 * 1024;

interface Session {
  id: string;
  ws: WebSocket;
  info: PlayerInfo | null;
  pose: Pose | null;
  alive: boolean;
  helloTimer: NodeJS.Timeout | null;
}

/**
 * The multiplayer server: tracks connected players, relays chat and avatar poses,
 * and runs a fixed tick that broadcasts snapshots.
 *
 * This is a scaffold. As gameplay arrives, the server becomes authoritative:
 * it runs the shared simulation each tick and clients send commands
 * ("place hut here", "send villagers there") instead of results.
 */
export class GameServer {
  private readonly sessions = new Map<string, Session>();
  private tick = 0;
  private tickTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor(private readonly wss: WebSocketServer) {}

  start(): void {
    this.wss.on('connection', (ws) => this.onConnection(ws));
    this.tickTimer = setInterval(() => this.step(), 1000 / SERVER_TICK_RATE);
    this.heartbeatTimer = setInterval(() => this.heartbeat(), HEARTBEAT_MS);
    log.info(`Game server running at ${SERVER_TICK_RATE} ticks/s`);
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    for (const session of this.sessions.values()) session.ws.close(1001, 'Server shutting down');
    this.sessions.clear();
  }

  get playerCount(): number {
    let count = 0;
    for (const s of this.sessions.values()) if (s.info) count++;
    return count;
  }

  get currentTick(): number {
    return this.tick;
  }

  // ------------------------------------------------------------ connections

  private onConnection(ws: WebSocket): void {
    const session: Session = {
      id: randomUUID(),
      ws,
      info: null,
      pose: null,
      alive: true,
      helloTimer: null,
    };
    this.sessions.set(session.id, session);

    session.helloTimer = setTimeout(() => {
      if (!session.info) ws.close(4000, 'No hello received');
    }, HELLO_TIMEOUT_MS);

    ws.on('pong', () => {
      session.alive = true;
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary) return this.sendError(session, 'bad_message', 'Binary messages are not supported');
      const message = decodeClientMessage(data.toString());
      if (!message) return this.sendError(session, 'bad_message', 'Malformed message');
      this.onMessage(session, message);
    });

    ws.on('close', () => this.onClose(session));
    ws.on('error', (err) => log.warn(`Socket error (${session.id.slice(0, 8)}):`, err.message));
  }

  private onClose(session: Session): void {
    if (session.helloTimer) clearTimeout(session.helloTimer);
    this.sessions.delete(session.id);
    if (session.info) {
      log.info(`${session.info.name} left (${this.playerCount} online)`);
      this.broadcast({ type: 'playerLeft', playerId: session.id });
    }
  }

  // ------------------------------------------------------------ messages

  private onMessage(session: Session, message: ClientMessage): void {
    if (message.type === 'hello') return this.onHello(session, message.protocol, message.name);
    if (message.type === 'ping') {
      return this.send(session, { type: 'pong', clientTime: message.clientTime, serverTime: Date.now() });
    }
    if (!session.info) return this.sendError(session, 'not_joined', 'Send hello first');

    switch (message.type) {
      case 'chat': {
        const text = sanitizeChat(message.text);
        if (text) this.broadcast({ type: 'chat', playerId: session.id, text, serverTime: Date.now() });
        break;
      }
      case 'pose':
        session.pose = { x: message.x, y: message.y, z: message.z, rotY: message.rotY };
        break;
    }
  }

  private onHello(session: Session, protocol: number, rawName: string): void {
    if (session.info) return; // Already joined; ignore repeats.
    if (protocol !== PROTOCOL_VERSION) {
      this.sendError(session, 'protocol_mismatch', `Server speaks protocol ${PROTOCOL_VERSION}`);
      session.ws.close(4001, 'Protocol mismatch');
      return;
    }
    if (this.playerCount >= MAX_PLAYERS) {
      this.sendError(session, 'server_full', `Server is full (${MAX_PLAYERS} players)`);
      session.ws.close(4002, 'Server full');
      return;
    }

    if (session.helloTimer) clearTimeout(session.helloTimer);
    session.info = { id: session.id, name: sanitizeName(rawName), color: this.pickColor() };

    this.send(session, {
      type: 'welcome',
      playerId: session.id,
      tickRate: SERVER_TICK_RATE,
      serverTick: this.tick,
      players: this.playerList(),
    });
    this.broadcast({ type: 'playerJoined', player: session.info }, session.id);
    log.info(`${session.info.name} joined (${this.playerCount} online)`);
  }

  // ------------------------------------------------------------ tick

  private step(): void {
    this.tick++;
    // Future: run the authoritative simulation here.
    const players: PlayerSnapshot[] = [];
    for (const s of this.sessions.values()) {
      if (s.info && s.pose) players.push({ id: s.id, ...s.pose });
    }
    if (players.length > 0) this.broadcast({ type: 'snapshot', tick: this.tick, players });
  }

  private heartbeat(): void {
    for (const session of this.sessions.values()) {
      if (!session.alive) {
        session.ws.terminate();
        continue;
      }
      session.alive = false;
      session.ws.ping();
    }
  }

  // ------------------------------------------------------------ helpers

  private playerList(): PlayerInfo[] {
    const list: PlayerInfo[] = [];
    for (const s of this.sessions.values()) if (s.info) list.push(s.info);
    return list;
  }

  private pickColor(): string {
    const used = new Set(this.playerList().map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[0]!;
  }

  private send(session: Session, message: ServerMessage): void {
    if (session.ws.readyState === session.ws.OPEN) session.ws.send(encode(message));
  }

  private sendError(session: Session, code: ServerErrorCode, message: string): void {
    this.send(session, { type: 'error', code, message });
  }

  /** Send to every joined player, optionally skipping one. */
  private broadcast(message: ServerMessage, exceptId?: string): void {
    const data = encode(message);
    for (const s of this.sessions.values()) {
      if (s.info && s.id !== exceptId && s.ws.readyState === s.ws.OPEN) s.ws.send(data);
    }
  }
}
