import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import type { HeightField } from './HeightField';

/** Returns the terrain colour for a vertex. */
export type TerrainColorFn = (x: number, y: number, z: number, normal: Vector3, out: Color) => Color;

interface Chunk {
  mesh: Mesh<BufferGeometry, MeshStandardMaterial>;
  /** First grid column/row covered by this chunk. */
  i0: number;
  j0: number;
  center: Vector3;
  radius: number;
  lod: number;
  geometries: (BufferGeometry | undefined)[];
}

/** Chunks per region side; each chunk is cells / 16 grid cells wide. */
const CHUNKS_PER_SIDE = 16;
/** New chunk meshes built per frame at most, to avoid hitches while flying around. */
const BUILDS_PER_FRAME = 6;

/**
 * Draws a large heightfield as square chunks. Near chunks use full detail,
 * distant ones use coarser grids (level of detail), and three.js skips chunks
 * outside the camera's view. Skirts hang under each chunk's edges to hide the
 * small gaps where chunks of different detail meet.
 */
export class TerrainRenderer {
  readonly group = new Group();
  readonly material: MeshStandardMaterial;
  readonly chunkWorldSize: number;
  /** Grid cells per chunk side. */
  private readonly chunkCells: number;
  /** Coarsest level of detail: LOD n uses every 2^n-th vertex, down to 8 × 8 quads per chunk. */
  private readonly maxLod: number;
  private readonly chunks: Chunk[] = [];
  private readonly scratchNormal = new Vector3();
  private readonly scratchColor = new Color();

  constructor(
    private readonly field: HeightField,
    private readonly colorAt: TerrainColorFn,
  ) {
    this.material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0,
      side: DoubleSide,
    });
    this.group.name = 'terrain';

    const perSide = CHUNKS_PER_SIDE;
    this.chunkCells = field.cells / perSide;
    if (!Number.isInteger(this.chunkCells)) throw new Error(`Terrain cells (${field.cells}) must divide into ${perSide} chunks`);
    this.chunkWorldSize = this.chunkCells * field.cellSize;
    this.maxLod = Math.max(0, Math.round(Math.log2(this.chunkCells)) - 3);
    const CHUNK_CELLS = this.chunkCells;

    for (let cz = 0; cz < perSide; cz++) {
      for (let cx = 0; cx < perSide; cx++) {
        const i0 = cx * CHUNK_CELLS;
        const j0 = cz * CHUNK_CELLS;
        const centerX = field.coord(i0 + CHUNK_CELLS / 2);
        const centerZ = field.coord(j0 + CHUNK_CELLS / 2);
        const chunk: Chunk = {
          mesh: new Mesh(new BufferGeometry(), this.material),
          i0,
          j0,
          center: new Vector3(centerX, field.heightAt(centerX, centerZ), centerZ),
          radius: (this.chunkWorldSize / 2) * Math.SQRT2,
          lod: -1,
          geometries: [],
        };
        chunk.mesh.receiveShadow = true;
        chunk.mesh.matrixAutoUpdate = false;
        this.setLod(chunk, this.maxLod);
        this.group.add(chunk.mesh);
        this.chunks.push(chunk);
      }
    }
  }

  get chunkCount(): number {
    return this.chunks.length;
  }

  /** Pick each chunk's detail level from its distance to the camera. */
  update(cameraPosition: Vector3): void {
    let builds = 0;
    for (const chunk of this.chunks) {
      const dist = Math.max(0, cameraPosition.distanceTo(chunk.center) - chunk.radius);
      const wanted = Math.min(this.maxLod, Math.max(0, Math.floor(Math.log2(1 + dist / (this.chunkWorldSize * 1.2)))));
      if (wanted === chunk.lod) continue;
      if (!chunk.geometries[wanted]) {
        if (builds >= BUILDS_PER_FRAME) continue;
        builds++;
      }
      this.setLod(chunk, wanted);
    }
  }

  dispose(): void {
    for (const chunk of this.chunks) for (const g of chunk.geometries) g?.dispose();
    this.material.dispose();
  }

  private setLod(chunk: Chunk, lod: number): void {
    let geometry = chunk.geometries[lod];
    if (!geometry) {
      geometry = this.buildGeometry(chunk, lod);
      chunk.geometries[lod] = geometry;
    }
    chunk.mesh.geometry = geometry;
    chunk.lod = lod;
  }

  private buildGeometry(chunk: Chunk, lod: number): BufferGeometry {
    const field = this.field;
    const CHUNK_CELLS = this.chunkCells;
    const stride = 1 << lod;
    const n = CHUNK_CELLS / stride; // quads per side
    const side = n + 1; // vertices per side
    const gridVerts = side * side;
    const skirtVerts = 4 * side;
    const total = gridVerts + skirtVerts;

    const positions = new Float32Array(total * 3);
    const normals = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const normal = this.scratchNormal;
    const color = this.scratchColor;

    const write = (v: number, ix: number, iz: number, drop: number) => {
      const x = field.coord(ix);
      const z = field.coord(iz);
      const y = field.at(ix, iz);
      field.normalAtVertex(ix, iz, normal);
      this.colorAt(x, y, z, normal, color);
      positions[v * 3] = x;
      positions[v * 3 + 1] = y - drop;
      positions[v * 3 + 2] = z;
      normals[v * 3] = normal.x;
      normals[v * 3 + 1] = normal.y;
      normals[v * 3 + 2] = normal.z;
      colors[v * 3] = color.r;
      colors[v * 3 + 1] = color.g;
      colors[v * 3 + 2] = color.b;
    };

    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        write(r * side + c, chunk.i0 + c * stride, chunk.j0 + r * stride, 0);
      }
    }

    // Skirts: copies of the edge vertices, dropped below the surface. On the outer
    // edge of the map they drop much further, down past the surrounding horizon.
    const innerDrop = field.cellSize * stride * 3 + 4;
    const last = field.cells - CHUNK_CELLS;
    const edgeDrop = [chunk.j0 === 0, chunk.j0 === last, chunk.i0 === 0, chunk.i0 === last].map((outer) =>
      outer ? 400 : innerDrop,
    );
    const edges: [number, number][][] = [[], [], [], []]; // [grid index, skirt index] per edge
    let s = gridVerts;
    for (let k = 0; k < side; k++) {
      const edgeCells: [number, number][] = [
        [k, 0], // north row
        [k, n], // south row
        [0, k], // west column
        [n, k], // east column
      ];
      edgeCells.forEach(([c, r], e) => {
        write(s, chunk.i0 + c * stride, chunk.j0 + r * stride, edgeDrop[e]!);
        edges[e]!.push([r * side + c, s]);
        s++;
      });
    }

    const indexCount = n * n * 6 + 4 * n * 6;
    const IndexArray = total > 65535 ? Uint32Array : Uint16Array;
    const indices = new IndexArray(indexCount);
    let p = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const a = r * side + c;
        const b = a + 1;
        const d = a + side;
        const e = d + 1;
        indices[p++] = a;
        indices[p++] = d;
        indices[p++] = b;
        indices[p++] = b;
        indices[p++] = d;
        indices[p++] = e;
      }
    }
    for (const edge of edges) {
      for (let k = 0; k < n; k++) {
        const [g0, s0] = edge[k]!;
        const [g1, s1] = edge[k + 1]!;
        indices[p++] = g0;
        indices[p++] = s0;
        indices[p++] = g1;
        indices[p++] = g1;
        indices[p++] = s0;
        indices[p++] = s1;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new BufferAttribute(normals, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}
