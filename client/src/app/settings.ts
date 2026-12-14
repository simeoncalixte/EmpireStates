import { MAX_NAME_LENGTH, sanitizeName } from '@empire/shared';

export type GraphicsQuality = 'low' | 'medium' | 'high';

/** Personal settings, saved in this browser. */
export interface Settings {
  playerName: string;
  graphics: GraphicsQuality;
  /** Camera field of view in degrees. */
  fov: number;
  /** Mouse-look sensitivity multiplier (first person). */
  mouseSensitivity: number;
  invertY: boolean;
  showDebugPanel: boolean;
  /** Last multiplayer server used. */
  serverUrl: string;
  /** Whether your leader is a man or a woman. */
  leaderBody: 'man' | 'woman';
}

export interface GraphicsProfile {
  label: string;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Trees, rocks and bushes are drawn within this distance (m). */
  drawDistance: number;
}

export const GRAPHICS_PROFILES: Record<GraphicsQuality, GraphicsProfile> = {
  low: { label: 'Low', maxPixelRatio: 1, shadows: false, shadowMapSize: 1024, drawDistance: 450 },
  medium: { label: 'Medium', maxPixelRatio: 1.5, shadows: true, shadowMapSize: 2048, drawDistance: 800 },
  high: { label: 'High', maxPixelRatio: 2, shadows: true, shadowMapSize: 4096, drawDistance: 1300 },
};

const STORAGE_KEY = 'empire.settings.v1';

export function defaultSettings(): Settings {
  return {
    playerName: `Chief-${Math.floor(1000 + Math.random() * 9000)}`,
    graphics: 'medium',
    fov: 55,
    mouseSensitivity: 1,
    invertY: false,
    showDebugPanel: true,
    serverUrl: '',
    leaderBody: 'man',
  };
}

export function loadSettings(): Settings {
  const defaults = defaultSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    return normalizeSettings({ ...defaults, ...(JSON.parse(raw) as Partial<Settings>) });
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeSettings(settings)));
  } catch {
    // Storage unavailable (private mode, sandboxed frame): settings last for this visit only.
  }
}

/** Clamp and clean every field (used for loaded and edited settings). */
export function normalizeSettings(s: Settings): Settings {
  const clamp = (v: unknown, min: number, max: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    playerName: sanitizeName(String(s.playerName ?? '')).slice(0, MAX_NAME_LENGTH),
    graphics: s.graphics in GRAPHICS_PROFILES ? s.graphics : 'medium',
    fov: clamp(s.fov, 40, 90, 55),
    mouseSensitivity: clamp(s.mouseSensitivity, 0.2, 3, 1),
    invertY: Boolean(s.invertY),
    showDebugPanel: s.showDebugPanel !== false,
    serverUrl: typeof s.serverUrl === 'string' ? s.serverUrl.trim().slice(0, 300) : '',
    leaderBody: s.leaderBody === 'woman' ? 'woman' : 'man',
  };
}
