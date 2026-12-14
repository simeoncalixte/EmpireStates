import {
  Color,
  DataTexture,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  RedFormat,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  UnsignedByteType,
  Vector3,
  type BufferGeometry,
} from 'three';
import { worldTime, type FogUniforms } from './fogOfWar';

/**
 * Water: rolling swell (Gerstner waves) on open sea and gentler waves on lakes,
 * fine animated ripples, sky reflection that strengthens at grazing angles
 * (Fresnel), a sun glint, colour by depth (clear turquoise shallows to deep
 * blue), and foam where water meets the shore. Fog of war applies as on land.
 *
 * Each region's water knows how deep it is everywhere from a small depth
 * texture made from the terrain, so shallows, foam and wave size follow the
 * real shoreline.
 */

/** Where the sun is (must match the scene's sun light). */
export const SUN_DIRECTION = new Vector3(0.55, 0.85, 0.38).normalize();

const MAX_DEPTH = 40;

/** Encode water depth (m) per texel; sqrt encoding keeps precision near the shore. */
export function createDepthTexture(heightAt: (lx: number, lz: number) => number, size: number, res: number, waterLevel: number): DataTexture {
  const data = new Uint8Array(res * res);
  const step = size / (res - 1);
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const depth = Math.max(0, waterLevel - heightAt(-size / 2 + i * step, -size / 2 + j * step));
      data[j * res + i] = Math.round(Math.sqrt(Math.min(1, depth / MAX_DEPTH)) * 255);
    }
  }
  const t = new DataTexture(data, res, res, RedFormat, UnsignedByteType);
  t.magFilter = LinearFilter;
  t.minFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const geometries = new Map<string, BufferGeometry>();
function waterGeometry(size: number, segments: number): BufferGeometry {
  const key = `${size}:${segments}`;
  let g = geometries.get(key);
  if (!g) {
    g = new PlaneGeometry(size, size, segments, segments).rotateX(-Math.PI / 2);
    geometries.set(key, g);
  }
  return g;
}

export interface WaterOptions {
  size: number;
  /** Grid resolution of the surface (more = smoother swell). */
  segments: number;
  /** 1 for open sea, lower for lakes. */
  waveScale: number;
  depth: DataTexture;
  fog: FogUniforms;
  level: number;
}

export function createWater(o: WaterOptions): Mesh<BufferGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        uDeep: { value: new Color(0x0b3450) },
        uShallow: { value: new Color(0x2f9c98) },
        uSkyHorizon: { value: new Color(0xb4d2e8) },
        uSkyZenith: { value: new Color(0x4f86c6) },
        uSunColor: { value: new Color(0xfff1d6) },
        uSunDir: { value: SUN_DIRECTION.clone() },
        uWaveScale: { value: o.waveScale },
        uRegionSize: { value: o.size },
        uFogOn: { value: 0 },
      },
    ]),
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    fog: true,
  });
  // Shared (not copied) uniforms: time, depth and the region's fog of war.
  material.uniforms.uTime = worldTime;
  material.uniforms.uDepthTex = { value: o.depth };
  material.uniforms.uFogTex = o.fog.uFogTex;
  material.uniforms.uFogOrigin = o.fog.uFogOrigin;
  material.uniforms.uFogSize = o.fog.uFogSize;
  material.uniforms.uFogOn = o.fog.uFogOn;

  const mesh = new Mesh(waterGeometry(o.size, o.segments), material);
  mesh.position.y = o.level;
  mesh.name = 'water';
  mesh.renderOrder = 1;
  return mesh;
}

const NOISE = /* glsl */ `
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
float vnoise( vec2 p ) {
  vec2 i = floor( p ); vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash12( i ), hash12( i + vec2( 1.0, 0.0 ) ), u.x ),
              mix( hash12( i + vec2( 0.0, 1.0 ) ), hash12( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;

const VERTEX = /* glsl */ `
#include <fog_pars_vertex>
uniform float uTime;
uniform float uWaveScale;
uniform float uRegionSize;
uniform vec2 uFogOrigin;
uniform sampler2D uDepthTex;
varying vec3 vWorld;
varying vec3 vNormal2;
varying vec2 vRegionUv;
varying float vDepth;
varying float vCrest;

const float PI = 3.14159265;

// One Gerstner wave: moves the surface in circles, giving sharp crests and broad troughs.
vec3 gerstner( vec4 wave, vec2 p, float scale, inout vec3 tangent, inout vec3 binormal ) {
  float steep = wave.z * scale;
  float k = 2.0 * PI / wave.w;
  float c = sqrt( 9.8 / k );
  vec2 d = normalize( wave.xy );
  float f = k * ( dot( d, p ) - c * uTime );
  float a = steep / k;
  tangent += vec3( -d.x * d.x * steep * sin( f ), d.x * steep * cos( f ), -d.x * d.y * steep * sin( f ) );
  binormal += vec3( -d.x * d.y * steep * sin( f ), d.y * steep * cos( f ), -d.y * d.y * steep * sin( f ) );
  return vec3( d.x * a * cos( f ), a * sin( f ), d.y * a * cos( f ) );
}

