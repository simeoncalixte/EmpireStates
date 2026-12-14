import { DEFAULT_SERVER_PORT, WS_PATH } from '@empire/shared';

/** False for builds made with VITE_SERVER_URL=off (e.g. the hosted single-player preview). */
export function multiplayerAvailable(): boolean {
  return import.meta.env.VITE_SERVER_URL !== 'off';
}

/** Default server: VITE_SERVER_URL if set (see client/.env.example), else the local dev server. */
export function defaultServerUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL;
  if (fromEnv && fromEnv !== 'off') return fromEnv;
  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${protocol}://${window.location.hostname || 'localhost'}:${DEFAULT_SERVER_PORT}${WS_PATH}`;
}
