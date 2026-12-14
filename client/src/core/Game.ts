import { getPlayerName, getServerUrl } from '../net/config';
import { NetClient } from '../net/NetClient';
import { DebugOverlay } from '../ui/DebugOverlay';
import { StoneAgeMap } from '../world/StoneAgeMap';
import { createComponentStores, type Components } from './components';
import { DebugCameraController } from './DebugCameraController';
import { World, type System } from './ecs';
import { GameLoop } from './GameLoop';
import { GameState } from './GameState';
import { Input } from './Input';
import { RenderContext } from './RenderContext';

/** Simulation steps per second. 30 is plenty for an RTS and keeps CPU cost down. */
const SIM_RATE = 30;
/** Map seed. In multiplayer the server will choose this so every player sees the same world. */
const MAP_SEED = 20261214;

/**
 * Top-level game object: wires together rendering, input, the ECS world,
 * shared game state, the map, networking and the main loop.
 */
export class Game {
  readonly render: RenderContext;
  readonly input: Input;
  readonly world = new World();
  readonly components: Components;
  readonly state = new GameState();
  readonly map: StoneAgeMap;
  readonly net: NetClient;
  readonly loop: GameLoop;

  /** Simulation systems, run in order every fixed step. Later milestones add villagers, gathering, combat... */
  readonly systems: System[] = [];

  private readonly camera: DebugCameraController;
  private readonly overlay: DebugOverlay;

  constructor(canvas: HTMLCanvasElement) {
    this.render = new RenderContext(canvas);
    this.input = new Input(canvas);
    this.components = createComponentStores(this.world);

    this.map = new StoneAgeMap({ seed: MAP_SEED });
    this.map.build(this.render.scene, this.world, this.components, this.state);

    this.camera = new DebugCameraController(this.render.camera, canvas, this.map.terrain, this.map.villageCenter);
    this.net = new NetClient(getServerUrl(), getPlayerName());
    this.overlay = new DebugOverlay(this.state, this.world, this.net);

    this.loop = new GameLoop(
      {
        update: (dt) => this.update(dt),
        render: (alpha, frameDt) => this.frame(alpha, frameDt),
      },
      SIM_RATE,
    );
  }

  start(): void {
    if (this.net.url) this.net.connect();
    this.loop.start();
  }

  /** One fixed simulation step. */
  private update(dt: number): void {
    this.state.tick++;
    this.state.elapsed += dt;
    for (const system of this.systems) system(this.world, dt);
  }

  /** One rendered frame: per-frame input, camera, then draw. */
  private frame(_alpha: number, _frameDt: number): void {
    this.overlay.begin();

    if (this.input.wasPressed('Backquote')) this.overlay.toggle();
    this.camera.update();
    this.render.render();

    this.overlay.end();
    this.input.endFrame();
  }
}
