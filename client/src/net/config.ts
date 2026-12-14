import { DEFAULT_SERVER_PORT, WS_PATH } from '@empire/shared';

/**
 * Server URL: VITE_SERVER_URL if set (see client/.env.example), else the local dev server.
 * Returns an empty string when multiplayer is turned off (VITE_SERVER_URL=off).
 */
export function getServerUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  if (fromEnv === 'off') return '';
  if (fromEnv) return fromEnv;
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.hostname || 'localhost'}:${DEFAULT_SERVER_PORT}${WS_PATH}`;
}

/** The player's display name, remembered between sessions. */
export function getPlayerName(): string {
  const key = 'empire.playerName';
  try {
    const saved = window.localStorage.getItem(key);
    if (saved) return saved;
    const name = `Chief-${Math.floor(1000 + Math.random() * 9000)}`;
    window.localStorage.setItem(key, name);
    return name;
  } catch {
    return `Chief-${Math.floor(1000 + Math.random() * 9000)}`;
  }
}
