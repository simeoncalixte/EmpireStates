import {
  DEFAULT_EMPIRE,
  DEFAULT_MATCH_SETTINGS,
  EMPIRES,
  EMPIRE_REGIONS,
  MAP_SIZES,
  MAP_TYPES,
  getEmpire,
  getMapSize,
  getMapType,
  randomSeed,
  sanitizeSeed,
  type EmpireId,
  type MapSizeId,
  type MapTypeId,
  type MatchSettings,
  type ServerMessage,
} from '@empire/shared';
import { Game, type GameConfig } from '../core/Game';
import { Input } from '../core/Input';
import { RenderContext } from '../core/RenderContext';
import { NetClient } from '../net/NetClient';
import { defaultServerUrl, multiplayerAvailable } from '../net/config';
import { EmpirePicker } from '../ui/EmpirePicker';
import { esc, nextPaint } from '../ui/html';
import { GRAPHICS_PROFILES, loadSettings, normalizeSettings, saveSettings, type GraphicsQuality, type Settings } from './settings';

type Screen = 'main' | 'campaign' | 'freePlay' | 'multiplayer' | 'lobby' | 'settings' | 'loading' | 'pause';

interface FreePlayDraft extends MatchSettings {
  empireId: EmpireId;
  testUnits: number;
}

interface Chapter {
  num: string;
  title: string;
  era: string;
  text: string;
  match?: MatchSettings;
}

const CHAPTERS: Chapter[] = [
  {
    num: 'I',
    title: 'The First Fire',
    era: 'Paleolithic',
    text: 'Lead a band of hunter-gatherers into a river valley and found your first village.',
    match: { mapType: 'riverValley', mapSize: 'medium', seed: 1001 },
  },
  {
    num: 'II',
    title: 'Seeds of Plenty',
    era: 'Neolithic',
    text: 'Turn foragers into farmers: domesticate crops and animals, fire pottery and settle for good.',
  },
  {
    num: 'III',
    title: 'Bronze and Writing',
    era: 'Bronze Age',
    text: 'Smelt bronze, write down your laws and grow your village into a city-state.',
  },
  {
    num: 'IV',
    title: 'Iron and Empire',
    era: 'Iron Age',
    text: 'Forge iron, mint coins and unite your region into the empire history remembers.',
  },
];

const LOADING_TIPS = [
  'Farming began independently in several places, including the Fertile Crescent, China, Mesoamerica and New Guinea.',
  'The oldest known written law code, of Ur-Nammu of Ur, dates to about 2100 BCE.',
  'The first coins were struck in Lydia, in present-day Turkey, around the 7th century BCE.',
  'Bronze is mostly copper with some tin, and tin often had to be traded over long distances.',
  'Early humans were using fire hundreds of thousands of years ago, long before the first villages.',
];

const SINGLE_PLAYER_COLOR = '#e4572e';
const TEST_UNIT_OPTIONS = [0, 1000, 5000, 20000];

const BACKDROP = `
<div class="menu-backdrop" aria-hidden="true">
  <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1b2740"/><stop offset="0.55" stop-color="#6e4652"/>
        <stop offset="0.8" stop-color="#d98552"/><stop offset="1" stop-color="#f0b56e"/>
      </linearGradient>
      <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
        <stop offset="0" stop-color="#ffd9a0" stop-opacity="0.9"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#sky)"/>
    <circle cx="1130" cy="600" r="210" fill="url(#glow)"/>
    <circle cx="1130" cy="600" r="62" fill="#ffe2ad"/>
    <path d="M0 590 L140 520 L260 560 L420 470 L560 545 L700 500 L860 560 L1010 480 L1160 550 L1300 495 L1460 560 L1600 520 V900 H0Z" fill="#5a3c4a"/>
    <path d="M0 650 L180 585 L330 630 L470 560 L640 640 L800 600 L980 655 L1120 590 L1300 650 L1450 600 L1600 640 V900 H0Z" fill="#3b2a35"/>
    <path d="M0 740 C220 690 380 720 560 700 C760 678 900 730 1100 712 C1300 694 1450 720 1600 705 V900 H0Z" fill="#231a20"/>
    <g fill="#16110f">
      <path d="M90 760 l26 -90 l26 90z M150 770 l20 -70 l20 70z M1380 750 l28 -96 l28 96z M1440 768 l22 -74 l22 74z M1490 760 l18 -60 l18 60z"/>
      <path d="M0 790 C300 760 520 800 800 780 C1080 760 1300 800 1600 775 V900 H0Z"/>
    </g>
    <g>
      <path d="M700 772 l22 -20 l22 20z" fill="#2a1d18"/><path d="M748 776 l18 -16 l18 16z" fill="#2a1d18"/>
      <circle cx="733" cy="779" r="4" fill="#ffb15e"/><circle cx="733" cy="779" r="14" fill="#ffb15e" opacity="0.25"/>
    </g>
  </svg>
</div>`;

