import Stats from 'three/addons/libs/stats.module.js';
import { RESOURCE_INFO, RESOURCE_TYPES } from '@empire/shared';
import type { World } from '../core/ecs';
import type { GameState } from '../core/GameState';
import type { NetClient } from '../net/NetClient';

const REFRESH_MS = 250;

/**
 * Developer overlay: FPS graph (stats.js) plus a panel with the stockpile,
 * population, entity count, simulation tick and multiplayer status.
 * Toggle with the ` (backquote) key.
 */
export class DebugOverlay {
  private readonly stats = new Stats();
  private readonly panel = document.createElement('div');
  private visible = true;
  private lastRefresh = 0;

  constructor(
    private readonly state: GameState,
    private readonly world: World,
    private readonly net: NetClient,
  ) {
    this.stats.dom.style.position = 'fixed';
    this.stats.dom.style.left = '8px';
    this.stats.dom.style.top = '8px';
    document.body.appendChild(this.stats.dom);

    Object.assign(this.panel.style, {
      position: 'fixed',
      top: '8px',
      right: '8px',
      minWidth: '200px',
      padding: '10px 12px',
      background: 'rgba(20, 24, 18, 0.72)',
      color: '#f2efe6',
      font: '12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace',
      borderRadius: '6px',
      pointerEvents: 'none',
      whiteSpace: 'pre',
    } satisfies Partial<CSSStyleDeclaration>);
    document.body.appendChild(this.panel);
  }

  toggle(): void {
    this.visible = !this.visible;
    this.stats.dom.style.display = this.visible ? '' : 'none';
    this.panel.style.display = this.visible ? '' : 'none';
  }

  begin(): void {
    this.stats.begin();
  }

  end(): void {
    this.stats.end();
    const now = performance.now();
    if (!this.visible || now - this.lastRefresh < REFRESH_MS) return;
    this.lastRefresh = now;
    this.panel.textContent = this.text();
  }

  private text(): string {
    const s = this.state;
    const lines = ['EMPIRE STATES  ·  Stone Age', ''];
    for (const type of RESOURCE_TYPES) {
      const info = RESOURCE_INFO[type];
      lines.push(`${info.icon} ${info.label.padEnd(6)} ${String(Math.floor(s.resources[type])).padStart(5)}`);
    }
    lines.push(`👥 Pop    ${String(s.population).padStart(5)} / ${s.housingCapacity}`);
    lines.push('');
    lines.push(`entities  ${this.world.entityCount}`);
    lines.push(`sim tick  ${s.tick}  (${s.elapsed.toFixed(0)}s)`);
    lines.push('');

    const net = this.net;
    if (net.status === 'connected') {
      lines.push(`server    online · ${net.latencyMs ?? '…'} ms`);
      lines.push(`players   ${net.players.size}`);
      for (const p of net.players.values()) {
        lines.push(`  ${p.id === net.playerId ? '▶' : '·'} ${p.name}`);
      }
    } else if (!net.url) {
      lines.push('server    multiplayer off');
    } else {
      lines.push(`server    ${net.status === 'connecting' ? 'connecting…' : 'offline'}`);
      lines.push('  (npm run dev:server)');
    }
    lines.push('');
    lines.push('drag: rotate · right-drag: pan');
    lines.push('scroll: zoom · `: toggle panel');
    return lines.join('\n');
  }
}
