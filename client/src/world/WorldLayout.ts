import { createNoise2D } from 'simplex-noise';
import { getMapSize, getMapType, type MapTypeId, type MatchSettings } from '@empire/shared';
import { createRng } from '../core/rng';

/**
 * The global world: a grid of regions that wraps around like Pac-Man. Each
 * region is a full map of the chosen size. The world's outer edge is open ocean:
 * sail off the east edge and you arrive in the west, and likewise north/south.
 *
 * Borders between regions vary: open land, a river with a ford, hills,
 * mountains with a pass, or sea between island regions. Each border has one
 * gate, the marked crossing point.
 *
 * Everything here is pure data derived from the match settings and player slots,
 * so it can be rebuilt identically in a Web Worker and on every client.
 */

export const WORLD_COLS = 5;
export const WORLD_ROWS = 5;

export type BorderKind = 'open' | 'river' | 'hills' | 'mountains' | 'sea' | 'ocean';
export type Side = 'north' | 'south' | 'west' | 'east';

export interface RegionInfo {
  index: number;
  /** Grid column (west → east) and row (north → south). */
  rx: number;
  rz: number;
  type: MapTypeId;
  /** Atlas-style name, e.g. "C3". */
  code: string;
  /** Player slot whose home this is, if any. */
  homeOf: number | null;
  /** Home position in world coordinates (metres), before any wrap-around. */
  cx: number;
  cz: number;
}

export interface Gate {
  side: Side;
  /** Region on the other side. */
  to: number;
  kind: BorderKind;
  /** Gate position in this region's local coordinates, just inside the border. */
  x: number;
  z: number;
}

/** Order in which player home regions are assigned (spread out across the grid). */
const HOME_CELLS: [number, number][] = [
  [1, 1], [3, 3], [3, 1], [1, 3], [2, 0], [2, 4], [0, 2], [4, 2],
];

/** Region types ordered from dry/open to wet, sampled by a smooth noise field. */
const TYPE_BANDS: MapTypeId[] = ['steppe', 'continental', 'riverValley', 'highlands', 'continental', 'coast', 'archipelago'];

/** How far in from the border the gate marker stands (m). */
const GATE_INSET = 150;

/** Land border kinds and their relative frequency. */
const LAND_BORDERS: [BorderKind, number][] = [
  ['open', 0.45],
  ['river', 0.2],
  ['hills', 0.17],
  ['mountains', 0.18],
];

/** Wrap a grid index into 0..n-1. */
export function wrap(i: number, n: number): number {
  return ((i % n) + n) % n;
}

/** Shortest signed step from a to b on a ring of n cells (e.g. -2..2 for n = 5). */
export function wrapDelta(a: number, b: number, n: number): number {
  let d = wrap(b - a, n);
  if (d > n / 2) d -= n;
  return d;
}

export class WorldLayout {
  readonly cols = WORLD_COLS;
  readonly rows = WORLD_ROWS;
  readonly regionSize: number;
  readonly regions: RegionInfo[];
  readonly seed: number;

  constructor(
    readonly settings: MatchSettings,
    /** Player slots taking part; each gets a home region. */
    readonly playerSlots: number[],
  ) {
    this.seed = settings.seed;
    this.regionSize = getMapSize(settings.mapSize).meters;

    const homes = new Map<string, number>();
    if (playerSlots.length <= 1) {
      homes.set('2,2', playerSlots[0] ?? 0);
    } else {
      [...playerSlots].sort((a, b) => a - b).forEach((slot, i) => {
        const cell = HOME_CELLS[i % HOME_CELLS.length]!;
        homes.set(`${cell[0]},${cell[1]}`, slot);
      });
    }

    const noise = createNoise2D(createRng(this.seed ^ 0x7a11c0de));
    this.regions = [];
    for (let rz = 0; rz < this.rows; rz++) {
      for (let rx = 0; rx < this.cols; rx++) {
        const homeOf = homes.get(`${rx},${rz}`) ?? null;
        let type: MapTypeId;
        if (homeOf !== null) {
          type = settings.mapType;
        } else {
          const v = noise(rx * 0.42 + 0.3, rz * 0.42 - 0.7) * 0.5 + 0.5;
          type = TYPE_BANDS[Math.min(TYPE_BANDS.length - 1, Math.floor(v * TYPE_BANDS.length))]!;
        }
        this.regions.push({
          index: rz * this.cols + rx,
          rx,
          rz,
          type,
          code: `${String.fromCharCode(65 + rx)}${rz + 1}`,
          homeOf,
          cx: (rx - (this.cols - 1) / 2) * this.regionSize,
          cz: (rz - (this.rows - 1) / 2) * this.regionSize,
        });
      }
    }
  }

