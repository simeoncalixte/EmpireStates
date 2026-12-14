import {
  DataTexture,
  LinearFilter,
  RedFormat,
  UnsignedByteType,
  Vector2,
  type Material,
  type IUniform,
  type Texture,
} from 'three';

/** Fog cells are this many metres wide. */
export const FOG_CELL = 16;

const UNEXPLORED = 0;
const EXPLORED = 110;
const VISIBLE = 255;

/**
 * Fog of war for one region.
 * - Unexplored: never seen; drawn dark.
 * - Explored: seen before; terrain shown dimmed, enemy units hidden.
 * - Visible: currently seen by one of your buildings or units.
 *
 * Coordinates are the region's local coordinates (0,0 = region centre).
 */
export class FogGrid {
  readonly res: number;
  readonly texture: DataTexture;
  private readonly explored: Uint8Array;
  private readonly visible: Uint8Array;
  private readonly data: Uint8Array;
  private readonly half: number;
  private exploredCells = 0;

  constructor(readonly size: number) {
    this.res = Math.ceil(size / FOG_CELL);
    this.half = size / 2;
    const n = this.res * this.res;
    this.explored = new Uint8Array(n);
    this.visible = new Uint8Array(n);
    this.data = new Uint8Array(n);
    this.texture = new DataTexture(this.data, this.res, this.res, RedFormat, UnsignedByteType);
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** Share of the region explored so far (0..1). */
  get exploredFraction(): number {
    return this.exploredCells / (this.res * this.res);
  }

  /** Start a vision pass: everything currently visible becomes merely explored. */
  beginVision(): void {
    this.visible.fill(0);
  }

  /** Mark a circle as visible (and explored). */
  reveal(x: number, z: number, radius: number): void {
    const res = this.res;
    const cx = (x + this.half) / FOG_CELL;
    const cz = (z + this.half) / FOG_CELL;
    const r = radius / FOG_CELL;
    const i0 = Math.max(0, Math.floor(cx - r));
    const i1 = Math.min(res - 1, Math.ceil(cx + r));
    const j0 = Math.max(0, Math.floor(cz - r));
    const j1 = Math.min(res - 1, Math.ceil(cz + r));
    const r2 = r * r;
    for (let j = j0; j <= j1; j++) {
      const dz = j + 0.5 - cz;
      for (let i = i0; i <= i1; i++) {
        const dx = i + 0.5 - cx;
        if (dx * dx + dz * dz > r2) continue;
        const k = j * res + i;
        this.visible[k] = 1;
        if (!this.explored[k]) {
          this.explored[k] = 1;
          this.exploredCells++;
        }
      }
    }
  }

  /** Mark a circle as explored without making it currently visible. */
  explore(x: number, z: number, radius: number): void {
    this.reveal(x, z, radius);
  }

  /** Upload the current state to the GPU. */
  commit(): void {
    for (let k = 0; k < this.data.length; k++) {
      this.data[k] = this.visible[k] ? VISIBLE : this.explored[k] ? EXPLORED : UNEXPLORED;
    }
    this.texture.needsUpdate = true;
  }

  isVisible(x: number, z: number): boolean {
    const k = this.cellIndex(x, z);
    return k >= 0 && this.visible[k] === 1;
  }

  dispose(): void {
    this.texture.dispose();
  }

  private cellIndex(x: number, z: number): number {
    const i = Math.floor((x + this.half) / FOG_CELL);
    const j = Math.floor((z + this.half) / FOG_CELL);
    if (i < 0 || j < 0 || i >= this.res || j >= this.res) return -1;
    return j * this.res + i;
  }
}

export interface FogUniforms {
  uFogTex: IUniform<Texture | null>;
  /** World position of the region's north-west corner. */
  uFogOrigin: IUniform<Vector2>;
  uFogSize: IUniform<number>;
  /** 0 = fog of war off, 1 = on. */
  uFogOn: IUniform<number>;
}

/** Seconds since start, shared by every animated material (wind, water). */
export const worldTime: IUniform<number> = { value: 0 };

/** Fog uniforms shared by all prop materials, pointed at the focused region. */
export const sharedPropFog: FogUniforms = createFogUniforms();

export function createFogUniforms(): FogUniforms {
  return {
    uFogTex: { value: null },
    uFogOrigin: { value: new Vector2() },
    uFogSize: { value: 1 },
    uFogOn: { value: 0 },
  };
}

/** Point a set of fog uniforms at a region's fog grid. */
export function bindFog(uniforms: FogUniforms, fog: FogGrid, cx: number, cz: number): void {
  uniforms.uFogTex.value = fog.texture;
  uniforms.uFogOrigin.value.set(cx - fog.size / 2, cz - fog.size / 2);
  uniforms.uFogSize.value = fog.res * FOG_CELL;
  uniforms.uFogOn.value = 1;
}

const NOISE_GLSL = `
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float vnoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash12( i ), hash12( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( hash12( i + vec2( 0.0, 1.0 ) ), hash12( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;

/**
 * Patch a standard three.js material so it darkens unexplored ground and dims
 * explored-but-unseen ground, by sampling the fog texture at each pixel's world position.
 */
export function applyFogOfWar(
  material: Material,
  uniforms: FogUniforms,
  options: { groundDetail?: boolean; wind?: boolean } = {},
): void {
  const detail = options.groundDetail === true;
  const wind = options.wind === true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uTime = worldTime;
    let vertex = shader.vertexShader;
    if (wind) {
      // Whole trees lean with gusts (more toward the top); leaves flutter.
      vertex = vertex.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          vec3 ip = vec3( 0.0 );
          #ifdef USE_INSTANCING
            ip = instanceMatrix[ 3 ].xyz;
          #endif
          float lift = max( 0.0, position.y - 1.5 );
          float gust = sin( uTime * 1.1 + ip.x * 0.045 + ip.z * 0.06 ) * 0.022 + sin( uTime * 2.3 + ip.x * 0.11 ) * 0.01;
          transformed.x += gust * lift;
          transformed.z += gust * 0.6 * lift;
          transformed += normal * sin( uTime * 6.5 + position.x * 3.7 + position.z * 2.9 + ip.x ) * 0.035;
        }`,
      );
    }
    shader.vertexShader =
      'uniform vec2 uFogOrigin;\nuniform float uFogSize;\nuniform float uTime;\nvarying vec2 vFowUv;\nvarying vec2 vWorldXZ;\n' +
      vertex.replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 fowWorld = vec4( transformed, 1.0 );
          #ifdef USE_INSTANCING
            fowWorld = instanceMatrix * fowWorld;
          #endif
          fowWorld = modelMatrix * fowWorld;
          vFowUv = ( fowWorld.xz - uFogOrigin ) / uFogSize;
          vWorldXZ = fowWorld.xz;
        }`,
      );
    let fragment = shader.fragmentShader;
    if (detail) {
      // Ground detail: break up flat vertex colours with fine noise at several scales
      // (patches of lighter and darker grass, soil and gravel speckle).
      fragment = fragment.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vWorldXZ;
          float d = vnoise( p * 0.9 ) * 0.5 + vnoise( p * 3.1 ) * 0.3 + vnoise( p * 0.12 ) * 0.6;
          diffuseColor.rgb *= 0.78 + d * 0.3;
        }`,
      );
    }
    shader.fragmentShader =
      'uniform sampler2D uFogTex;\nuniform float uFogOn;\nvarying vec2 vFowUv;\nvarying vec2 vWorldXZ;\n' +
      (detail ? NOISE_GLSL : '') +
      fragment.replace(
        '#include <fog_fragment>',
        `if ( uFogOn > 0.5 ) {
          float fow = texture2D( uFogTex, clamp( vFowUv, 0.0, 1.0 ) ).r;
          float seen = smoothstep( 0.0, 0.43, fow );
          float lit = smoothstep( 0.43, 1.0, fow );
          vec3 c = gl_FragColor.rgb;
          vec3 grey = vec3( dot( c, vec3( 0.299, 0.587, 0.114 ) ) );
          vec3 explored = mix( grey, c, 0.5 ) * 0.7;
          vec3 unexplored = mix( grey, c, 0.3 ) * 0.4;
          gl_FragColor.rgb = mix( mix( unexplored, explored, seen ), c, lit );
        }
        #include <fog_fragment>`,
      );
  };
  material.customProgramCacheKey = () => `fog-of-war${detail ? '+detail' : ''}${wind ? '+wind' : ''}`;
  material.needsUpdate = true;
}
