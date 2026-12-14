import { Vector3, type PerspectiveCamera } from 'three';
import type { GlobalWorld } from '../world/GlobalWorld';
import { BORDER_LABELS } from '../world/WorldLayout';
import { REGION_TYPE_LABELS, type RegionType } from '../world/mapTypes';
import { esc } from './html';

const TYPE_COLORS: Record<RegionType, string> = {
  continental: '#6f9a45',
  riverValley: '#4f9a6a',
  highlands: '#8a8576',
  archipelago: '#3aa6a0',
  steppe: '#b3a85e',
  coast: '#7fa86a',
  desert: '#d6b16e',
  jungle: '#2f7a3a',
  tundra: '#c9d2d4',
  ocean: '#2c5f8f',
};

const SIDE_ARROW = { north: '↑', south: '↓', east: '→', west: '←' } as const;

/**
 * In-game region UI:
 * - labels floating over each gate of the focused region ("→ D3 · Highlands"),
 * - a world map panel (M to toggle) to see and travel to any region,
 * - a travel status line and a fade for long-distance jumps.
 */
export class RegionUI {
  private readonly root = document.createElement('div');
  private readonly labels = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly fade = document.createElement('div');
  private gateButtons: { el: HTMLButtonElement; world: Vector3 }[] = [];
  private readonly projected = new Vector3();
  private focusIndex = -1;
  private labelsKey = '';
  private panelKey = '';
  private panelOpen = true;

  constructor(
    private readonly world: GlobalWorld,
    private readonly localSlot: number,
    private readonly onTravel: (regionIndex: number) => void,
  ) {
    this.root.className = 'region-ui';
    this.labels.className = 'gate-labels';
    this.panel.className = 'world-map';
    this.status.className = 'travel-status';
    this.fade.className = 'travel-fade';
    this.root.append(this.labels, this.panel, this.status, this.fade);
    document.body.appendChild(this.root);

    const click = (e: Event) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-region]');
      if (el && !el.hasAttribute('disabled')) this.onTravel(Number(el.dataset.region));
    };
    this.labels.addEventListener('click', click);
    this.panel.addEventListener('click', click);
    this.renderPanel();
  }

  togglePanel(): void {
    this.panelOpen = !this.panelOpen;
    this.renderPanel();
  }

  setStatus(text: string): void {
    this.status.textContent = text;
    this.status.hidden = !text;
  }

  /** Fade the screen out (true) or back in (false); resolves when done. */
  setFade(dark: boolean): Promise<void> {
    this.fade.classList.toggle('dark', dark);
    return new Promise((resolve) => setTimeout(resolve, 380));
  }

  /** Update the gate labels and the panel (only rebuilt when something changed). */
  refresh(traveling: boolean): void {
    this.focusIndex = this.world.focus.info.index;
    const layout = this.world.layout;
    const labelsKey = `${this.focusIndex}:${traveling}`;
    if (labelsKey === this.labelsKey) {
      this.renderPanel(traveling);
      return;
    }
    this.labelsKey = labelsKey;
    this.gateButtons = traveling
      ? []
      : this.world.focus.gates.map((gate) => {
          const to = layout.regions[gate.to]!;
          const el = document.createElement('button');
          el.className = `gate-label ${gate.kind}`;
          el.dataset.region = String(gate.to);
          el.innerHTML = `<span>${SIDE_ARROW[gate.side]}</span> ${esc(layout.label(to))}${to.homeOf !== null ? ' ★' : ''}`;
          el.title = `${BORDER_LABELS[gate.kind]} to ${layout.label(to)}`;
          return { el, world: this.world.focus.toWorld(gate.x, gate.z).add(new Vector3(0, 40, 0)) };
        });
    this.labels.replaceChildren(...this.gateButtons.map((g) => g.el));
    this.renderPanel(traveling);
  }

  /** Per-frame: keep gate labels over their gates. */
  update(camera: PerspectiveCamera, width: number, height: number): void {
    if (this.world.focus.info.index !== this.focusIndex) this.refresh(false);
    for (const g of this.gateButtons) {
      const p = this.projected.copy(g.world).project(camera);
      const onScreen = p.z < 1 && p.x > -1.05 && p.x < 1.05 && p.y > -1.05 && p.y < 1.05;
      g.el.style.display = onScreen ? '' : 'none';
      if (onScreen) {
        g.el.style.transform = `translate(${((p.x + 1) / 2) * width}px, ${((1 - p.y) / 2) * height}px) translate(-50%, -100%)`;
      }
    }
  }

  dispose(): void {
    this.root.remove();
  }

  private renderPanel(traveling = false): void {
    const { layout } = this.world;
    const focus = this.world.focus.info;
    const key = [
      this.panelOpen,
      traveling,
      focus.index,
      ...this.world.regions.map((r) => Math.round(r.fog.exploredFraction * 20)),
    ].join(',');
    if (key === this.panelKey) return;
    this.panelKey = key;
    if (!this.panelOpen) {
      this.panel.innerHTML = `<button class="world-map-toggle" data-toggle>World map (M)</button>`;
    } else {
      const cells = layout.regions
        .map((r) => {
          const region = this.world.regions[r.index]!;
          const explored = region.fog.exploredFraction;
          const isFocus = r.index === focus.index;
          const adjacent = layout.isNeighbour(r, focus);
          const home = r.homeOf !== null;
          const mine = r.homeOf === this.localSlot;
          const classes = ['wm-cell', isFocus && 'focus', adjacent && 'adjacent', explored > 0 && 'explored', mine && 'mine']
            .filter(Boolean)
            .join(' ');
          return `<button class="${classes}" style="--c:${TYPE_COLORS[r.type]}" data-region="${r.index}"
              ${isFocus || traveling ? 'disabled' : ''}
              title="${esc(layout.label(r))}${home ? (mine ? ' · your home' : ' · rival home') : ''} · ${Math.round(explored * 100)}% explored">
              <span>${r.code}</span>${home ? `<i>${mine ? '★' : '⚑'}</i>` : ''}
            </button>`;
        })
        .join('');
      this.panel.innerHTML = `
        <div class="wm-head"><strong>${esc(layout.label(focus))}</strong>
          <button class="wm-close" data-toggle aria-label="Hide world map">×</button></div>
        <div class="wm-grid ${layout.cols > 8 ? 'compact' : ''}" style="grid-template-columns:repeat(${layout.cols},1fr)">${cells}</div>
        <div class="wm-hint">Click a region or a gate label to travel · M to hide</div>
        <div class="wm-legend">${(Object.keys(TYPE_COLORS) as RegionType[])
          .map((t) => `<span><i style="background:${TYPE_COLORS[t]}"></i>${esc(REGION_TYPE_LABELS[t])}</span>`)
          .join('')}</div>`;
    }
    this.panel.querySelectorAll('[data-toggle]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.togglePanel();
      }),
    );
  }
}
