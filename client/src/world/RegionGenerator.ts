import { nextPaint } from '../ui/html';
import { generateRegion, type ProgressFn, type RegionData } from './regionGen';
import type { RegionRequest, RegionResponse } from './regionWorker';
import type { WorldLayout } from './WorldLayout';

interface Pending {
  resolve: (data: RegionData) => void;
  reject: (err: Error) => void;
  progress?: ProgressFn;
}

/**
 * Generates full-detail regions in a Web Worker. Falls back to the main thread
 * (with pauses so the screen still updates) if workers aren't available.
 */
export class RegionGenerator {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  private readonly inFlight = new Map<number, Promise<RegionData>>();

  constructor(private readonly layout: WorldLayout) {
    try {
      this.worker = new Worker(new URL('./regionWorker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<RegionResponse>) => this.onMessage(e.data);
      this.worker.onerror = (e) => {
        console.warn('[world] region worker failed; generating on the main thread', e.message);
        this.failWorker();
      };
    } catch {
      this.worker = null;
    }
  }

  /** Generate (or join an in-flight generation of) a region. */
  generate(index: number, progress?: ProgressFn): Promise<RegionData> {
    const existing = this.inFlight.get(index);
    if (existing) return existing;
    const promise = (this.worker ? this.viaWorker(index, progress) : this.onMainThread(index, progress)).finally(() =>
      this.inFlight.delete(index),
    );
    this.inFlight.set(index, promise);
    return promise;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error('Generator disposed'));
    this.pending.clear();
  }

  private viaWorker(index: number, progress?: ProgressFn): Promise<RegionData> {
    return new Promise<RegionData>((resolve, reject) => {
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject, progress });
      const request: RegionRequest = {
        id,
        settings: this.layout.settings,
        playerSlots: this.layout.playerSlots,
        index,
      };
      this.worker!.postMessage(request);
    }).catch((err: unknown) => {
      if (this.worker) throw err;
      return this.onMainThread(index, progress); // worker died: retry here
    });
  }

  private async onMainThread(index: number, progress?: ProgressFn): Promise<RegionData> {
    let last = performance.now();
    return generateRegion(this.layout, index, async (fraction, label) => {
      await progress?.(fraction, label);
      if (performance.now() - last > 30) {
        await nextPaint();
        last = performance.now();
      }
    });
  }

  private onMessage(message: RegionResponse): void {
    const p = this.pending.get(message.id);
    if (!p) return;
    if (message.type === 'progress') {
      void p.progress?.(message.fraction, message.label);
      return;
    }
    this.pending.delete(message.id);
    if (message.type === 'done') p.resolve(message.data);
    else p.reject(new Error(message.message));
  }

  private failWorker(): void {
    this.worker?.terminate();
    this.worker = null;
    const waiting = [...this.pending.values()];
    this.pending.clear();
    for (const p of waiting) p.reject(new Error('Region worker failed'));
  }
}
