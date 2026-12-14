import { getEmpire, getMapSize, type EmpireId, type MatchSettings } from '@empire/shared';
import { createRng } from '../core/rng';
import { REGION_TYPE_LABELS, type RegionType } from './mapTypes';

/**
 * The globe: 16 × 8 regions laid out like a flattened map of the Earth (each
 * region about 22.5° of longitude by 22.5° of latitude). Continents, oceans,
 * seas and island chains are roughly where they are on Earth, with some
 * variation per seed. Each region is a full map of the chosen size.
 *
 * East–west wraps around like a globe: sail west across the Pacific from Asia
 * and you reach the Americas. North and south end in polar seas.
 *
 * Borders between land regions vary (open country, river, hills, mountains);
 * land meets ocean at a coastline. Each border has one gate, the marked crossing.
 *
 * Everything here is pure data derived from the match settings and players, so it
 * can be rebuilt identically in a Web Worker and on every client.
 */

export const WORLD_COLS = 16;
export const WORLD_ROWS = 8;
/** East–west wraps (a globe). Set true to also wrap north–south, Pac-Man style. */
export const WRAP_NORTH_SOUTH = false;

export type BorderKind = 'open' | 'river' | 'hills' | 'mountains' | 'sea' | 'ocean';
export type Side = 'north' | 'south' | 'west' | 'east';

export interface LayoutPlayer {
  slot: number;
  empireId: EmpireId;
}

