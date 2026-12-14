import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import type { GraphicsProfile } from '../app/settings';

const SKY_COLOR = 0x9cc3e0;
const SUN_DIRECTION = new Vector3(0.55, 0.85, 0.38).normalize();
/** Half-width of the area around the camera's focus that gets shadows (m). */
const SHADOW_EXTENT = 190;

/**
 * Owns the three.js renderer, the scene, the main camera and global lighting.
 * One renderer is shared by every match (WebGL contexts are limited), and each
 * match gets a fresh scene.
 */
export class RenderContext {
  readonly renderer: WebGLRenderer;
  scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly sun: DirectionalLight;
  readonly hemi: HemisphereLight;
  private readonly fog = new Fog(SKY_COLOR, 400, 2000);

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;

    this.camera = new PerspectiveCamera(55, 1, 0.5, 20000);
    this.hemi = new HemisphereLight(0xdcefff, 0x4d5a2c, 1.4);
    this.sun = new DirectionalLight(0xfff0d4, 2.4);
    this.sun.castShadow = true;
    const s = this.sun.shadow.camera;
    s.left = -SHADOW_EXTENT;
    s.right = SHADOW_EXTENT;
    s.top = SHADOW_EXTENT;
    s.bottom = -SHADOW_EXTENT;
    s.near = 1;
    s.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.06;

    this.resetScene();
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  /** Start a fresh, empty scene with sky, fog and lights (e.g. for a new match). */
  resetScene(): Scene {
    this.scene = new Scene();
    this.scene.background = new Color(SKY_COLOR);
    this.scene.fog = this.fog;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    return this.scene;
  }

  applyGraphics(profile: GraphicsProfile, fov: number): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxPixelRatio));
    this.renderer.shadowMap.enabled = profile.shadows;
    this.sun.castShadow = profile.shadows;
    if (this.sun.shadow.mapSize.x !== profile.shadowMapSize) {
      this.sun.shadow.mapSize.set(profile.shadowMapSize, profile.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.camera.fov = fov;
    this.resize();
  }

  /**
   * Keep the sun's shadow area centred on what the camera looks at, and push the
   * fog back as the camera zooms out so the whole map stays visible from above.
   */
  follow(focus: Vector3, drawDistance: number): void {
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN_DIRECTION, 450);
    const height = Math.max(0, this.camera.position.distanceTo(focus));
    this.fog.near = height + drawDistance * 0.6;
    this.fog.far = height + drawDistance * 3.2;
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  /** Free GPU memory held by everything in the current scene. */
  disposeScene(): void {
    this.scene.traverse((obj) => {
      const mesh = obj as { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] };
      mesh.geometry?.dispose();
      const m = mesh.material;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
    this.scene.clear();
    this.renderer.renderLists.dispose();
  }

  private resize = (): void => {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  };
}
