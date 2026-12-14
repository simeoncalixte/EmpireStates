import { createNoise2D } from 'simplex-noise';
import { getMapSize, getMapType, type MapTypeId, type MatchSettings } from '@empire/shared';
import { createRng } from '../core/rng';

/**
 * The global world: a grid of regions. Each region is a full map of the chosen
 * size; neighbouring regions are separated by mountain ranges or sea, crossed at
 * one gate (a pass or a land bridge) per shared border.
 *
 * Everything here is pure data derived from the match settings and player slots,
 * so it can be rebuilt identically in a Web Worker and on every client.
 */

export const WORLD_COLS = 5;
export const WORLD_ROWS = 5;

export type BorderKind = 'mountains' | 'sea';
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
  /** Centre in world coordinates (metres). */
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

const SEA_TYPES: MapTypeId[] = ['archipelago', 'coast'];

/** How far in from the border the gate marker stands (m). */
const GATE_INSET = 150;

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

  /** Total world width in metres. */
  get worldSize(): number {
    return this.cols * this.regionSize;
  }

  region(rx: number, rz: number): RegionInfo | undefined {
    if (rx < 0 || rz < 0 || rx >= this.cols || rz >= this.rows) return undefined;
    return this.regions[rz * this.cols + rx];
  }

  /** Region containing a world position. */
  regionAt(gx: number, gz: number): RegionInfo | undefined {
    const rx = Math.floor(gx / this.regionSize + this.cols / 2);
    const rz = Math.floor(gz / this.regionSize + this.rows / 2);
    return this.region(rx, rz);
  }

  label(r: RegionInfo): string {
    return `${r.code} · ${getMapType(r.type).label}`;
  }

  homeRegion(slot: number): RegionInfo | undefined {
    return this.regions.find((r) => r.homeOf === slot);
  }

  /** Grid steps between two regions (0 = same, 1 = neighbours). */
  ring(a: RegionInfo, b: RegionInfo): number {
    return Math.max(Math.abs(a.rx - b.rx), Math.abs(a.rz - b.rz));
  }

  /** Border between two regions, or a region and the edge of the world. */
  borderKind(a: RegionInfo, b: RegionInfo | undefined): BorderKind {
    if (SEA_TYPES.includes(a.type) || (b && SEA_TYPES.includes(b.type))) return 'sea';
    return 'mountains';
  }

  /**
   * Where the gate crosses a border, as an offset along the border from the
   * region's centre line (m). `vertical` borders run north–south, between
   * columns kx and kx+1 in row r; horizontal borders run between rows.
   */
  passOffset(vertical: boolean, k: number, r: number): number {
    const rng = createRng(this.seed ^ (vertical ? 0x1f00 : 0x2f00) ^ (k * 73856093) ^ (r * 19349663));
    rng();
    return (rng() - 0.5) * this.regionSize * 0.5;
  }

  gates(r: RegionInfo): Gate[] {
    const half = this.half;
    const gates: Gate[] = [];
    const add = (side: Side, neighbour: RegionInfo | undefined, x: number, z: number) => {
      if (neighbour) gates.push({ side, to: neighbour.index, kind: this.borderKind(r, neighbour), x, z });
    };
    add('east', this.region(r.rx + 1, r.rz), half - GATE_INSET, this.passOffset(true, r.rx, r.rz));
    add('west', this.region(r.rx - 1, r.rz), -half + GATE_INSET, this.passOffset(true, r.rx - 1, r.rz));
    add('south', this.region(r.rx, r.rz + 1), this.passOffset(false, r.rz, r.rx), half - GATE_INSET);
    add('north', this.region(r.rx, r.rz - 1), this.passOffset(false, r.rz - 1, r.rx), -half + GATE_INSET);
    return gates;
  }
}

export const OPPOSITE: Record<Side, Side> = { north: 'south', south: 'north', east: 'west', west: 'east' };
