import {
  BUILDING_DEFS,
  RESOURCE_INFO,
  RESOURCE_TYPES,
  getEmpire,
  getMapSize,
  getMapType,
  type MatchSettings,
} from '@empire/shared';
import { GRAPHICS_PROFILES, type Settings } from '../app/settings';
import type { NetClient } from '../net/NetClient';
import { DebugOverlay } from '../ui/DebugOverlay';
import { TestUnits, type UnitGroup } from '../units/TestUnits';
import { WorldMap, type ProgressFn, type WorldPlayer } from '../world/WorldMap';
import { createComponentStores, type Components } from './components';
import { DebugCameraController } from './DebugCameraController';
import { World, type System } from './ecs';
import { GameLoop } from './GameLoop';
import { GameState } from './GameState';
import type { Input } from './Input';
import type { RenderContext } from './RenderContext';

export type GameMode = 'campaign' | 'freePlay' | 'multiplayer';

export interface GameConfig {
  mode: GameMode;
  /** Shown in the HUD, e.g. the campaign chapter. */
  title: string;
  match: MatchSettings;
  players: WorldPlayer[];
  /** Which player slot this computer controls. */
  localSlot: number;
  /** Stress test: number of wandering test units to spawn. */
  testUnits: number;
}

/** Simulation steps per second. 30 is plenty for an RTS and keeps CPU cost down. */
const SIM_RATE = 30;

/**
 * One match: the generated world, the ECS, shared game state, camera and main loop.
 * Created by the App when a match starts and disposed when the player quits.
 */
export class Game {
  readonly ecs = new World();
  readonly components: Components;
  readonly state = new GameState();
  readonly loop: GameLoop;
  /** Simulation systems, run in order every fixed step. Later milestones add villagers, gathering, combat... */
  readonly systems: System[] = [];

  /** Called when the player presses Escape. */
  onPauseRequested: (() => void) | null = null;

  private readonly camera: DebugCameraController;
  private readonly overlay: DebugOverlay;
  private readonly units: TestUnits | null;
  private drawDistance: number;
  private paused = false;

  private constructor(
    readonly config: GameConfig,
    readonly world: WorldMap,
    private readonly render: RenderContext,
    private readonly input: Input,
    private readonly net: NetClient | null,
    settings: Settings,
  ) {
    this.components = createComponentStores(this.ecs);
    this.drawDistance = GRAPHICS_PROFILES[settings.graphics].drawDistance;

    // Buildings become entities; the local player's housing sets the population cap.
    for (const b of world.buildings) {
      const entity = this.ecs.createEntity();
      this.components.transform.set(entity, { position: b.position, rotationY: b.rotationY, scale: 1 });
      this.components.building.set(entity, { type: b.type, owner: b.owner });
      if (b.owner === config.localSlot) this.state.housingCapacity += BUILDING_DEFS[b.type].housing;
    }

    const home = world.starts[config.localSlot] ?? world.starts[0]!;
    this.camera = new DebugCameraController(render.camera, render.canvas, world.field, home);

    this.units = config.testUnits > 0 ? this.createTestUnits(config.testUnits) : null;
    if (this.units) this.render.scene.add(this.units.mesh);

    this.overlay = new DebugOverlay(() => this.debugText(), settings.showDebugPanel);
    this.applySettings(settings);

    this.loop = new GameLoop(
      {
        update: (dt) => this.update(dt),
        render: (alpha, frameDt) => this.frame(alpha, frameDt),
      },
      SIM_RATE,
    );
  }

  /** Generate the world and build a ready-to-start match. */
  static async create(
    config: GameConfig,
    render: RenderContext,
    input: Input,
    net: NetClient | null,
    settings: Settings,
    progress: ProgressFn,
  ): Promise<Game> {
    const scene = render.resetScene();
    const world = await WorldMap.generate({ settings: config.match, players: config.players }, progress);
    scene.add(world.group);
    return new Game(config, world, render, input, net, settings);
  }

  start(): void {
    this.loop.start();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    // Multiplayer matches keep running; the server is the clock.
    if (this.config.mode !== 'multiplayer') this.loop.setTimeScale(paused ? 0 : 1);
    this.camera.enabled = !paused;
  }