void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vec2 uv = ( world.xz - uFogOrigin ) / uRegionSize;
  float enc = texture2D( uDepthTex, clamp( uv, 0.0, 1.0 ) ).r;
  float depth = enc * enc * ${MAX_DEPTH.toFixed(1)};
  // Waves grow with depth and die down in the shallows.
  float scale = uWaveScale * smoothstep( 0.3, 9.0, depth );

  vec3 tangent = vec3( 1.0, 0.0, 0.0 );
  vec3 binormal = vec3( 0.0, 0.0, 1.0 );
  vec3 offset = vec3( 0.0 );
  offset += gerstner( vec4( 1.0, 0.35, 0.16, 64.0 ), world.xz, scale, tangent, binormal );
  offset += gerstner( vec4( 0.55, 1.0, 0.13, 37.0 ), world.xz, scale, tangent, binormal );
  offset += gerstner( vec4( -0.45, 0.8, 0.1, 23.0 ), world.xz, scale, tangent, binormal );
  world.xyz += offset;

  vNormal2 = normalize( cross( binormal, tangent ) );
  vWorld = world.xyz;
  vRegionUv = uv;
  vDepth = depth;
  vCrest = offset.y / max( 0.05, 2.4 * uWaveScale );
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyZenith;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uWaveScale;
uniform sampler2D uFogTex;
uniform vec2 uFogOrigin;
uniform float uFogSize;
uniform float uFogOn;
varying vec3 vWorld;
varying vec3 vNormal2;
varying vec2 vRegionUv;
varying float vDepth;
varying float vCrest;
${NOISE}

// Slopes of many small ripples travelling in different directions.
vec2 ripples( vec2 p, float t ) {
  vec2 g = vec2( 0.0 );
  float amp = 0.11;
  float freq = 0.45;
  for ( int i = 0; i < 7; i++ ) {
    float fi = float( i );
    float ang = fi * 2.39996 + 0.6;
    vec2 d = vec2( cos( ang ), sin( ang ) );
    float speed = sqrt( 9.8 / freq ) * 0.9;
    g += d * cos( dot( d, p ) * freq - t * speed * freq ) * amp * freq;
    freq *= 1.62;
    amp *= 0.62;
  }
  // Break up the regular pattern.
  float e = 0.35;
  float n0 = vnoise( p * 0.9 + t * 0.35 );
  g += vec2( vnoise( p * 0.9 + vec2( e, 0.0 ) + t * 0.35 ) - n0, vnoise( p * 0.9 + vec2( 0.0, e ) + t * 0.35 ) - n0 ) * 0.9;
  return g;
}

void main() {
  vec3 view = normalize( cameraPosition - vWorld );
  float dist = length( cameraPosition - vWorld );
  // Ripples fade with distance so far water doesn't shimmer.
  float rippleStrength = mix( 1.0, 0.25, smoothstep( 80.0, 900.0, dist ) ) * mix( 0.6, 1.0, uWaveScale );
  vec2 slope = ripples( vWorld.xz, uTime ) * rippleStrength;
  vec3 n = normalize( vNormal2 + vec3( -slope.x, 0.0, -slope.y ) );

  float facing = max( dot( n, view ), 0.0 );
  float fresnel = 0.02 + 0.98 * pow( 1.0 - facing, 5.0 );
  vec3 r = reflect( -view, n );
  vec3 sky = mix( uSkyHorizon, uSkyZenith, smoothstep( 0.0, 0.55, r.y ) );

  float deep = smoothstep( 0.0, 16.0, vDepth );
  vec3 body = mix( uShallow, uDeep, deep );
  body *= 0.6 + 0.4 * max( dot( n, uSunDir ), 0.0 );
  vec3 color = mix( body, sky, fresnel );

  float sunDot = max( dot( r, uSunDir ), 0.0 );
  color += uSunColor * ( pow( sunDot, 900.0 ) * 7.0 + pow( sunDot, 90.0 ) * 0.35 );

  // Foam along the shore and on big wave crests.
  float shore = 1.0 - smoothstep( 0.0, 1.1, vDepth );
  float foamPattern = vnoise( vWorld.xz * 0.45 + vec2( uTime * 0.3, -uTime * 0.2 ) ) * vnoise( vWorld.xz * 1.6 - uTime * 0.25 );
  float foam = clamp( shore * ( 0.55 + foamPattern * 1.4 ), 0.0, 1.0 );
  foam = max( foam, smoothstep( 0.8, 1.15, vCrest ) * smoothstep( 0.25, 0.6, foamPattern ) * 0.8 * uWaveScale );
  color = mix( color, vec3( 0.92, 0.96, 0.97 ), clamp( foam, 0.0, 1.0 ) * 0.85 );

  // See through clear shallows; open water is opaque.
  float alpha = mix( 0.5, 0.97, smoothstep( 0.0, 4.5, vDepth ) );
  alpha = max( alpha, fresnel );
  alpha = max( alpha, foam * 0.9 );
  // Fade the very edge so the shoreline isn't a hard line.
  alpha *= smoothstep( 0.0, 0.12, vDepth );

  if ( uFogOn > 0.5 ) {
    float fow = texture2D( uFogTex, clamp( ( vWorld.xz - uFogOrigin ) / uFogSize, 0.0, 1.0 ) ).r;
    float seen = smoothstep( 0.0, 0.43, fow );
    float lit = smoothstep( 0.43, 1.0, fow );
    vec3 grey = vec3( dot( color, vec3( 0.299, 0.587, 0.114 ) ) );
    vec3 explored = mix( grey, color, 0.5 ) * 0.7;
    vec3 unexplored = mix( grey, color, 0.3 ) * 0.4;
    color = mix( mix( unexplored, explored, seen ), color, lit );
  }

  gl_FragColor = vec4( color, alpha );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;
