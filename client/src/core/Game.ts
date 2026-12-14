import { Raycaster, Vector2, Vector3, type Object3D } from 'three';
import {
  BUILDING_DEFS,
  RESOURCE_INFO,
  RESOURCE_TYPES,
  getEmpire,
  getMapSize,
  type MatchSettings,
} from '@empire/shared';
import { GRAPHICS_PROFILES, type Settings } from '../app/settings';
import type { NetClient } from '../net/NetClient';
import { FirstPersonController } from '../player/FirstPersonController';
import { LeaderModel } from '../player/LeaderModel';
import { DebugOverlay } from '../ui/DebugOverlay';
import { RegionUI } from '../ui/RegionUI';
import { TestUnits, type UnitGroup } from '../units/TestUnits';
import { worldTime } from '../world/fogOfWar';
import { GlobalWorld } from '../world/GlobalWorld';
import type { Region, WorldPlayer } from '../world/Region';
import type { ProgressFn } from '../world/regionGen';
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
/** Fog of war is recomputed this often (seconds). */
const FOG_INTERVAL = 0.25;
/** Vision radius of buildings, units and scouting parties (m). */
const VISION = { building: 170, unit: 28, scout: 260, leader: 90 };
const RIVAL_COLOR = '#29a3d6';

/**
 * One match: the global world, the ECS, shared game state, camera and main loop.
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
  private readonly regionUI: RegionUI;
  private readonly units: TestUnits | null;
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private drawDistance: number;
  private paused = false;
  private settings: Settings;
  /** The player's leader: always in the world; you can see through their eyes (F). */
  private leader: LeaderModel;
  private readonly walker: FirstPersonController;
  private firstPerson = false;
  private readonly fpHint = document.createElement('div');
  private readonly crosshair = document.createElement('div');
  private traveling = false;
  private fogTimer = 0;
  private panelTimer = 0;

  private constructor(
    readonly config: GameConfig,
    readonly world: GlobalWorld,
    private readonly render: RenderContext,
    private readonly input: Input,
    private readonly net: NetClient | null,
    settings: Settings,
  ) {
    this.components = createComponentStores(this.ecs);
    this.drawDistance = GRAPHICS_PROFILES[settings.graphics].drawDistance;

    // Buildings become entities as regions load; local housing sets the population cap.
    for (const r of world.regions) if (r.full) this.registerBuildings(r);
    world.onRegionLoaded = (r) => this.registerBuildings(r);

    const maxZoom = Math.min(world.regionSize * 0.9, 5000);
    this.camera = new DebugCameraController(render.camera, render.canvas, (x, z) => world.heightAt(x, z), world.landmark(world.home), maxZoom);
    this.camera.setBounds(world.focusBounds());

    this.units = config.testUnits > 0 ? this.createTestUnits(config.testUnits) : null;

    // The leader stands by the fire in the home village.
    this.settings = settings;
    this.walker = new FirstPersonController(world);
    const home = world.landmark(world.home);
    this.walker.position.set(home.x + 2.6, world.heightAt(home.x + 2.6, home.z + 3.2), home.z + 3.2);
    this.walker.yaw = Math.PI * 0.8;
    this.leader = this.createLeader();
    this.fpHint.className = 'fp-hint';
    this.fpHint.textContent = 'Click to look around · WASD move · Shift run · Space jump · F overhead view';
    this.fpHint.hidden = true;
    this.crosshair.className = 'crosshair';
    this.crosshair.hidden = true;
    render.canvas.addEventListener('click', this.onCanvasClick);

    this.regionUI = new RegionUI(world, config.localSlot, (index) => void this.travelTo(index));
    document.querySelector('.region-ui')?.append(this.fpHint, this.crosshair);
    this.regionUI.refresh(false);
    this.regionUI.setStatus('');
    this.overlay = new DebugOverlay(() => this.debugText(), settings.showDebugPanel);
    this.applySettings(settings);
    this.updateFog();

    this.loop = new GameLoop(
      {
        update: (dt) => this.update(dt),
        render: (alpha, frameDt) => this.frame(alpha, frameDt),
      },
      SIM_RATE,
    );
  }

  /** Generate the home region and build a ready-to-start match. */
  static async create(
    config: GameConfig,
    render: RenderContext,
    input: Input,
    net: NetClient | null,
    settings: Settings,
    progress: ProgressFn,
  ): Promise<Game> {
    const scene = render.resetScene();
    const world = await GlobalWorld.create(
      { settings: config.match, players: config.players, localSlot: config.localSlot },
      progress,
    );
    scene.add(world.root);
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
    if (this.leader && settings.leaderBody !== this.settings.leaderBody) {
      this.settings = settings;
      this.leader.root.removeFromParent();
      this.leader.dispose();
      this.leader = this.createLeader();
      this.leader.setFirstPerson(this.firstPerson);
    }
    this.settings = settings;
    const profile = GRAPHICS_PROFILES[settings.graphics];
    this.render.applyGraphics(profile, settings.fov);
    this.setCameraRange();
    this.drawDistance = profile.drawDistance;
    this.overlay.setVisible(settings.showDebugPanel);
  }

  dispose(): void {
    this.loop.stop();
    this.input.exitPointerLock();
    this.render.canvas.removeEventListener('click', this.onCanvasClick);
    this.fpHint.remove();
    this.crosshair.remove();
    this.leader.dispose();
    this.camera.dispose();
    this.overlay.dispose();
    this.regionUI.dispose();
    this.units?.dispose();
    this.world.dispose();
    this.render.disposeScene();
  }

  /**
   * Move the focus to another region. Neighbours across a gate get a seamless
   * fly-through (the destination is generated in the background on the way);
   * distant regions fade out and in.
   */
  async travelTo(index: number): Promise<void> {
    const world = this.world;
    const from = world.focus;
    const target = world.regions[index];
    if (!target || this.traveling || target === from) return;
    if (this.firstPerson) this.setFirstPerson(false);
    this.traveling = true;
    const name = world.layout.label(target.info);
    this.regionUI.refresh(true);
    this.regionUI.setStatus(`Travelling to ${name}…`);
    this.camera.setBounds(null);

    const load = world.ensureFull(target, (f) => {
      if (f < 1) this.regionUI.setStatus(`Travelling to ${name}… surveying ${Math.round(f * 100)}%`);
    });

    try {
      const gate = from.gates.find((g) => g.to === index);
      const entry = target.gates.find((g) => g.to === from.info.index);
      if (gate && entry) {
        await this.camera.flyTo(from.toWorld(gate.x, gate.z), 1.3);
        await this.camera.flyTo(target.toWorld(entry.x, entry.z), 1.5);
        await load;
        this.shiftWorld(world.setFocus(target));
        world.scout(target, entry.x, entry.z);
        this.placeLeader(target.toWorld(entry.x, entry.z));
        this.updateFog();
        this.regionUI.refresh(true);
        await this.camera.flyTo(world.landmark(target), 1.4);
      } else {
        await this.regionUI.setFade(true);
        await load;
        this.shiftWorld(world.setFocus(target));
        if (!target.full?.start) world.scout(target, 0, 0);
        this.placeLeader(world.landmark(target).add(new Vector3(3, 0, 3)));
        this.updateFog();
        this.camera.jumpTo(world.landmark(target));
        await this.regionUI.setFade(false);
      }
    } catch (err) {
      console.error(err);
      this.regionUI.setStatus(`Could not reach ${name}`);
      await new Promise((r) => setTimeout(r, 1500));
    } finally {
      this.camera.setBounds(world.focusBounds());
      this.traveling = false;
      this.regionUI.setStatus('');
      this.regionUI.refresh(false);
    }
  }

  /** One fixed simulation step. */
  private update(dt: number): void {
    this.state.tick++;
    this.state.elapsed += dt;
    this.units?.step(dt);
    for (const system of this.systems) system(this.ecs, dt);

    this.fogTimer += dt;
    if (this.fogTimer >= FOG_INTERVAL) {
      this.fogTimer = 0;
      this.updateFog();
    }
  }

  /** One rendered frame: per-frame input, camera, then draw. */
  private frame(_alpha: number, frameDt: number): void {
    this.overlay.begin();
    worldTime.value = performance.now() / 1000;

    if (!this.paused) {
      if (this.input.wasPressed('Escape')) this.onPauseRequested?.();
      if (this.input.wasPressed('Backquote')) this.overlay.toggle();
      if (this.input.wasPressed('KeyM')) this.regionUI.togglePanel();
      if (this.input.wasPressed('KeyF') && !this.traveling) this.setFirstPerson(!this.firstPerson);
      if (this.input.click && !this.traveling && !this.firstPerson) this.handleClick(this.input.click.x, this.input.click.y);
    }
    if (this.firstPerson && !this.paused) {
      this.walker.update(frameDt, this.input, this.settings);
      this.walker.applyCamera(this.render.camera, this.leader.eyeHeight);
    } else if (!this.firstPerson) {
      this.camera.update();
    }
    this.leader.root.position.copy(this.walker.position);
    this.leader.root.rotation.y = this.walker.yaw + Math.PI;
    this.leader.update(this.paused ? 0 : frameDt, this.firstPerson ? this.walker.speed : 0);
    const locked = this.input.pointerLocked;
    this.fpHint.hidden = !this.firstPerson || locked || this.paused;
    this.crosshair.hidden = !this.firstPerson || !locked || this.paused;
    this.world.update(this.render.camera, this.drawDistance);
    this.render.follow(this.firstPerson ? this.walker.position : this.camera.focus, this.drawDistance);
    const homeFog = this.world.home.fog;
    this.units?.syncInstances((x, z) => homeFog.isVisible(x, z));
    const canvas = this.render.canvas;
    this.regionUI.update(this.render.camera, canvas.clientWidth, canvas.clientHeight);

    this.panelTimer += frameDt;
    if (this.panelTimer > 2 && !this.traveling) {
      this.panelTimer = 0;
      this.regionUI.refresh(false);
    }

    this.render.render();
    this.overlay.end();
    this.input.endFrame();
  }

  /** Switch between the overhead view and seeing through the leader's eyes. */
  private setFirstPerson(on: boolean): void {
    this.firstPerson = on;
    this.leader.setFirstPerson(on);
    if (on) {
      this.walker.faceLike(this.render.camera);
      this.camera.enabled = false;
    } else {
      this.input.exitPointerLock();
      const p = this.walker.position;
      const back = new Vector3(Math.sin(this.walker.yaw), 0, Math.cos(this.walker.yaw)).multiplyScalar(14);
      this.camera.lookAtFrom(new Vector3(p.x, p.y + 1.5, p.z), new Vector3(p.x + back.x, p.y + 7, p.z + back.z));
      this.camera.enabled = !this.paused;
    }
    this.setCameraRange();
  }

  /** A close near plane in first person (so your hands don't clip), a far one overhead. */
  private setCameraRange(): void {
    const camera = this.render.camera;
    camera.near = this.firstPerson ? 0.05 : 0.5;
    camera.far = this.firstPerson ? 8000 : 20000;
    camera.updateProjectionMatrix();
  }

  private onCanvasClick = (): void => {
    if (this.firstPerson && !this.paused && !this.input.pointerLocked) this.input.requestPointerLock();
  };

  private placeLeader(at: Vector3): void {
    this.walker.position.set(at.x, this.world.heightAt(at.x, at.z), at.z);
  }

  /** The world re-centred (after crossing the ocean edge): move everything that lives in world space. */
  private shiftWorld(by: Vector3): void {
    this.camera.shift(by);
    this.walker.position.add(by);
  }

  private createLeader(): LeaderModel {
    const local = this.config.players.find((p) => p.slot === this.config.localSlot);
    const leader = new LeaderModel(this.settings.leaderBody, local?.empireId ?? 'roman');
    this.render.scene.add(leader.root);
    return leader;
  }

  /** Clicking a neighbouring region's land travels there. */
  private handleClick(x: number, y: number): void {
    const canvas = this.render.canvas;
    this.ndc.set((x / canvas.clientWidth) * 2 - 1, -(y / canvas.clientHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.render.camera);
    const targets: Object3D[] = this.world.root.children.filter((c) => c.name.startsWith('lowres:'));
    const hit = this.raycaster.intersectObjects(targets, true)[0];
    if (!hit) return;
    const region = this.world.regionAt(hit.point.x, hit.point.z);
    if (region && region !== this.world.focus) void this.travelTo(region.info.index);
  }

  /** Recompute what the local player can see in every region where they have eyes. */
  private updateFog(): void {
    const local = this.config.localSlot;
    for (const region of this.world.regions) {
      const ownBuildings = region.full?.buildings.filter((b) => b.owner === local) ?? [];
      const isHome = region === this.world.home;
      const isFocus = region === this.world.focus;
      if (!isHome && !isFocus && ownBuildings.length === 0 && region.scoutPoints.length === 0) continue;
      const fog = region.fog;
      fog.beginVision();
      for (const b of ownBuildings) fog.reveal(b.position.x, b.position.z, VISION.building);
      for (const [sx, sz] of region.scoutPoints) fog.reveal(sx, sz, VISION.scout);
      if (isHome) this.units?.forEachOwn((ux, uz) => fog.reveal(ux, uz, VISION.unit));
      if (isFocus) fog.reveal(this.walker.position.x - region.offset.x, this.walker.position.z - region.offset.z, VISION.leader);
      fog.commit();
    }
  }

  private registerBuildings(region: Region): void {
    for (const b of region.full?.buildings ?? []) {
      const entity = this.ecs.createEntity();
      this.components.transform.set(entity, { position: b.position, rotationY: b.rotationY, scale: 1 });
      this.components.building.set(entity, { type: b.type, owner: b.owner });
      if (b.owner === this.config.localSlot) this.state.housingCapacity += BUILDING_DEFS[b.type].housing;
    }
    this.state.emitChange();
  }

  private createTestUnits(count: number): TestUnits | null {
    const home = this.world.home.full;
    if (!home) return null;
    // Groups of ~400 people spread over the home region: half yours, half a rival's.
    const local = this.config.players.find((p) => p.slot === this.config.localSlot);
    const field = home.field;
    const water = this.world.home.terrain.gen.waterLevel;
    const groupCount = Math.max(2, Math.round(count / 400));
    const groups: UnitGroup[] = [];
    for (let g = 0; g < groupCount; g++) {
      const r = Math.sqrt((g + 0.5) / groupCount) * field.half * 0.8;
      const a = g * 2.39996;
      let x = Math.cos(a) * r;
      let z = Math.sin(a) * r;
      if (field.heightAt(x, z) < water + 1 && home.start) {
        x = home.start.x;
        z = home.start.z;
      }
      const own = g % 2 === 0;
      groups.push({ x, z, own, color: own ? (local?.color ?? '#e4572e') : RIVAL_COLOR });
    }
    const units = new TestUnits(field, water, groups, count, this.config.match.seed);
    home.group.add(units.mesh); // local coordinates of the home region
    return units;
  }

  private debugText(): string {
    const s = this.state;
    const cfg = this.config;
    const world = this.world;
    const focus = world.focus;
    const local = cfg.players.find((p) => p.slot === cfg.localSlot);
    const info = this.render.renderer.info.render;
    const size = getMapSize(cfg.match.mapSize);
    const res = focus.full?.resources.countByType;
    const lines = [cfg.title, local ? getEmpire(local.empireId).name : '', ''];
    for (const type of RESOURCE_TYPES) {
      const r = RESOURCE_INFO[type];
      lines.push(`${r.label.padEnd(9)} ${String(Math.floor(s.resources[type])).padStart(6)}`);
    }
    lines.push(`${'Pop'.padEnd(9)} ${String(s.population).padStart(6)} / ${s.housingCapacity}`);
    lines.push('');
    const km = (m: number) => `${m / 1000}`;
    const L = world.layout;
    lines.push(`world     ${L.cols}×${L.rows} regions · ${km(L.cols * L.regionSize)} × ${km(L.rows * L.regionSize)} km`);
    lines.push(`region    ${world.layout.label(focus.info)} (${km(size.meters)} km)`);
    lines.push(`explored  ${Math.round(focus.fog.exploredFraction * 100)}% · loaded ${world.loadedRegionCount} regions`);
    if (res) lines.push(`objects   ${(res.wood + res.stone + res.food).toLocaleString()} (${res.wood.toLocaleString()} trees)`);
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
    lines.push(this.firstPerson ? 'first person · F: overhead view' : 'drag: rotate · right-drag: pan · scroll: zoom');
    lines.push('F: leader view · click a gate: travel · M: map');
    lines.push('esc: menu · `: panel');
    return lines.join('\n');
  }
}
