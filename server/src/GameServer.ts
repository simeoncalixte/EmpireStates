import { randomUUID } from 'node:crypto';
import type { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_EMPIRE,
  DEFAULT_MATCH_SETTINGS,
  MAX_PLAYERS,
  PROTOCOL_VERSION,
  SERVER_TICK_RATE,
  decodeClientMessage,
  encode,
  getMapSize,
  sanitizeChat,
  sanitizeName,
  type ClientMessage,
  type LobbyPlayer,
  type LobbyState,
  type MatchPhase,
  type MatchSettings,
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
  /** Set once the player has said hello and joined the lobby. */
  player: LobbyPlayer | null;
  joinedAt: number;
  pose: Pose | null;
  alive: boolean;
  helloTimer: NodeJS.Timeout | null;
}

/**
 * The multiplayer server: one lobby and one match at a time.
 *
 * Lobby: players join, pick empires and ready up; the host (first to join)
 * picks map settings and starts the match. Every client then generates the
 * same world from the shared settings.
 *
 * In game: relays chat and leader poses, broadcasting snapshots every tick.
 * Later the server becomes authoritative: it runs the simulation each tick and
 * clients send commands ("place hut here") instead of results.
 */
export class GameServer {
  private readonly sessions = new Map<string, Session>();
  private phase: MatchPhase = 'lobby';
  private settings: MatchSettings = { ...DEFAULT_MATCH_SETTINGS };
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
    return this.joined().length;
  }

  get currentTick(): number {
    return this.tick;
  }

  get currentPhase(): MatchPhase {
    return this.phase;
  }

  // ------------------------------------------------------------ connections

  private onConnection(ws: WebSocket): void {
    const session: Session = {
      id: randomUUID(),
      ws,
      player: null,
      joinedAt: 0,
      pose: null,
      alive: true,
      helloTimer: null,
    };
    this.sessions.set(session.id, session);

    session.helloTimer = setTimeout(() => {
      if (!session.player) ws.close(4000, 'No hello received');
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
    if (!session.player) return;

    log.info(`${session.player.name} left (${this.playerCount} online)`);
    if (this.playerCount === 0 && this.phase === 'inGame') {
      log.info('Everyone left; back to the lobby');
      this.phase = 'lobby';
    }
    if (this.phase === 'lobby') this.assignSlots();
    this.broadcastLobby();
  }

  // ------------------------------------------------------------ messages

  private onMessage(session: Session, message: ClientMessage): void {
    if (message.type === 'hello') return this.onHello(session, message.protocol, message.name);
    if (message.type === 'ping') {
      return this.send(session, { type: 'pong', clientTime: message.clientTime, serverTime: Date.now() });
    }
    const player = session.player;
    if (!player) return this.sendError(session, 'not_joined', 'Send hello first');

    switch (message.type) {
      case 'chat': {
        const text = sanitizeChat(message.text);
        if (text) this.broadcast({ type: 'chat', playerId: session.id, text, serverTime: Date.now() });
        break;
      }
      case 'setEmpire':
        if (this.phase !== 'lobby') return;
        player.empireId = message.empireId;
        this.broadcastLobby();
        break;
      case 'setReady':
        if (this.phase !== 'lobby') return;
        player.ready = message.ready;
        this.broadcastLobby();
        break;
      case 'setMatchSettings':
        if (this.phase !== 'lobby') return;
        if (!this.isHost(session)) return this.sendError(session, 'not_host', 'Only the host can change map settings');
        this.settings = message.settings;
        this.broadcastLobby();
        break;
      case 'startMatch':
        this.onStartMatch(session);
        break;
      case 'pose':
        if (this.phase === 'inGame') {
          session.pose = { x: message.x, y: message.y, z: message.z, rotY: message.rotY };
        }
        break;
    }
  }

  private onHello(session: Session, protocol: number, rawName: string): void {
    if (session.player) return; // Already joined; ignore repeats.
    if (protocol !== PROTOCOL_VERSION) {
      this.sendError(session, 'protocol_mismatch', `Server speaks protocol ${PROTOCOL_VERSION}; please update the game`);
      session.ws.close(4001, 'Protocol mismatch');
      return;
    }
    if (this.phase === 'inGame') {
      this.sendError(session, 'match_in_progress', 'A match is in progress; try again when it ends');
      session.ws.close(4003, 'Match in progress');
      return;
    }
    if (this.playerCount >= MAX_PLAYERS) {
      this.sendError(session, 'server_full', `Server is full (${MAX_PLAYERS} players)`);
      session.ws.close(4002, 'Server full');
      return;
    }

    if (session.helloTimer) clearTimeout(session.helloTimer);
    session.joinedAt = Date.now();
    session.player = {
      id: session.id,
      name: sanitizeName(rawName),
      color: this.pickColor(),
      empireId: DEFAULT_EMPIRE,
      ready: false,
      slot: 0,
    };
    this.assignSlots();

    this.send(session, {
      type: 'welcome',
      playerId: session.id,
      tickRate: SERVER_TICK_RATE,
      serverTick: this.tick,
      lobby: this.lobbyState(),
    });
    this.broadcastLobby(session.id);
    log.info(`${session.player.name} joined (${this.playerCount} online)`);
  }

  private onStartMatch(session: Session): void {
    if (this.phase !== 'lobby') return;
    if (!this.isHost(session)) return this.sendError(session, 'not_host', 'Only the host can start the match');
    const players = this.joined();
    if (!players.every((s) => s.player?.ready)) {
      return this.sendError(session, 'not_ready', 'Everyone must be ready');
    }
    const maxPlayers = getMapSize(this.settings.mapSize).maxPlayers;
    if (players.length > maxPlayers) {
      return this.sendError(
        session,
        'too_many_players',
        `${getMapSize(this.settings.mapSize).label} maps hold up to ${maxPlayers} players`,
      );
    }

    this.phase = 'inGame';
    this.assignSlots();
    log.info(
      `Match started: ${this.settings.mapType}/${this.settings.mapSize} seed ${this.settings.seed}, ` +
        `${players.length} player(s)`,
    );
    this.broadcast({ type: 'matchStarted', lobby: this.lobbyState() });
  }

  // ------------------------------------------------------------ tick

  private step(): void {
    this.tick++;
    if (this.phase !== 'inGame') return;
    // Future: run the authoritative simulation here.
    const players: PlayerSnapshot[] = [];
    for (const s of this.sessions.values()) {
      if (s.player && s.pose) players.push({ id: s.id, ...s.pose });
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

  // ------------------------------------------------------------ lobby helpers

  /** Joined sessions in join order; the first is the host. */
  private joined(): Session[] {
    return [...this.sessions.values()].filter((s) => s.player).sort((a, b) => a.joinedAt - b.joinedAt);
  }

  private isHost(session: Session): boolean {
    return this.joined()[0]?.id === session.id;
  }

  private assignSlots(): void {
    this.joined().forEach((s, i) => {
      if (s.player) s.player.slot = i;
    });
  }

  private lobbyState(): LobbyState {
    const players = this.joined().map((s) => ({ ...s.player! }));
    return {
      phase: this.phase,
      hostId: players[0]?.id ?? null,
      settings: { ...this.settings },
      players,
    };
  }

  private broadcastLobby(exceptId?: string): void {
    this.broadcast({ type: 'lobbyState', lobby: this.lobbyState() }, exceptId);
  }

  private pickColor(): string {
    const used = new Set(this.joined().map((s) => s.player?.color));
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
      if (s.player && s.id !== exceptId && s.ws.readyState === s.ws.OPEN) s.ws.send(data);
    }
  }
}
