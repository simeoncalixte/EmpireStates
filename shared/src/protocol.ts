/**
 * Multiplayer message protocol, shared by client and server.
 *
 * Messages are JSON objects with a `type` field. Every message coming over the
 * network is untrusted, so both sides validate it with the decode functions
 * below before using it.
 *
 * Flow: connect → hello → welcome (with lobby state) → players pick empires and
 * ready up, the host picks map settings → host sends startMatch → server sends
 * matchStarted to everyone → in-game messages (pose, snapshot, chat).
 *
 * To add a message: add it to the union, then handle it in the decoder and in
 * the server's/client's message switch. Bump PROTOCOL_VERSION when an existing
 * message changes shape.
 */

import type { EmpireId } from './empires';
import { isEmpireId, parseMatchSettings, type MatchSettings } from './maps';

export const PROTOCOL_VERSION = 2;
export const DEFAULT_SERVER_PORT = 3001;
export const WS_PATH = '/ws';
/** Server simulation/broadcast steps per second. */
export const SERVER_TICK_RATE = 10;
export const MAX_PLAYERS = 8;
export const MAX_NAME_LENGTH = 24;
export const MAX_CHAT_LENGTH = 200;

export interface PlayerInfo {
  id: string;
  name: string;
  /** Hex colour like "#e4572e", used for the player's units and banners. */
  color: string;
}

export interface LobbyPlayer extends PlayerInfo {
  empireId: EmpireId;
  ready: boolean;
  /** Start position on the map, assigned in join order. */
  slot: number;
}

export type MatchPhase = 'lobby' | 'inGame';

export interface LobbyState {
  phase: MatchPhase;
  hostId: string | null;
  settings: MatchSettings;
  players: LobbyPlayer[];
}

/** A player's leader avatar pose, sent for first-person play. */
export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Facing, radians around the vertical axis. */
  rotY: number;
}

export interface PlayerSnapshot extends Pose {
  id: string;
}

// ---------------------------------------------------------------- client → server

export type ClientMessage =
  | { type: 'hello'; protocol: number; name: string }
  | { type: 'ping'; clientTime: number }
  | { type: 'chat'; text: string }
  | { type: 'setEmpire'; empireId: EmpireId }
  | { type: 'setReady'; ready: boolean }
  /** Host only. */
  | { type: 'setMatchSettings'; settings: MatchSettings }
  /** Host only; everyone must be ready. */
  | { type: 'startMatch' }
  | ({ type: 'pose' } & Pose);

// ---------------------------------------------------------------- server → client

export type ServerErrorCode =
  | 'protocol_mismatch'
  | 'server_full'
  | 'bad_message'
  | 'not_joined'
  | 'not_host'
  | 'not_ready'
  | 'match_in_progress'
  | 'too_many_players';

export type ServerMessage =
  | {
      type: 'welcome';
      playerId: string;
      tickRate: number;
      serverTick: number;
      lobby: LobbyState;
    }
  | { type: 'lobbyState'; lobby: LobbyState }
  | { type: 'matchStarted'; lobby: LobbyState }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'chat'; playerId: string; text: string; serverTime: number }
  | { type: 'snapshot'; tick: number; players: PlayerSnapshot[] }
  | { type: 'error'; code: ServerErrorCode; message: string };

// ---------------------------------------------------------------- encode / decode

export function encode(message: ClientMessage | ServerMessage): string {
  return JSON.stringify(message);
}

/** Parse and validate a message from a client. Returns null if it's malformed. */
export function decodeClientMessage(raw: string): ClientMessage | null {
  const m = parseObject(raw);
  if (!m) return null;
  switch (m.type) {
    case 'hello':
      return isFiniteNumber(m.protocol) && typeof m.name === 'string'
        ? { type: 'hello', protocol: m.protocol, name: m.name }
        : null;
    case 'ping':
      return isFiniteNumber(m.clientTime) ? { type: 'ping', clientTime: m.clientTime } : null;
    case 'chat':
      return typeof m.text === 'string' ? { type: 'chat', text: m.text } : null;
    case 'setEmpire':
      return isEmpireId(m.empireId) ? { type: 'setEmpire', empireId: m.empireId } : null;
    case 'setReady':
      return typeof m.ready === 'boolean' ? { type: 'setReady', ready: m.ready } : null;
    case 'setMatchSettings': {
      const settings = parseMatchSettings(m.settings);
      return settings ? { type: 'setMatchSettings', settings } : null;
    }
    case 'startMatch':
      return { type: 'startMatch' };
    case 'pose':
      return isFiniteNumber(m.x) && isFiniteNumber(m.y) && isFiniteNumber(m.z) && isFiniteNumber(m.rotY)
        ? { type: 'pose', x: m.x, y: m.y, z: m.z, rotY: m.rotY }
        : null;
    default:
      return null;
  }
}

/**
 * Parse a message from the server. The server is trusted more than clients,
 * so this only checks the overall shape and the `type` tag.
 */
export function decodeServerMessage(raw: string): ServerMessage | null {
  const m = parseObject(raw);
  if (!m || typeof m.type !== 'string') return null;
  const known: ServerMessage['type'][] = [
    'welcome',
    'lobbyState',
    'matchStarted',
    'pong',
    'chat',
    'snapshot',
    'error',
  ];
  return (known as string[]).includes(m.type) ? (m as unknown as ServerMessage) : null;
}

/** Trim, strip control characters and cap a player-provided name. */
export function sanitizeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME_LENGTH);
  return clean.length > 0 ? clean : 'Chief';
}

export function sanitizeChat(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_CHAT_LENGTH);
}

function parseObject(raw: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}