export interface RegionInfo {
  index: number;
  /** Grid column (west → east, from 180°W) and row (north → south, from the North Pole). */
  rx: number;
  rz: number;
  type: RegionType;
  /** Atlas-style name, e.g. "I3". */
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

/**
 * The Earth, 16 columns (180°W → 180°E) by 8 rows (90°N → 90°S).
 * O ocean · C coast · T temperate (continental) · R river valley · H highlands
 * S steppe/savanna · D desert · J jungle · I islands (archipelago) · P polar tundra
 */
const EARTH = [
  'OPOPPPPOOOPPPPPO', // 90–67.5°N: Arctic, Alaska's north slope, Canadian islands, Greenland, Siberia
  'OHHSTCOCTTSSSTPO', // 67.5–45°N: Alaska, Rockies, prairies, Great Lakes, Britain, Europe, Russia, Mongolia
  'OOCDROOCCRHRRCIO', // 45–22.5°N: California, Mississippi, Iberia, Italy, Nile & Mesopotamia, Persia, India, China, Japan
  'OIOJIJOSDHDCJIOO', // 22.5–0°N: Hawaii, Central America, Caribbean, Sahel, Sahara, Ethiopia, Arabia, Deccan, SE Asia
  'OOOOHJCOJSIOICJI', // 0–22.5°S: Andes, Amazon, Brazil, Congo, East Africa, Madagascar, Indonesia, N Australia, New Guinea
  'OOOOHSOOOCOOODCI', // 22.5–45°S: Chile, Pampas, South Africa, Australian outback, eastern Australia, New Zealand
  'OOOOHOOOOOOOOOOO', // 45–67.5°S: Patagonia and the Southern Ocean
  'PPPPPPPPPPPPPPPP', // 67.5–90°S: Antarctica
];

const LETTER_TYPES: Record<string, RegionType> = {
  O: 'ocean',
  C: 'coast',
  T: 'continental',
  R: 'riverValley',
  H: 'highlands',
  S: 'steppe',
  D: 'desert',
  J: 'jungle',
  I: 'archipelago',
  P: 'tundra',
};

/** Plausible alternatives for each land type, used to vary the globe per seed. */
const VARIATIONS: Partial<Record<RegionType, RegionType[]>> = {
  continental: ['riverValley', 'highlands', 'steppe'],
  riverValley: ['continental', 'coast'],
  highlands: ['continental', 'tundra'],
  steppe: ['continental', 'desert'],
  desert: ['steppe', 'highlands'],
  jungle: ['riverValley', 'continental'],
  coast: ['continental', 'riverValley'],
};

/** Share of land regions that vary from the template. */
const VARIATION_RATE = 0.2;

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

/** Shortest signed step from a to b on a ring of n cells (e.g. -8..8 for n = 16). */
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
    /** Players taking part; each gets a home region near their empire's capital. */
    readonly players: LayoutPlayer[],
  ) {
    this.seed = settings.seed;
    this.regionSize = getMapSize(settings.mapSize).meters;

    // Terrain from the Earth template, with some per-seed variation of land.
    const rng = createRng(this.seed ^ 0x7a11c0de);
    const types: RegionType[] = [];
    for (let rz = 0; rz < this.rows; rz++) {
      for (let rx = 0; rx < this.cols; rx++) {
        let type = LETTER_TYPES[EARTH[rz]![rx]!]!;
        const alternatives = VARIATIONS[type];
        if (alternatives && rng() < VARIATION_RATE) type = alternatives[Math.floor(rng() * alternatives.length)]!;
        types.push(type);
      }
    }

    // Home regions: at each empire's capital, or the nearest free land.
    const homes = new Map<number, number>();
    for (const player of [...players].sort((a, b) => a.slot - b.slot)) {
      const { lat, lon } = getEmpire(player.empireId).capital;
      const rx = Math.min(this.cols - 1, Math.floor(((lon + 180) / 360) * this.cols));
      const rz = Math.min(this.rows - 1, Math.floor(((90 - lat) / 180) * this.rows));
      const index = this.nearestFreeLand(rx, rz, types, homes);
      homes.set(index, player.slot);
      if (settings.mapType !== 'homeland') types[index] = settings.mapType;
    }

    this.regions = types.map((type, index) => {
      const rx = index % this.cols;
      const rz = Math.floor(index / this.cols);
      return {
        index,
        rx,
        rz,
        type,
        code: `${String.fromCharCode(65 + rx)}${rz + 1}`,
        homeOf: homes.get(index) ?? null,
        cx: (rx - (this.cols - 1) / 2) * this.regionSize,
        cz: (rz - (this.rows - 1) / 2) * this.regionSize,
      };
    });
  }

  get half(): number {
    return this.regionSize / 2;
  }

  /** Total world width in metres (once around the globe). */
  get worldSize(): number {
    return this.cols * this.regionSize;
  }

  /** Region at a grid position: wraps east–west; undefined beyond the poles. */
  region(rx: number, rz: number): RegionInfo | undefined {
    const row = WRAP_NORTH_SOUTH ? wrap(rz, this.rows) : rz;
    if (row < 0 || row >= this.rows) return undefined;
    return this.regions[row * this.cols + wrap(rx, this.cols)];
  }

  /** Signed row step from a to b (wrapping only if north–south wraps). */
  rowDelta(a: number, b: number): number {
    return WRAP_NORTH_SOUTH ? wrapDelta(a, b, this.rows) : b - a;
  }

  label(r: RegionInfo): string {
    return `${r.code} · ${REGION_TYPE_LABELS[r.type]}`;
  }

  homeRegion(slot: number): RegionInfo | undefined {
    return this.regions.find((r) => r.homeOf === slot);
  }

  /** Grid steps between two regions, the short way round (0 = same, 1 = neighbours). */
  ring(a: RegionInfo, b: RegionInfo): number {
    return Math.max(Math.abs(wrapDelta(a.rx, b.rx, this.cols)), Math.abs(this.rowDelta(a.rz, b.rz)));
  }

  /** True if the two regions share a border (not just a corner). */
  isNeighbour(a: RegionInfo, b: RegionInfo): boolean {
    return Math.abs(wrapDelta(a.rx, b.rx, this.cols)) + Math.abs(this.rowDelta(a.rz, b.rz)) === 1;
  }

  /**
   * Kind of the north–south border between column k and k+1 (vertical) in row r,
   * or the east–west border between row k and k+1 in column r.
   */
  borderKind(vertical: boolean, k: number, r: number): BorderKind {
    const a = vertical ? this.region(k, r) : this.region(r, k);
    const b = vertical ? this.region(k + 1, r) : this.region(r, k + 1);
    if (!a || !b || a.type === 'ocean' || b.type === 'ocean') return 'ocean';
    if (a.type === 'archipelago' || b.type === 'archipelago') return 'sea';
    const kk = wrap(k, vertical ? this.cols : this.rows);
    const rr = wrap(r, vertical ? this.rows : this.cols);
    const rng = createRng(this.seed ^ (vertical ? 0x5b0d : 0x6c1e) ^ (kk * 2654435761) ^ (rr * 40503));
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
    const gates: Gate[] = [];
    const add = (side: Side, to: RegionInfo | undefined, kind: BorderKind, x: number, z: number) => {
      if (to) gates.push({ side, to: to.index, kind, x, z });
    };
    add('east', this.region(r.rx + 1, r.rz), this.borderKind(true, r.rx, r.rz), half - GATE_INSET, this.passOffset(true, r.rx, r.rz));
    add('west', this.region(r.rx - 1, r.rz), this.borderKind(true, r.rx - 1, r.rz), -half + GATE_INSET, this.passOffset(true, r.rx - 1, r.rz));
    add('south', this.region(r.rx, r.rz + 1), this.borderKind(false, r.rz, r.rx), this.passOffset(false, r.rz, r.rx), half - GATE_INSET);
    add('north', this.region(r.rx, r.rz - 1), this.borderKind(false, r.rz - 1, r.rx), this.passOffset(false, r.rz - 1, r.rx), -half + GATE_INSET);
    return gates;
  }

  /** Closest land region to a cell that isn't already someone's home. */
  private nearestFreeLand(rx: number, rz: number, types: RegionType[], taken: Map<number, number>): number {
    let best = -1;
    let bestDistance = Infinity;
    types.forEach((type, index) => {
      if (type === 'ocean' || type === 'tundra' || taken.has(index)) return;
      const cx = index % this.cols;
      const cz = Math.floor(index / this.cols);
      const d = Math.hypot(wrapDelta(rx, cx, this.cols), cz - rz);
      if (d < bestDistance) {
        bestDistance = d;
        best = index;
      }
    });
    return best >= 0 ? best : rz * this.cols + rx;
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