  applySettings(settings: Settings): void {
    const profile = GRAPHICS_PROFILES[settings.graphics];
    this.render.applyGraphics(profile, settings.fov);
    this.drawDistance = profile.drawDistance;
    this.overlay.setVisible(settings.showDebugPanel);
  }

  dispose(): void {
    this.loop.stop();
    this.camera.dispose();
    this.overlay.dispose();
    this.units?.dispose();
    this.world.dispose();
    this.render.disposeScene();
  }

  /** One fixed simulation step. */
  private update(dt: number): void {
    this.state.tick++;
    this.state.elapsed += dt;
    this.units?.step(dt);
    for (const system of this.systems) system(this.ecs, dt);
  }

  /** One rendered frame: per-frame input, camera, then draw. */
  private frame(_alpha: number, _frameDt: number): void {
    this.overlay.begin();

    if (!this.paused) {
      if (this.input.wasPressed('Escape')) this.onPauseRequested?.();
      if (this.input.wasPressed('Backquote')) this.overlay.toggle();
    }
    this.camera.update();
    this.world.update(this.render.camera, this.drawDistance);
    this.render.follow(this.camera.focus, this.drawDistance);
    this.units?.syncInstances();
    this.render.render();

    this.overlay.end();
    this.input.endFrame();
  }

  private createTestUnits(count: number): TestUnits {
    // Groups of ~400 people spread over the land, coloured by player.
    const colors = this.config.players.map((p) => p.color);
    if (colors.length === 0) colors.push('#e4572e');
    const field = this.world.field;
    const groupCount = Math.max(1, Math.round(count / 400));
    const groups: UnitGroup[] = [];
    for (let g = 0; g < groupCount; g++) {
      // Spread groups with a golden-angle spiral; groups that land in water move to a town site.
      const r = Math.sqrt((g + 0.5) / groupCount) * field.half * 0.85;
      const a = g * 2.39996;
      let x = Math.cos(a) * r;
      let z = Math.sin(a) * r;
      if (field.heightAt(x, z) < this.world.waterLevel + 1) {
        const s = this.world.starts[g % this.world.starts.length]!;
        x = s.x;
        z = s.z;
      }
      groups.push({ x, z, color: colors[g % colors.length]! });
    }
    return new TestUnits(field, this.world.waterLevel, groups, count, this.config.match.seed);
  }

  private debugText(): string {
    const s = this.state;
    const cfg = this.config;
    const local = cfg.players.find((p) => p.slot === cfg.localSlot);
    const info = this.render.renderer.info.render;
    const size = getMapSize(cfg.match.mapSize);
    const res = this.world.resources.countByType;
    const lines = [cfg.title, local ? getEmpire(local.empireId).name : '', ''];
    for (const type of RESOURCE_TYPES) {
      const r = RESOURCE_INFO[type];
      lines.push(`${r.label.padEnd(9)} ${String(Math.floor(s.resources[type])).padStart(6)}`);
    }
    lines.push(`${'Pop'.padEnd(9)} ${String(s.population).padStart(6)} / ${s.housingCapacity}`);
    lines.push('');
    lines.push(`map       ${getMapType(cfg.match.mapType).label}, ${size.label}`);
    lines.push(`          ${size.meters / 1000} × ${size.meters / 1000} km · seed ${cfg.match.seed}`);
    lines.push(`objects   ${(res.wood + res.stone + res.food).toLocaleString()}`);
    lines.push(`          ${res.wood.toLocaleString()} trees · ${res.stone.toLocaleString()} rocks`);
    lines.push(`units     ${(this.units?.count ?? 0).toLocaleString()}`);
    lines.push(`draws     ${info.calls} · ${(info.triangles / 1e6).toFixed(2)}M tris`);
    lines.push(`sim tick  ${s.tick}  (${s.elapsed.toFixed(0)}s)`);
    if (cfg.mode === 'multiplayer' && this.net) {
      lines.push('');
      const status = this.net.status === 'connected' ? `online · ${this.net.latencyMs ?? '…'} ms` : this.net.status;
      lines.push(`server    ${status}`);
      for (const p of cfg.players) lines.push(`  ${p.slot === cfg.localSlot ? '▶' : '·'} ${p.name}`);
    }
    lines.push('');
    lines.push('drag: rotate · right-drag: pan');
    lines.push('scroll: zoom · esc: menu · `: panel');
    return lines.join('\n');
  }
}
