import Stats from 'three/addons/libs/stats.module.js';

const REFRESH_MS = 250;

/**
 * Developer overlay: FPS graph (stats.js) plus a text panel the game fills in.
 * Toggle with the ` (backquote) key or in Settings.
 */
export class DebugOverlay {
  private readonly stats = new Stats();
  private readonly panel = document.createElement('div');
  private visible: boolean;
  private lastRefresh = 0;

  constructor(
    private readonly text: () => string,
    visible: boolean,
  ) {
    this.visible = visible;
    this.stats.dom.style.position = 'fixed';
    this.stats.dom.style.left = '8px';
    this.stats.dom.style.top = '8px';
    this.stats.dom.style.zIndex = '5';
    document.body.appendChild(this.stats.dom);

    this.panel.className = 'debug-panel';
    document.body.appendChild(this.panel);
    this.setVisible(visible);
  }

  toggle(): void {
    this.setVisible(!this.visible);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.stats.dom.style.display = visible ? '' : 'none';
    this.panel.style.display = visible ? '' : 'none';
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

  dispose(): void {
    this.stats.dom.remove();
    this.panel.remove();
  }
}
