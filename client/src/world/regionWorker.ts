/// <reference lib="webworker" />
import type { MatchSettings } from '@empire/shared';
import { generateRegion, type RegionData } from './regionGen';
import { WorldLayout, type LayoutPlayer } from './WorldLayout';

/**
 * Background thread that generates full-detail regions, so travelling to a new
 * region never freezes the game.
 */

export interface RegionRequest {
  id: number;
  settings: MatchSettings;
  players: LayoutPlayer[];
  index: number;
}

export type RegionResponse =
  | { id: number; type: 'progress'; fraction: number; label: string }
  | { id: number; type: 'done'; data: RegionData }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = async (event: MessageEvent<RegionRequest>) => {
  const { id, settings, players, index } = event.data;
  try {
    const layout = new WorldLayout(settings, players);
    let lastSent = 0;
    const data = await generateRegion(layout, index, (fraction, label) => {
      const now = performance.now();
      if (now - lastSent > 50 || fraction >= 1) {
        lastSent = now;
        ctx.postMessage({ id, type: 'progress', fraction, label } satisfies RegionResponse);
      }
    });
    const r = data.resources;
    ctx.postMessage({ id, type: 'done', data } satisfies RegionResponse, [
      data.heights.buffer,
      r.type.buffer,
      r.x.buffer,
      r.y.buffer,
      r.z.buffer,
      r.rotation.buffer,
      r.scale.buffer,
      r.amount.buffer,
      r.variant.buffer,
    ]);
  } catch (err) {
    ctx.postMessage({ id, type: 'error', message: err instanceof Error ? err.message : String(err) } satisfies RegionResponse);
  }
};