  get half(): number {
    return this.regionSize / 2;
  }

  /** Total world width in metres (one lap around). */
  get worldSize(): number {
    return this.cols * this.regionSize;
  }

  /** Region at a grid position, wrapping around the world. */
  region(rx: number, rz: number): RegionInfo {
    return this.regions[wrap(rz, this.rows) * this.cols + wrap(rx, this.cols)]!;
  }

  label(r: RegionInfo): string {
    return `${r.code} · ${getMapType(r.type).label}`;
  }

  homeRegion(slot: number): RegionInfo | undefined {
    return this.regions.find((r) => r.homeOf === slot);
  }

  /** Grid steps between two regions, the short way round (0 = same, 1 = neighbours). */
  ring(a: RegionInfo, b: RegionInfo): number {
    return Math.max(Math.abs(wrapDelta(a.rx, b.rx, this.cols)), Math.abs(wrapDelta(a.rz, b.rz, this.rows)));
  }

  /** True if the two regions share a border (not just a corner). */
  isNeighbour(a: RegionInfo, b: RegionInfo): boolean {
    const dx = Math.abs(wrapDelta(a.rx, b.rx, this.cols));
    const dz = Math.abs(wrapDelta(a.rz, b.rz, this.rows));
    return dx + dz === 1;
  }

  /**
   * Kind of the north–south border between column k and k+1 (vertical) in row r,
   * or the east–west border between row k and k+1 in column r.
   * The borders on the world's edge (where it wraps) are always open ocean.
   */
  borderKind(vertical: boolean, k: number, r: number): BorderKind {
    const n = vertical ? this.cols : this.rows;
    const kk = wrap(k, n);
    if (kk === n - 1) return 'ocean';
    const a = vertical ? this.region(kk, r) : this.region(r, kk);
    const b = vertical ? this.region(kk + 1, r) : this.region(r, kk + 1);
    if (a.type === 'archipelago' || b.type === 'archipelago') return 'sea';
    const rng = createRng(this.seed ^ (vertical ? 0x5b0d : 0x6c1e) ^ (kk * 2654435761) ^ (wrap(r, vertical ? this.rows : this.cols) * 40503));
    rng();
    let roll = rng();
    for (const [kind, weight] of LAND_BORDERS) {
      roll -= weight;
      if (roll <= 0) return kind;
    }
    return 'open';
  }

  /**
   * Where the gate crosses a border, as an offset along the border from the
   * centre line of the regions it joins (m).
   */
  passOffset(vertical: boolean, k: number, r: number): number {
    const kk = wrap(k, vertical ? this.cols : this.rows);
    const rr = wrap(r, vertical ? this.rows : this.cols);
    const rng = createRng(this.seed ^ (vertical ? 0x1f00 : 0x2f00) ^ (kk * 73856093) ^ (rr * 19349663));
    rng();
    return (rng() - 0.5) * this.regionSize * 0.5;
  }

  gates(r: RegionInfo): Gate[] {
    const half = this.half;
    return [
      { side: 'east', to: this.region(r.rx + 1, r.rz).index, kind: this.borderKind(true, r.rx, r.rz), x: half - GATE_INSET, z: this.passOffset(true, r.rx, r.rz) },
      { side: 'west', to: this.region(r.rx - 1, r.rz).index, kind: this.borderKind(true, r.rx - 1, r.rz), x: -half + GATE_INSET, z: this.passOffset(true, r.rx - 1, r.rz) },
      { side: 'south', to: this.region(r.rx, r.rz + 1).index, kind: this.borderKind(false, r.rz, r.rx), x: this.passOffset(false, r.rz, r.rx), z: half - GATE_INSET },
      { side: 'north', to: this.region(r.rx, r.rz - 1).index, kind: this.borderKind(false, r.rz - 1, r.rx), x: this.passOffset(false, r.rz - 1, r.rx), z: -half + GATE_INSET },
    ];
  }
}

export const OPPOSITE: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' };

export const BORDER_LABELS: Record<BorderKind, string> = {
  open: 'Open country',
  river: 'River ford',
  hills: 'Hill road',
  mountains: 'Mountain pass',
  sea: 'Land bridge',
  ocean: 'Sea route',
};