/**
 * The application shell: start menu, settings, loading, multiplayer lobby and
 * the active match. Owns the one renderer, input and network connection.
 */
export class App {
  private readonly render: RenderContext;
  private readonly input: Input;
  private readonly net = new NetClient();
  private settings: Settings = loadSettings();
  private screen: Screen = 'main';
  private settingsReturn: Screen = 'main';
  private game: Game | null = null;
  private notice = '';
  private mpStatus = { text: '', error: false };
  private draft: FreePlayDraft = {
    ...DEFAULT_MATCH_SETTINGS,
    seed: randomSeed(),
    empireId: DEFAULT_EMPIRE,
    testUnits: 0,
  };
  private campaignEmpire: EmpireId = DEFAULT_EMPIRE;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly menu: HTMLElement,
  ) {
    this.render = new RenderContext(canvas);
    this.input = new Input(canvas);
    window.addEventListener('keydown', this.onKeyDown);
    this.net.onMessage((m) => this.onNetMessage(m));
    this.net.onClose(() => {
      if (this.screen === 'lobby') {
        this.mpStatus = { text: 'Disconnected from the server.', error: true };
        this.show('multiplayer');
      }
    });
  }

  start(): void {
    this.show('main');
  }

  /** The running match, for the browser console during development. */
  get currentGame(): Game | null {
    return this.game;
  }

  // ------------------------------------------------------------ navigation

  private show(screen: Screen): void {
    this.screen = screen;
    this.menu.hidden = false;
    const overlay = screen === 'pause' || (screen === 'settings' && this.settingsReturn === 'pause');
    this.menu.classList.toggle('overlay', overlay);
    this.menu.innerHTML = (overlay ? '' : BACKDROP) + `<div class="menu-shell">${this.screenHtml(screen)}</div>`;
    this.bind(screen);
    this.menu.querySelector<HTMLElement>('[autofocus], .btn')?.focus({ preventScroll: true });
  }

  private hideMenu(): void {
    this.menu.hidden = true;
    this.menu.innerHTML = '';
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || this.menu.hidden) return;
    if (this.screen === 'pause') {
      this.resume();
      this.input.endFrame(); // don't let the game see this Escape and pause again
    } else if (this.screen === 'settings') {
      this.show(this.settingsReturn);
    } else if (['campaign', 'freePlay', 'multiplayer'].includes(this.screen)) {
      this.show('main');
    }
  };

  // ------------------------------------------------------------ screens

  private screenHtml(screen: Screen): string {
    switch (screen) {
      case 'main':
        return this.mainHtml();
      case 'campaign':
        return this.campaignHtml();
      case 'freePlay':
        return this.freePlayHtml();
      case 'multiplayer':
        return this.multiplayerHtml();
      case 'lobby':
        return this.lobbyHtml();
      case 'settings':
        return this.settingsHtml();
      case 'loading':
        return this.loadingHtml();
      case 'pause':
        return this.pauseHtml();
    }
  }

  private head(title: string, back: Screen = 'main'): string {
    return `<div class="screen-head">
      <button class="btn ghost" data-nav="${back}">← Back</button>
      <h1 class="brand small">${esc(title)}</h1>
    </div>`;
  }

  private mainHtml(): string {
    const mp = multiplayerAvailable();
    return `
      <div class="main-layout">
        <div>
          <h1 class="brand big">Empire States</h1>
          <p class="tagline">Build a city, lead your people in person, and carry one empire from the first fire to the age of information.</p>
        </div>
        <nav class="main-buttons" aria-label="Main menu">
          <button class="btn big" data-nav="campaign" autofocus>Campaign<small>Lead one empire through history, chapter by chapter</small></button>
          <button class="btn big" data-nav="freePlay">Free Play<small>Choose your empire, map and size</small></button>
          <button class="btn big" data-nav="multiplayer">Multiplayer<small>${mp ? 'Play with friends on a game server' : 'Needs the game server; not in this web preview'}</small></button>
          <button class="btn big" data-action="open-settings">Settings<small>Name, graphics and controls</small></button>
        </nav>
        ${this.notice ? `<p class="status-line error">${esc(this.notice)}</p>` : ''}
        <p class="footer-note">Early prototype · playing as ${esc(this.settings.playerName)}</p>
      </div>`;
  }

  private campaignHtml(): string {
    return `
      ${this.head('Campaign')}
      <div class="columns">
        <div class="panel stack">
          <div class="chapters">
            ${CHAPTERS.map(
              (c) => `
              <div class="chapter ${c.match ? '' : 'locked'}">
                <div class="num">${c.num}</div>
                <div>
                  <h3>${esc(c.title)}${c.match ? '' : '<span class="badge">Coming soon</span>'}</h3>
                  <div class="era">${esc(c.era)}</div>
                  <p>${esc(c.text)}</p>
                </div>
              </div>`,
            ).join('')}
          </div>
          <p class="hint">Chapter I is an early preview: for now it opens the chapter's map to explore while gameplay is built.</p>
        </div>
        <div class="panel stack">
          <div data-slot="empire-picker"></div>
          <div class="actions"><button class="btn primary" data-action="start-campaign">Begin Chapter I</button></div>
        </div>
      </div>`;
  }

  private freePlayHtml(): string {
    const d = this.draft;
    return `
      ${this.head('Free Play')}
      <div class="columns">
        <div class="panel"><div data-slot="empire-picker"></div></div>
        <div class="panel stack">
          <div>
            <span class="field-label">Map type</span>
            <div class="cards">
              ${MAP_TYPES.map(
                (t) => `<button type="button" class="card ${t.id === d.mapType ? 'selected' : ''}" data-map-type="${t.id}">
                  <strong>${esc(t.label)}</strong><span>${esc(t.description)}</span></button>`,
              ).join('')}
            </div>
          </div>
          <div>
            <span class="field-label">Map size</span>
            <div class="chips">
              ${MAP_SIZES.map(
                (s) => `<button type="button" class="chip ${s.id === d.mapSize ? 'selected' : ''}" data-map-size="${s.id}">
                  ${esc(s.label)}<small>${esc(s.description)}</small></button>`,
              ).join('')}
            </div>
          </div>
          <div>
            <label class="field-label" for="seed">Map seed</label>
            <div class="row">
              <input id="seed" class="input" inputmode="numeric" value="${d.seed}" />
              <button type="button" class="btn" data-action="new-seed">New seed</button>
            </div>
            <p class="hint">The same seed, type and size always make the same world.</p>
          </div>
          <div>
            <span class="field-label">Stress test units</span>
            <div class="chips">
              ${TEST_UNIT_OPTIONS.map(
                (n) => `<button type="button" class="chip ${n === d.testUnits ? 'selected' : ''}" data-test-units="${n}">
                  ${n === 0 ? 'None' : n.toLocaleString()}</button>`,
              ).join('')}
            </div>
            <p class="hint">Spawns wandering placeholder people to test performance at scale.</p>
          </div>
          <div class="actions"><button class="btn primary" data-action="start-free-play">Start</button></div>
        </div>
      </div>`;
  }

  private multiplayerHtml(): string {
    if (!multiplayerAvailable()) {
      return `
        ${this.head('Multiplayer')}
        <div class="panel stack" style="max-width:640px">
          <p>Multiplayer needs the Empire States game server, which isn't available in this web preview.</p>
          <p class="hint">To play with friends, run the project from GitHub with <code>npm run dev</code>, then choose Multiplayer.</p>
        </div>`;
    }
    const url = this.settings.serverUrl || defaultServerUrl();
    return `
      ${this.head('Multiplayer')}
      <form class="panel stack" style="max-width:640px" data-form="connect">
        <div>
          <label class="field-label" for="mp-name">Your name</label>
          <input id="mp-name" class="input" maxlength="24" value="${esc(this.settings.playerName)}" autofocus />
        </div>
        <div>
          <label class="field-label" for="mp-url">Server address</label>
          <input id="mp-url" class="input" value="${esc(url)}" spellcheck="false" />
          <p class="hint">For a server on this computer: ${esc(defaultServerUrl())}</p>
        </div>
        <p class="status-line ${this.mpStatus.error ? 'error' : ''}" role="status">${esc(this.mpStatus.text)}</p>
        <div class="actions"><button class="btn primary" type="submit">Connect</button></div>
      </form>`;
  }

  private lobbyHtml(): string {
    const lobby = this.net.lobby;
    if (!lobby) return `${this.head('Lobby', 'multiplayer')}<p>Connecting…</p>`;
    const me = this.net.me;
    const host = this.net.isHost;
    const s = lobby.settings;
    const size = getMapSize(s.mapSize);
    const allReady = lobby.players.every((p) => p.ready);
    const tooMany = lobby.players.length > size.maxPlayers;
    const empireOptions = EMPIRE_REGIONS.map(
      (region) => `<optgroup label="${esc(region)}">${EMPIRES.filter((e) => e.region === region)
        .map((e) => `<option value="${e.id}" ${me?.empireId === e.id ? 'selected' : ''}>${esc(e.name)}</option>`)
        .join('')}</optgroup>`,
    ).join('');
    const startHint = tooMany
      ? `${size.label} maps hold up to ${size.maxPlayers} players.`
      : !allReady
        ? 'Waiting for everyone to be ready.'
        : '';

    return `
      <div class="screen-head">
        <button class="btn ghost" data-action="leave-lobby">← Leave</button>
        <h1 class="brand small">Lobby</h1>
        <span class="hint">${lobby.players.length} / ${size.maxPlayers} players · ping ${this.net.latencyMs ?? '…'} ms</span>
      </div>
      <div class="columns">
        <div class="panel stack">
          <ul class="players">
            ${lobby.players
              .map(
                (p) => `<li>
                  <span class="dot" style="background:${esc(p.color)}"></span>
                  <div><div class="name">${esc(p.name)}${p.id === lobby.hostId ? '<span class="badge host">Host</span>' : ''}${p.id === this.net.playerId ? ' (you)' : ''}</div>
                    <div class="sub">${esc(getEmpire(p.empireId).name)}</div></div>
                  <span class="badge ${p.ready ? 'ready' : ''}">${p.ready ? 'Ready' : 'Not ready'}</span>
                </li>`,
              )
              .join('')}
          </ul>
        </div>
        <div class="panel stack">
          <div>
            <label class="field-label" for="lobby-empire">Your empire</label>
            <select id="lobby-empire" class="input">${empireOptions}</select>
          </div>
          <button class="btn ${me?.ready ? '' : 'primary'}" data-action="toggle-ready">${me?.ready ? 'Ready ✓ (click to cancel)' : "I'm ready"}</button>
          <div>
            <span class="field-label">Map ${host ? '' : '(set by the host)'}</span>
            ${
              host
                ? `<div class="row">
                    <select id="lobby-map-type" class="input">${MAP_TYPES.map((t) => `<option value="${t.id}" ${t.id === s.mapType ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select>
                    <select id="lobby-map-size" class="input">${MAP_SIZES.map((z) => `<option value="${z.id}" ${z.id === s.mapSize ? 'selected' : ''}>${esc(z.label)} (${z.maxPlayers}p)</option>`).join('')}</select>
                  </div>
                  <div class="row" style="margin-top:10px">
                    <input id="lobby-seed" class="input" inputmode="numeric" value="${s.seed}" aria-label="Map seed" />
                    <button class="btn" data-action="lobby-new-seed">New seed</button>
                  </div>`
                : `<p>${esc(getMapType(s.mapType).label)} · ${esc(size.label)} (${esc(size.description)}) · seed ${s.seed}</p>`
            }
          </div>
          ${
            host
              ? `<div class="actions"><button class="btn primary" data-action="start-match" ${allReady && !tooMany ? '' : 'disabled'}>Start match</button></div>
                 <p class="hint">${esc(startHint)}</p>`
              : `<p class="hint">The host starts the match when everyone is ready.</p>`
          }
          <p class="status-line ${this.mpStatus.error ? 'error' : ''}" role="status">${esc(this.mpStatus.text)}</p>
        </div>
      </div>`;
  }

  private settingsHtml(): string {
    const s = this.settings;
    return `
      ${this.head('Settings', this.settingsReturn)}
      <form class="panel stack" style="max-width:640px" data-form="settings">
        <div class="setting">
          <label class="field-label" for="set-name">Player name</label>
          <input id="set-name" class="input" maxlength="24" value="${esc(s.playerName)}" />
        </div>
        <div class="setting">
          <span class="field-label">Your leader</span>
          <div class="chips">
            ${(['man', 'woman'] as const)
              .map((b) => `<button type="button" class="chip ${b === s.leaderBody ? 'selected' : ''}" data-body="${b}">${b === 'man' ? 'Man' : 'Woman'}</button>`)
              .join('')}
          </div>
        </div>
        <div class="setting">
          <span class="field-label">Graphics quality</span>
          <div class="chips">
            ${(Object.keys(GRAPHICS_PROFILES) as GraphicsQuality[])
              .map((q) => {
                const p = GRAPHICS_PROFILES[q];
                return `<button type="button" class="chip ${q === s.graphics ? 'selected' : ''}" data-graphics="${q}">
                  ${esc(p.label)}<small>${p.shadows ? 'shadows' : 'no shadows'} · ${p.drawDistance} m view</small></button>`;
              })
              .join('')}
          </div>
        </div>
        <div class="setting">
          <label class="field-label" for="set-fov">Field of view</label>
          <div class="slider-row"><input id="set-fov" type="range" min="40" max="90" step="1" value="${s.fov}" /><output for="set-fov">${s.fov}°</output></div>
        </div>
        <div class="setting">
          <label class="field-label" for="set-sens">Mouse sensitivity (first person)</label>
          <div class="slider-row"><input id="set-sens" type="range" min="0.2" max="3" step="0.1" value="${s.mouseSensitivity}" /><output for="set-sens">${s.mouseSensitivity.toFixed(1)}×</output></div>
        </div>
        <label class="check"><input id="set-invert" type="checkbox" ${s.invertY ? 'checked' : ''} /> Invert mouse Y (first person)</label>
        <label class="check"><input id="set-debug" type="checkbox" ${s.showDebugPanel ? 'checked' : ''} /> Show performance panel</label>
        <div class="actions">
          <button type="button" class="btn ghost" data-nav="${this.settingsReturn}">Cancel</button>
          <button type="submit" class="btn primary">Save</button>
        </div>
      </form>`;
  }

  private loadingHtml(): string {
    const tip = LOADING_TIPS[Math.floor(Math.random() * LOADING_TIPS.length)]!;
    return `
      <div class="loading" role="status" aria-live="polite">
        <h1 class="brand small" data-loading-title></h1>
        <div class="progress"><div data-loading-bar></div></div>
        <div class="label" data-loading-label>Preparing…</div>
        <p class="tip">${esc(tip)}</p>
      </div>`;
  }

  private pauseHtml(): string {
    const mp = this.game?.config.mode === 'multiplayer';
    return `
      <div class="pause">
        <h1 class="brand small" style="text-align:center">Paused</h1>
        <button class="btn primary" data-action="resume" autofocus>Resume</button>
        <button class="btn" data-action="open-settings">Settings</button>
        <button class="btn" data-action="quit">${mp ? 'Leave match' : 'Quit to main menu'}</button>
        ${mp ? '<p class="hint" style="text-align:center">Multiplayer keeps running while this menu is open.</p>' : ''}
      </div>`;
  }

  // ------------------------------------------------------------ event binding

  private bind(screen: Screen): void {
    const $ = <T extends HTMLElement = HTMLElement>(sel: string) => this.menu.querySelector<T>(sel);
    const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...this.menu.querySelectorAll<T>(sel)];
    const on = (sel: string, event: string, fn: (el: HTMLElement, e: Event) => void) =>
      $$(sel).forEach((el) => el.addEventListener(event, (e) => fn(el, e)));

    on('[data-nav]', 'click', (el) => {
      this.mpStatus = { text: '', error: false };
      this.show(el.dataset.nav as Screen);
    });
    on('[data-action="open-settings"]', 'click', () => {
      this.settingsReturn = this.game ? 'pause' : 'main';
      this.show('settings');
    });

    const picker = $('[data-slot="empire-picker"]');
    if (picker) {
      const initial = screen === 'campaign' ? this.campaignEmpire : this.draft.empireId;
      const p = new EmpirePicker(initial, (id) => {
        if (screen === 'campaign') this.campaignEmpire = id;
        else this.draft.empireId = id;
      });
      picker.replaceWith(p.el);
    }

    switch (screen) {
      case 'campaign':
        on('[data-action="start-campaign"]', 'click', () => {
          const chapter = CHAPTERS[0]!;
          void this.startMatch({
            mode: 'campaign',
            title: `Campaign · ${chapter.num}. ${chapter.title}`,
            match: chapter.match!,
            players: [this.localPlayer(this.campaignEmpire)],
            localSlot: 0,
            testUnits: 0,
          });
        });
        break;

      case 'freePlay': {
        const select = (attr: string, value: string) =>
          $$(`[${attr}]`).forEach((el) => el.classList.toggle('selected', el.getAttribute(attr) === value));
        on('[data-map-type]', 'click', (el) => {
          this.draft.mapType = el.dataset.mapType as MapTypeId;
          select('data-map-type', this.draft.mapType);
        });
        on('[data-map-size]', 'click', (el) => {
          this.draft.mapSize = el.dataset.mapSize as MapSizeId;
          select('data-map-size', this.draft.mapSize);
        });
        on('[data-test-units]', 'click', (el) => {
          this.draft.testUnits = Number(el.dataset.testUnits);
          select('data-test-units', String(this.draft.testUnits));
        });
        const seed = $<HTMLInputElement>('#seed')!;
        seed.addEventListener('change', () => {
          this.draft.seed = sanitizeSeed(seed.value);
          seed.value = String(this.draft.seed);
        });
        on('[data-action="new-seed"]', 'click', () => {
          this.draft.seed = randomSeed();
          seed.value = String(this.draft.seed);
        });
        on('[data-action="start-free-play"]', 'click', () => {
          this.draft.seed = sanitizeSeed(seed.value);
          const d = this.draft;
          void this.startMatch({
            mode: 'freePlay',
            title: 'Free Play',
            match: { mapType: d.mapType, mapSize: d.mapSize, seed: d.seed },
            players: [this.localPlayer(d.empireId)],
            localSlot: 0,
            testUnits: d.testUnits,
          });
        });
        break;
      }

      case 'multiplayer':
        $('[data-form="connect"]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          void this.connect($<HTMLInputElement>('#mp-name')!.value, $<HTMLInputElement>('#mp-url')!.value);
        });
        break;

      case 'lobby': {
        on('[data-action="leave-lobby"]', 'click', () => {
          this.net.disconnect();
          this.mpStatus = { text: '', error: false };
          this.show('multiplayer');
        });
        $<HTMLSelectElement>('#lobby-empire')?.addEventListener('change', (e) => {
          this.net.send({ type: 'setEmpire', empireId: (e.target as HTMLSelectElement).value as EmpireId });
        });
        on('[data-action="toggle-ready"]', 'click', () => {
          this.net.send({ type: 'setReady', ready: !this.net.me?.ready });
        });
        const sendSettings = (patch: Partial<MatchSettings>) => {
          const current = this.net.lobby?.settings ?? DEFAULT_MATCH_SETTINGS;
          this.net.send({ type: 'setMatchSettings', settings: { ...current, ...patch } });
        };
        $<HTMLSelectElement>('#lobby-map-type')?.addEventListener('change', (e) =>
          sendSettings({ mapType: (e.target as HTMLSelectElement).value as MapTypeId }),
        );
        $<HTMLSelectElement>('#lobby-map-size')?.addEventListener('change', (e) =>
          sendSettings({ mapSize: (e.target as HTMLSelectElement).value as MapSizeId }),
        );
        $<HTMLInputElement>('#lobby-seed')?.addEventListener('change', (e) =>
          sendSettings({ seed: sanitizeSeed((e.target as HTMLInputElement).value) }),
        );
        on('[data-action="lobby-new-seed"]', 'click', () => sendSettings({ seed: randomSeed() }));
        on('[data-action="start-match"]', 'click', () => this.net.send({ type: 'startMatch' }));
        break;
      }

      case 'settings': {
        let graphics = this.settings.graphics;
        let leaderBody = this.settings.leaderBody;
        on('[data-body]', 'click', (el) => {
          leaderBody = el.dataset.body as Settings['leaderBody'];
          $$('[data-body]').forEach((c) => c.classList.toggle('selected', c.dataset.body === leaderBody));
        });
        on('[data-graphics]', 'click', (el) => {
          graphics = el.dataset.graphics as GraphicsQuality;
          $$('[data-graphics]').forEach((c) => c.classList.toggle('selected', c.dataset.graphics === graphics));
        });
        const fov = $<HTMLInputElement>('#set-fov')!;
        const sens = $<HTMLInputElement>('#set-sens')!;
        fov.addEventListener('input', () => ($('output[for="set-fov"]')!.textContent = `${fov.value}°`));
        sens.addEventListener('input', () => ($('output[for="set-sens"]')!.textContent = `${Number(sens.value).toFixed(1)}×`));
        $('[data-form="settings"]')?.addEventListener('submit', (e) => {
          e.preventDefault();
          this.updateSettings({
            playerName: $<HTMLInputElement>('#set-name')!.value,
            leaderBody,
            graphics,
            fov: Number(fov.value),
            mouseSensitivity: Number(sens.value),
            invertY: $<HTMLInputElement>('#set-invert')!.checked,
            showDebugPanel: $<HTMLInputElement>('#set-debug')!.checked,
          });
          this.show(this.settingsReturn);
        });
        break;
      }

      case 'pause':
        on('[data-action="resume"]', 'click', () => this.resume());
        on('[data-action="quit"]', 'click', () => this.quitMatch());
        break;

      default:
        break;
    }
  }

  // ------------------------------------------------------------ actions

  private localPlayer(empireId: EmpireId) {
    return { slot: 0, name: this.settings.playerName, color: SINGLE_PLAYER_COLOR, empireId };
  }

  private updateSettings(patch: Partial<Settings>): void {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    saveSettings(this.settings);
    this.game?.applySettings(this.settings);
  }

  private async connect(name: string, url: string): Promise<void> {
    this.updateSettings({ playerName: name, serverUrl: url.trim() });
    this.mpStatus = { text: 'Connecting…', error: false };
    this.menu.querySelector('.status-line')!.textContent = this.mpStatus.text;
    try {
      await this.net.connect(url.trim(), this.settings.playerName);
      this.mpStatus = { text: '', error: false };
      this.show('lobby');
    } catch (err) {
      this.mpStatus = { text: err instanceof Error ? err.message : String(err), error: true };
      if (this.screen === 'multiplayer') this.show('multiplayer');
    }
  }

  private onNetMessage(message: ServerMessage): void {
    if (message.type === 'lobbyState' && this.screen === 'lobby') {
      this.show('lobby');
    } else if (message.type === 'error' && this.screen === 'lobby') {
      this.mpStatus = { text: message.message, error: true };
      this.show('lobby');
    } else if (message.type === 'matchStarted' && !this.game) {
      const lobby = message.lobby;
      const me = lobby.players.find((p) => p.id === this.net.playerId);
      void this.startMatch({
        mode: 'multiplayer',
        title: 'Multiplayer',
        match: lobby.settings,
        players: lobby.players.map((p) => ({ slot: p.slot, name: p.name, color: p.color, empireId: p.empireId })),
        localSlot: me?.slot ?? 0,
        testUnits: 0,
      });
    }
  }

  private async startMatch(config: GameConfig): Promise<void> {
    this.notice = '';
    this.game?.dispose();
    this.game = null;
    this.show('loading');
    const local = config.players.find((p) => p.slot === config.localSlot);
    this.menu.querySelector('[data-loading-title]')!.textContent =
      `${getMapType(config.match.mapType).label} · ${getMapSize(config.match.mapSize).label}` +
      (local ? ` · ${getEmpire(local.empireId).name}` : '');
    const bar = this.menu.querySelector<HTMLElement>('[data-loading-bar]')!;
    const label = this.menu.querySelector<HTMLElement>('[data-loading-label]')!;

    try {
      await nextPaint();
      const net = config.mode === 'multiplayer' ? this.net : null;
      const game = await Game.create(config, this.render, this.input, net, this.settings, async (fraction, text) => {
        bar.style.width = `${Math.round(fraction * 100)}%`;
        label.textContent = text;
        await nextPaint();
      });
      this.game = game;
      game.onPauseRequested = () => this.pause();
      this.hideMenu();
      game.start();
    } catch (err) {
      console.error(err);
      this.render.disposeScene();
      this.notice = `Could not start the match: ${err instanceof Error ? err.message : String(err)}`;
      this.show('main');
    }
  }

  private pause(): void {
    if (!this.game) return;
    this.game.setPaused(true);
    this.show('pause');
  }

  private resume(): void {
    if (!this.game) return;
    this.hideMenu();
    this.game.setPaused(false);
  }

  private quitMatch(): void {
    const multiplayer = this.game?.config.mode === 'multiplayer';
    this.game?.dispose();
    this.game = null;
    if (multiplayer) this.net.disconnect();
    this.show('main');
  }
}
