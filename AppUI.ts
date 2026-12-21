import type {
  ActiveRaceConfig,
  BiomeType,
  CarUpgrades,
  GraphicsQuality,
  LevelTier,
  RaceMode,
  RaceResult,
  RimStyle,
  ScreenId,
  SpoilerStyle,
  TimeOfDay,
  WeatherType,
} from '../types.ts';
import {
  CARS,
  INTERIOR_COLORS,
  NEON_COLORS,
  PAINT_PRESETS,
  RIM_COLORS,
  UPGRADE_INFO,
  getCarById,
  getEffectiveStats,
  getUpgradeCost,
} from '../data/cars.ts';
import { COUNTRIES, getCountryById } from '../data/countries.ts';
import { LEVEL_TIERS, LEVELS, getLevelByNumber } from '../data/levels.ts';
import { DAILY_REWARDS, MISSIONS } from '../data/missions.ts';
import type { SaveManager } from '../game/SaveManager.ts';
import type { AudioManager } from '../game/AudioManager.ts';
import type { AdManager } from '../game/AdManager.ts';
import type { HudSnapshot } from '../game/RaceEngine.ts';
import { ICONS } from './icons.ts';
import { renderWorldMapSvg } from './worldMapSvg.ts';

export interface AppCallbacks {
  onScreenChanged: (screen: ScreenId) => void;
  onGarageCarChanged: (carId: string) => void;
  onGarageCameraPreset: (preset: 'front' | 'rear' | 'side' | 'interior' | 'top') => void;
  onGarageAutoRotate: (on: boolean) => void;
  onStartRace: (config: ActiveRaceConfig) => void;
  onPauseToggle: (paused: boolean) => void;
  onExitRace: () => void;
  onRestartRace: () => void;
  onCycleCamera: () => void;
  onTouchInput: (patch: { throttle?: boolean; brake?: boolean; left?: boolean; right?: boolean; handbrake?: boolean; nitro?: boolean; steerAnalog?: number }) => void;
  onGraphicsChange: (q: GraphicsQuality) => void;
  onAudioChange: (music: number, sfx: number) => void;
}

type GarageTab = 'paint' | 'wheels' | 'spoiler' | 'neon' | 'interior' | 'upgrades';

export class AppUI {
  private root: HTMLElement;
  private save: SaveManager;
  private audio: AudioManager;
  private ads: AdManager;
  private cb: AppCallbacks;

  private screen: ScreenId = 'loading';
  private loadingPct = 0;
  private loadingTip = 'Initializing 3D Showroom & Engines...';
  private garageTab: GarageTab = 'paint';
  private garageCarId: string;
  private garageAutoRot = true;
  private collectionTier: 'All' | 'Sport' | 'Super' | 'Hyper' | 'Legend' = 'All';
  private levelTierFilter: LevelTier = 'BEGINNER';
  private worldWeather: WeatherType = 'sunny';
  private worldTime: TimeOfDay = 'sunset';
  private lastResult: RaceResult | null = null;
  private doubledResult = false;
  private adModalState: { active: boolean; loading: boolean; remaining: number; total: number; message: string; reward: number; cancelObj: { cancelled: boolean } } | null = null;
  private toastText = '';
  private toastTimer: number | null = null;

  // Cached HUD element references for zero-allocation 20Hz updates
  private hudRefs: {
    pos?: HTMLElement;
    total?: HTMLElement;
    distFill?: HTMLElement;
    meta?: HTMLElement;
    speed?: HTMLElement;
    gear?: HTMLElement;
    rpmFill?: HTMLElement;
    nitroFill?: HTMLElement;
    fuelFill?: HTMLElement;
    healthFill?: HTMLElement;
    countdown?: HTMLElement;
    driftPop?: HTMLElement;
    cpPop?: HTMLElement;
    policeBox?: HTMLElement;
    radar?: HTMLElement;
    weatherTag?: HTMLElement;
  } = {};

  constructor(root: HTMLElement, save: SaveManager, audio: AudioManager, ads: AdManager, cb: AppCallbacks) {
    this.root = root;
    this.save = save;
    this.audio = audio;
    this.ads = ads;
    this.cb = cb;
    this.garageCarId = save.data.selectedCarId;
    const c = getCountryById(save.data.selectedCountryId);
    this.worldWeather = c.defaultWeather;
    this.worldTime = c.defaultTime;
  }

  getScreen(): ScreenId {
    return this.screen;
  }

  setLoadingProgress(pct: number, tip: string): void {
    this.loadingPct = Math.min(100, Math.max(0, pct));
    this.loadingTip = tip;
    if (this.screen === 'loading') this.render();
  }

  go(screen: ScreenId, opts?: { garageTab?: GarageTab }): void {
    this.screen = screen;
    if (opts?.garageTab) this.garageTab = opts.garageTab;
    if (screen === 'garage') {
      this.garageCarId = this.save.data.selectedCarId;
      this.cb.onGarageCarChanged(this.garageCarId);
    }
    this.cb.onScreenChanged(screen);
    this.render();
  }

  showResults(result: RaceResult): void {
    this.lastResult = result;
    this.doubledResult = false;
    this.screen = 'results';
    this.cb.onScreenChanged('results');
    this.render();
  }

  toast(msg: string): void {
    this.toastText = msg;
    const existing = this.root.querySelector('.toast-banner');
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.className = 'toast-banner';
    div.textContent = msg;
    this.root.appendChild(div);
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      div.remove();
      this.toastText = '';
    }, 2600);
  }

  private clickSfx(): void {
    this.audio.unlock();
    this.audio.playClick();
  }

  private fmtCoins(n: number): string {
    return n.toLocaleString();
  }

  private fmtTime(sec: number): string {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const d = Math.floor((sec % 1) * 10);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
  }

  private renderStars(count: number, max = 3): string {
    let out = '';
    for (let i = 1; i <= max; i++) {
      out += i <= count ? '★' : '<span class="dim">★</span>';
    }
    return out;
  }

  private topBar(showBack = false): string {
    const stars = this.save.getTotalStars();
    return `
      <header class="top-bar">
        <div class="top-bar-left">
          ${showBack ? `<button class="btn" id="btn-top-back">${ICONS.back} BACK</button>` : `<div class="brand-mini">SHADOW RACING 3D</div>`}
        </div>
        <div class="top-bar-right">
          <div class="stat-chip">★ ${stars} / 300</div>
          <div class="stat-chip">LVL ${this.save.data.highestUnlockedLevel}</div>
          <div class="currency-chip">${ICONS.coin} ${this.fmtCoins(this.save.data.coins)}</div>
        </div>
      </header>
    `;
  }

  private menuBannerAd(): string {
    // Strictly never displayed during active driving!
    return `
      <div class="menu-banner-ad">
        <span class="ad-tag">${this.ads.config.testMode ? 'ADMOB TEST BANNER' : 'SPONSORED'}</span>
        <span>Shadow Racing 3D · Publisher ID ready · Voluntary Rewarded Ads earn in-game coins</span>
        <button class="btn" id="btn-banner-watch" style="padding:3px 10px;font-size:11px">WATCH &amp; EARN +${this.fmtCoins(this.ads.config.rewardedCoins)}</button>
      </div>
    `;
  }

  render(): void {
    this.hudRefs = {};
    let html = '';

    switch (this.screen) {
      case 'loading':
        html = this.renderLoading();
        break;
      case 'title':
        html = this.renderTitle();
        break;
      case 'menu':
        html = this.topBar(false) + this.renderMainMenu() + this.menuBannerAd();
        break;
      case 'world_tour':
        html = this.topBar(true) + this.renderWorldTour();
        break;
      case 'garage':
        html = this.topBar(true) + this.renderGarage();
        break;
      case 'collection':
        html = this.topBar(true) + this.renderCollection();
        break;
      case 'levels':
        html = this.topBar(true) + this.renderLevels();
        break;
      case 'modes':
        html = this.topBar(true) + this.renderModes();
        break;
      case 'missions':
        html = this.topBar(true) + this.renderMissions();
        break;
      case 'daily_rewards':
        html = this.topBar(true) + this.renderDailyRewards();
        break;
      case 'watch_ad':
        html = this.topBar(true) + this.renderWatchAd();
        break;
      case 'settings':
        html = this.topBar(true) + this.renderSettings();
        break;
      case 'race':
        html = this.renderHudShell();
        break;
      case 'pause':
        html = this.renderHudShell() + this.renderPauseModal();
        break;
      case 'results':
        html = this.renderResultsModal();
        break;
    }

    if (this.adModalState?.active) {
      html += this.renderAdPlaybackModal();
    }
    if (this.toastText) {
      html += `<div class="toast-banner">${this.toastText}</div>`;
    }

    this.root.innerHTML = html;
    this.bindEvents();
  }

  private renderLoading(): string {
    return `
      <div class="loading-screen">
        <div class="loading-logo">SHADOW RACING 3D</div>
        <div class="loading-sub">ULTIMATE WORLD EDITION</div>
        <div class="loading-bar-wrap">
          <div class="loading-bar-fill" style="width:${this.loadingPct}%"></div>
        </div>
        <div class="loading-tip">${this.loadingTip}</div>
      </div>
    `;
  }

  private renderTitle(): string {
    return `
      <div class="title-overlay">
        <div class="title-brand">SHADOW <span>RACING 3D</span></div>
        <div class="title-edition">ULTIMATE WORLD EDITION · 20 COUNTRIES · 100 LEVELS · 22 SUPERCARS</div>
        <button class="btn btn-gold" id="btn-enter-game" style="padding:15px 38px;font-size:18px;letter-spacing:0.18em">
          ${ICONS.play} START ENGINE
        </button>
      </div>
    `;
  }

  private renderMainMenu(): string {
    const car = getCarById(this.save.data.selectedCarId);
    const up = this.save.getCarUpgrades(car.id);
    const stats = getEffectiveStats(car, up);
    const claimable = this.save.getClaimableMissionCount();
    const dailyReady = this.save.canClaimDailyReward();
    const country = getCountryById(this.save.data.selectedCountryId);

    return `
      <div class="main-menu">
        <nav class="menu-nav" aria-label="Main Menu">
          <div class="menu-heading">
            <h1>SHADOW RACING 3D</h1>
            <p>ULTIMATE WORLD EDITION</p>
          </div>
          <button class="menu-item primary" id="menu-play">
            <span class="menu-item-left">${ICONS.play} PLAY</span>
            <span style="font-size:11px;letter-spacing:0.08em">MODES &amp; RACE</span>
          </button>
          <button class="menu-item" id="menu-world-tour">
            <span class="menu-item-left">${ICONS.globe} WORLD TOUR</span>
            <span style="font-size:11px;color:var(--text-secondary)">20 COUNTRIES</span>
          </button>
          <button class="menu-item" id="menu-garage">
            <span class="menu-item-left">${ICONS.car} GARAGE</span>
            <span style="font-size:11px;color:var(--text-secondary)">360° STUDIO</span>
          </button>
          <button class="menu-item" id="menu-collection">
            <span class="menu-item-left">${ICONS.grid} CAR COLLECTION</span>
            <span style="font-size:11px;color:var(--text-secondary)">${Object.values(this.save.data.cars).filter((c) => c.owned).length}/${CARS.length}</span>
          </button>
          <button class="menu-item" id="menu-upgrades">
            <span class="menu-item-left">${ICONS.wrench} UPGRADES</span>
            <span style="font-size:11px;color:var(--text-secondary)">TUNING</span>
          </button>
          <button class="menu-item" id="menu-levels">
            <span class="menu-item-left">${ICONS.trophy} LEVELS</span>
            <span style="font-size:11px;color:var(--text-secondary)">${this.save.data.highestUnlockedLevel}/100</span>
          </button>
          <button class="menu-item" id="menu-missions">
            <span class="menu-item-left">${ICONS.target} MISSIONS</span>
            ${claimable > 0 ? `<span class="menu-badge">${claimable} READY</span>` : `<span style="font-size:11px;color:var(--text-secondary)">GOALS</span>`}
          </button>
          <button class="menu-item" id="menu-daily">
            <span class="menu-item-left">${ICONS.gift} DAILY REWARDS</span>
            ${dailyReady ? `<span class="menu-badge">CLAIM</span>` : `<span style="font-size:11px;color:var(--text-secondary)">DAY ${this.save.data.dailyStreak || 1}</span>`}
          </button>
          <button class="menu-item reward" id="menu-watch-ad">
            <span class="menu-item-left">${ICONS.video} WATCH AD &amp; EARN</span>
            <span style="font-size:11px">+${this.fmtCoins(this.ads.config.rewardedCoins)}</span>
          </button>
          <button class="menu-item" id="menu-settings">
            <span class="menu-item-left">${ICONS.settings} SETTINGS</span>
          </button>
          <button class="menu-item" id="menu-exit">
            <span class="menu-item-left">${ICONS.exit} EXIT</span>
          </button>
        </nav>

        <div class="menu-car-info">
          <div class="label">${car.brand} · ${car.tier.toUpperCase()}</div>
          <div class="car-name">${car.name}</div>
          <div class="car-meta">${stats.topSpeed} KM/H · ${car.horsepower} HP · ${car.gears}-SPD</div>
          <div class="car-meta" style="margin-top:8px;color:var(--gold-300)">${country.flag} ${country.city}, ${country.country} · LVL ${this.save.data.selectedLevel}</div>
        </div>
      </div>
    `;
  }

  private renderWorldTour(): string {
    const selected = getCountryById(this.save.data.selectedCountryId);
    const unlocked = this.save.isCountryUnlocked(selected.id, selected.unlockLevel);
    const mapSvg = renderWorldMapSvg(COUNTRIES, selected.id, (c) => this.save.isCountryUnlocked(c.id, c.unlockLevel));

    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">WORLD TOUR — 20 DESTINATIONS</div>
            <div class="screen-subtitle">Select a country on the interactive map to preview scenery, weather, and race a 10+ km stage</div>
          </div>
          <div class="stat-chip">${COUNTRIES.filter((c) => this.save.isCountryUnlocked(c.id, c.unlockLevel)).length} / 20 UNLOCKED</div>
        </div>

        <div class="world-tour-layout">
          <div class="map-frame">${mapSvg}</div>
          <aside class="country-detail-panel">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <span class="tier-tag">#${selected.index} · ${selected.code}</span>
              <span style="font-size:24px">${selected.flag}</span>
            </div>
            <h2 style="font-family:var(--font-display);font-size:26px;color:#fff">${selected.city}</h2>
            <div style="font-family:var(--font-tech);font-size:12px;color:var(--gold-400);letter-spacing:0.14em">${selected.country.toUpperCase()}</div>
            <div style="font-family:var(--font-ui);font-size:13px;font-weight:700;color:var(--accent-cyan)">${selected.environmentTag}</div>
            <p style="font-size:13px;color:var(--text-secondary);line-height:1.5">${selected.description}</p>

            <div class="setting-card" style="padding:10px">
              <label for="wt-weather">Weather Condition</label>
              <select id="wt-weather">
                ${(['sunny', 'rain', 'heavy_rain', 'thunderstorm', 'snow', 'fog', 'sandstorm'] as WeatherType[])
                  .map((w) => `<option value="${w}" ${w === this.worldWeather ? 'selected' : ''}>${w.replace('_', ' ').toUpperCase()}</option>`)
                  .join('')}
              </select>
              <label for="wt-time" style="margin-top:4px">Time of Day</label>
              <select id="wt-time">
                ${(['sunrise', 'day', 'sunset', 'night'] as TimeOfDay[])
                  .map((t) => `<option value="${t}" ${t === this.worldTime ? 'selected' : ''}>${t.toUpperCase()}</option>`)
                  .join('')}
              </select>
            </div>

            ${
              unlocked
                ? `<button class="btn btn-gold" id="btn-wt-race" style="padding:13px">${ICONS.play} RACE ${selected.city.toUpperCase()} (10.5 KM)</button>`
                : `<button class="btn btn-gold" id="btn-wt-unlock" style="padding:13px">UNLOCK · ${this.fmtCoins(selected.unlockCost)} COINS</button>
                   <div style="font-size:11px;color:var(--text-muted);text-align:center">Or automatically unlocks at Career Level ${selected.unlockLevel}</div>`
            }
          </aside>
        </div>

        <div class="country-chip-strip">
          ${COUNTRIES.map((c) => {
            const act = c.id === selected.id;
            const ul = this.save.isCountryUnlocked(c.id, c.unlockLevel);
            return `<button class="pill-btn ${act ? 'active' : ''}" data-country-id="${c.id}" style="white-space:nowrap">${c.flag} ${c.city}${ul ? '' : ' 🔒'}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  private renderGarage(): string {
    const car = getCarById(this.garageCarId);
    const ownership = this.save.data.cars[car.id];
    const cust = ownership.customization;
    const up = ownership.upgrades;
    const stats = getEffectiveStats(car, up);

    let tabHtml = '';
    if (this.garageTab === 'paint') {
      tabHtml = `
        <div class="screen-subtitle">PAINT COLORS</div>
        <div class="swatch-grid">
          ${PAINT_PRESETS.map((p) => `<button class="swatch ${cust.paintColor.toLowerCase() === p.hex.toLowerCase() ? 'active' : ''}" data-paint="${p.hex}" title="${p.name}" style="background:${p.hex}"></button>`).join('')}
        </div>
        <label class="screen-subtitle" style="margin-top:6px">Custom Paint Color</label>
        <input type="color" id="garage-custom-paint" value="${cust.paintColor}" style="width:100%;height:34px;border:none;background:none;cursor:pointer"/>
        <div class="screen-subtitle" style="margin-top:6px">FINISH</div>
        <div class="option-grid">
          ${(['metallic', 'gloss', 'matte', 'chrome'] as const)
            .map((f) => `<button class="pill-btn ${cust.paintFinish === f ? 'active' : ''}" data-finish="${f}">${f}</button>`)
            .join('')}
        </div>
      `;
    } else if (this.garageTab === 'wheels') {
      tabHtml = `
        <div class="screen-subtitle">RIM DESIGN</div>
        <div class="option-grid">
          ${([
            ['sport5', 'Sport 5-Spoke'],
            ['mesh', 'Mesh Classic'],
            ['turbo', 'Turbo Fan'],
            ['splity', 'Split-Y'],
            ['blade', 'Forged Blade'],
          ] as Array<[RimStyle, string]>)
            .map(([id, label]) => `<button class="pill-btn ${cust.rimStyle === id ? 'active' : ''}" data-rim-style="${id}">${label}</button>`)
            .join('')}
        </div>
        <div class="screen-subtitle" style="margin-top:8px">RIM FINISH</div>
        <div class="swatch-grid">
          ${RIM_COLORS.map((r) => `<button class="swatch ${cust.rimColor.toLowerCase() === r.hex.toLowerCase() ? 'active' : ''}" data-rim-color="${r.hex}" title="${r.name}" style="background:${r.hex}"></button>`).join('')}
        </div>
      `;
    } else if (this.garageTab === 'spoiler') {
      tabHtml = `
        <div class="screen-subtitle">AERODYNAMIC SPOILER</div>
        <div class="option-grid">
          ${([
            ['none', 'Factory Clean'],
            ['lip', 'Carbon Lip'],
            ['gt', 'GT Rear Wing'],
            ['swan', 'Swan-Neck Race'],
          ] as Array<[SpoilerStyle, string]>)
            .map(([id, label]) => `<button class="pill-btn ${cust.spoiler === id ? 'active' : ''}" data-spoiler="${id}">${label}</button>`)
            .join('')}
        </div>
      `;
    } else if (this.garageTab === 'neon') {
      tabHtml = `
        <div class="screen-subtitle">UNDERGLOW NEON</div>
        <button class="btn ${cust.neonEnabled ? 'btn-gold' : ''}" id="btn-neon-toggle">${cust.neonEnabled ? 'NEON ON' : 'NEON OFF'}</button>
        <div class="swatch-grid" style="margin-top:8px">
          ${NEON_COLORS.map((n) => `<button class="swatch ${cust.neonColor.toLowerCase() === n.hex.toLowerCase() ? 'active' : ''}" data-neon-color="${n.hex}" title="${n.name}" style="background:${n.hex}"></button>`).join('')}
        </div>
      `;
    } else if (this.garageTab === 'interior') {
      tabHtml = `
        <div class="screen-subtitle">CABIN LEATHER &amp; TRIM</div>
        <div class="swatch-grid">
          ${INTERIOR_COLORS.map((c) => `<button class="swatch ${cust.interiorColor.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''}" data-interior="${c.hex}" title="${c.name}" style="background:${c.hex}"></button>`).join('')}
        </div>
        <div class="screen-subtitle" style="margin-top:10px">WINDOW TINT (${Math.round(cust.windowTint * 100)}%)</div>
        <input type="range" id="garage-tint" min="0.1" max="0.95" step="0.05" value="${cust.windowTint}"/>
      `;
    } else if (this.garageTab === 'upgrades') {
      tabHtml = (Object.keys(UPGRADE_INFO) as Array<keyof CarUpgrades>)
        .map((key) => {
          const info = UPGRADE_INFO[key];
          const lvl = up[key];
          const cost = getUpgradeCost(key, lvl, car.price);
          const maxed = lvl >= 5;
          return `
            <div class="upgrade-card">
              <div>
                <div style="font-family:var(--font-ui);font-weight:700;font-size:13px">${info.label}</div>
                <div style="font-size:10px;color:var(--text-secondary)">${info.desc}</div>
                <div class="pips">${[1, 2, 3, 4, 5].map((i) => `<div class="pip ${i <= lvl ? 'on' : ''}"></div>`).join('')}</div>
              </div>
              <button class="btn ${maxed ? '' : 'btn-gold'}" data-upgrade="${key}" ${!ownership.owned || maxed ? 'disabled' : ''} style="padding:6px 9px;font-size:11px;min-width:74px">
                ${maxed ? 'MAX' : this.fmtCoins(cost)}
              </button>
            </div>
          `;
        })
        .join('');
    }

    return `
      <div class="garage-screen">
        <div class="garage-body">
          <aside class="garage-panel">
            <div class="garage-car-switcher">
              <button class="btn btn-icon" id="btn-car-prev">‹</button>
              <div style="text-align:center">
                <div class="tier-tag">${car.tier} · ${CARS.findIndex((c) => c.id === car.id) + 1}/${CARS.length}</div>
                <div style="font-family:var(--font-display);font-size:17px;margin-top:3px">${car.name}</div>
                <div style="font-size:11px;color:var(--text-muted)">${car.inspiredLabel}</div>
              </div>
              <button class="btn btn-icon" id="btn-car-next">›</button>
            </div>
            <p style="font-size:12px;color:var(--text-secondary);line-height:1.4">${car.description}</p>

            <div class="spec-row"><div class="spec-label"><span>TOP SPEED</span><strong>${stats.topSpeed} KM/H</strong></div><div class="spec-bar"><div class="spec-fill" style="width:${Math.min(100, stats.topSpeed / 4.6)}%"></div></div></div>
            <div class="spec-row"><div class="spec-label"><span>ACCELERATION</span><strong>${stats.acceleration}</strong></div><div class="spec-bar"><div class="spec-fill" style="width:${stats.acceleration}%"></div></div></div>
            <div class="spec-row"><div class="spec-label"><span>HANDLING</span><strong>${stats.handling}</strong></div><div class="spec-bar"><div class="spec-fill" style="width:${stats.handling}%"></div></div></div>
            <div class="spec-row"><div class="spec-label"><span>BRAKING</span><strong>${stats.braking}</strong></div><div class="spec-bar"><div class="spec-fill" style="width:${stats.braking}%"></div></div></div>
            <div class="spec-row"><div class="spec-label"><span>NITRO</span><strong>${stats.nitro}</strong></div><div class="spec-bar"><div class="spec-fill" style="width:${stats.nitro}%"></div></div></div>

            <div style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-secondary);font-family:var(--font-tech);margin-top:4px">
              <span>${car.horsepower} HP</span>
              <span>${car.weightKg} KG</span>
              <span>${car.engine.toUpperCase()}</span>
            </div>

            ${
              ownership.owned
                ? `<button class="btn btn-gold" id="btn-car-select" ${this.save.data.selectedCarId === car.id ? 'disabled' : ''}>
                    ${this.save.data.selectedCarId === car.id ? 'ACTIVE VEHICLE' : 'SELECT CAR'}
                  </button>`
                : `<button class="btn btn-gold" id="btn-car-buy">BUY · ${this.fmtCoins(car.price)} COINS</button>`
            }
          </aside>

          <div class="garage-center-controls">
            <button class="pill-btn ${this.garageAutoRot ? 'active' : ''}" id="btn-rot-toggle">360° AUTO</button>
            <button class="pill-btn" data-cam-preset="front">FRONT</button>
            <button class="pill-btn" data-cam-preset="side">SIDE</button>
            <button class="pill-btn" data-cam-preset="rear">REAR</button>
            <button class="pill-btn" data-cam-preset="interior">INTERIOR</button>
            <button class="pill-btn" data-cam-preset="top">TOP</button>
          </div>

          <aside class="garage-panel">
            <div class="garage-tabs">
              ${(['paint', 'wheels', 'spoiler', 'neon', 'interior', 'upgrades'] as GarageTab[])
                .map((t) => `<button class="tab-btn ${this.garageTab === t ? 'active' : ''}" data-gtab="${t}">${t}</button>`)
                .join('')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
              ${tabHtml}
            </div>
            ${!ownership.owned ? `<div class="ad-notice" style="margin-top:auto">Preview mode: buy this car to save customizations and race it on the road.</div>` : ''}
          </aside>
        </div>
      </div>
    `;
  }

  private renderCollection(): string {
    const filtered = this.collectionTier === 'All' ? CARS : CARS.filter((c) => c.tier === this.collectionTier);
    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">SUPERCAR COLLECTION</div>
            <div class="screen-subtitle">${CARS.length} unique luxury &amp; hypercars inspired by the world's finest automotive icons</div>
          </div>
          <div class="filter-bar">
            ${(['All', 'Sport', 'Super', 'Hyper', 'Legend'] as const)
              .map((t) => `<button class="pill-btn ${this.collectionTier === t ? 'active' : ''}" data-col-tier="${t}">${t}</button>`)
              .join('')}
          </div>
        </div>
        <div class="car-grid">
          ${filtered
            .map((c) => {
              const owned = this.save.data.cars[c.id]?.owned;
              const selected = this.save.data.selectedCarId === c.id;
              const cust = this.save.getCarCustomization(c.id);
              const stats = getEffectiveStats(c, this.save.getCarUpgrades(c.id));
              return `
                <div class="car-card ${selected ? 'selected' : ''}">
                  <div class="car-swatch-bar" style="background:linear-gradient(90deg, ${cust.paintColor}, ${c.caliperColor})"></div>
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <span class="tier-tag">${c.tier}</span>
                    <span style="font-size:11px;font-family:var(--font-tech);color:${owned ? 'var(--accent-green)' : 'var(--gold-300)'}">${
                      selected ? 'EQUIPPED' : owned ? 'OWNED' : this.fmtCoins(c.price)
                    }</span>
                  </div>
                  <div style="font-family:var(--font-display);font-size:17px">${c.name}</div>
                  <div style="font-size:11px;color:var(--text-muted)">${c.brand} · ${c.inspiredLabel}</div>
                  <div style="font-family:var(--font-tech);font-size:11px;color:var(--text-secondary)">${stats.topSpeed} KM/H · ${c.horsepower} HP · ${c.engine.toUpperCase()}</div>
                  <button class="btn ${selected ? '' : 'btn-gold'}" data-inspect-car="${c.id}" style="margin-top:auto">
                    ${owned ? 'INSPECT / DRIVE' : 'VIEW IN GARAGE'}
                  </button>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  private renderLevels(): string {
    const levels = LEVELS.filter((l) => l.tier === this.levelTierFilter);
    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">100 RACING LEVELS</div>
            <div class="screen-subtitle">Every level features a minimum 10,000m track, dynamic weather, checkpoints, and championship finals every 10th stage</div>
          </div>
          <div class="stat-chip">UNLOCKED: ${this.save.data.highestUnlockedLevel} / 100</div>
        </div>

        <div class="filter-bar">
          ${LEVEL_TIERS.map((t) => `<button class="pill-btn ${this.levelTierFilter === t ? 'active' : ''}" data-lvl-tier="${t}">${t}</button>`).join('')}
        </div>

        <div class="levels-grid">
          ${levels
            .map((l) => {
              const unlocked = l.number <= this.save.data.highestUnlockedLevel;
              const stars = this.save.data.levelStars[l.number] ?? 0;
              const c = getCountryById(l.countryId);
              return `
                <button class="level-card ${l.isChampionship ? 'championship' : ''} ${unlocked ? '' : 'locked'}" data-play-level="${l.number}" ${unlocked ? '' : 'disabled'}>
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <span class="level-num">${l.number}</span>
                    <span class="stars-row">${unlocked ? this.renderStars(stars) : '🔒'}</span>
                  </div>
                  <div style="font-family:var(--font-ui);font-weight:700;font-size:14px">${l.isChampionship ? '🏆 ' : ''}${l.title}</div>
                  <div style="font-size:11px;color:var(--text-secondary)">${c.flag} ${c.city} · ${(l.distance / 1000).toFixed(1)} KM</div>
                  <div style="font-size:10px;font-family:var(--font-tech);color:var(--gold-400);text-transform:uppercase">${l.mode.replace('_', ' ')} · ${l.weather.replace('_', ' ')}</div>
                  <div style="font-size:11px;color:var(--gold-300);margin-top:auto">+${this.fmtCoins(l.rewardCoins)} COINS</div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;
  }

  private renderModes(): string {
    const modes: Array<{ id: RaceMode; title: string; desc: string; meta: string }> = [
      { id: 'career', title: 'Career Mode', desc: `Continue your campaign at Level ${this.save.data.highestUnlockedLevel} with escalating difficulty across 20 countries.`, meta: `100 LEVELS · >=10 KM` },
      { id: 'world_tour', title: 'World Tour Mode', desc: 'Pick any of the 20 global destinations on the interactive world map with custom weather & time.', meta: `20 COUNTRIES` },
      { id: 'endless', title: 'Endless Highway', desc: 'Infinite high-speed highway sprint. Dodge traffic, chain near-misses, and chase your distance record.', meta: `NO FINISH LINE` },
      { id: 'time_trial', title: 'Time Trial', desc: 'Pure solo velocity against the clock through checkpoints under intense pressure.', meta: `BEAT THE CLOCK` },
      { id: 'drift', title: 'Drift Challenge', desc: 'Throw your supercar sideways around sweeping corners and rack up huge drift multipliers.', meta: `TARGET: 2,500 PTS` },
      { id: 'traffic', title: 'Traffic Racing', desc: 'Weave through dense multi-lane highway traffic at extreme speed for near-miss combos.', meta: `MAX TRAFFIC` },
      { id: 'championship', title: 'Championship Mode', desc: 'Battle 5 elite supercar rivals in a high-stakes night championship for massive coin payouts.', meta: `1ST PLACE TO WIN` },
      { id: 'police_chase', title: 'Police Chase', desc: 'Outrun flashing interceptor cruisers while navigating heavy traffic and high-speed curves.', meta: `DO NOT GET BUSTED` },
      { id: 'duel', title: 'Shadow Ghost Duel', desc: 'Head-to-head sprint against a translucent Shadow Ghost pace car (offline local rival duel).', meta: `1v1 GHOST RIVAL` },
    ];

    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">SELECT RACING MODE</div>
            <div class="screen-subtitle">9 fully playable racing modes using your equipped ${getCarById(this.save.data.selectedCarId).name}</div>
          </div>
          <button class="btn btn-gold" id="btn-quick-race">${ICONS.play} QUICK PLAY LEVEL ${this.save.data.highestUnlockedLevel}</button>
        </div>
        <div class="modes-grid">
          ${modes
            .map(
              (m) => `
              <div class="mode-card" data-launch-mode="${m.id}">
                <span class="tier-tag" style="align-self:flex-start">${m.meta}</span>
                <h3>${m.title}</h3>
                <p>${m.desc}</p>
                <button class="btn btn-gold" style="margin-top:auto">${ICONS.play} LAUNCH</button>
              </div>
            `,
            )
            .join('')}
        </div>
      </div>
    `;
  }

  private renderMissions(): string {
    const renderList = (cat: 'mission' | 'achievement') =>
      MISSIONS.filter((m) => m.category === cat)
        .map((m) => {
          const prog = this.save.getMissionProgress(m);
          const pct = Math.min(100, Math.round((prog / m.target) * 100));
          const claimed = this.save.data.claimedMissions.includes(m.id);
          const ready = prog >= m.target && !claimed;
          return `
            <div class="mission-card">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <strong style="font-family:var(--font-ui);font-size:15px">${m.title}</strong>
                <span class="tier-tag">+${this.fmtCoins(m.rewardCoins)}</span>
              </div>
              <div style="font-size:12px;color:var(--text-secondary)">${m.description}</div>
              <div class="spec-bar"><div class="spec-fill" style="width:${pct}%"></div></div>
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-family:var(--font-tech);font-size:11px;color:var(--text-secondary)">${prog.toLocaleString()} / ${m.target.toLocaleString()}</span>
                <button class="btn ${ready ? 'btn-gold' : ''}" data-claim-mission="${m.id}" ${ready ? '' : 'disabled'} style="padding:5px 12px;font-size:11px">
                  ${claimed ? 'CLAIMED' : ready ? 'CLAIM REWARD' : 'IN PROGRESS'}
                </button>
              </div>
            </div>
          `;
        })
        .join('');

    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">MISSIONS &amp; ACHIEVEMENTS</div>
            <div class="screen-subtitle">Complete racing objectives to earn massive coin bonuses</div>
          </div>
        </div>
        <h3 style="font-family:var(--font-tech);font-size:12px;letter-spacing:0.2em;color:var(--gold-400)">ACTIVE MISSIONS</h3>
        <div class="mission-list">${renderList('mission')}</div>
        <h3 style="font-family:var(--font-tech);font-size:12px;letter-spacing:0.2em;color:var(--gold-400);margin-top:10px">CAREER ACHIEVEMENTS</h3>
        <div class="mission-list">${renderList('achievement')}</div>
      </div>
    `;
  }

  private renderDailyRewards(): string {
    const canClaim = this.save.canClaimDailyReward();
    const nextDay = this.save.getNextDailyDay();
    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">DAILY LOGIN REWARDS</div>
            <div class="screen-subtitle">Return every day to build your streak and unlock the Day 7 Hyper Jackpot</div>
          </div>
          <div class="stat-chip">STREAK: DAY ${this.save.data.dailyStreak || 0}</div>
        </div>

        <div class="daily-grid">
          ${DAILY_REWARDS.map((r) => {
            const claimed = r.day < nextDay || (!canClaim && r.day === this.save.data.dailyStreak);
            const today = canClaim && r.day === nextDay;
            return `
              <div class="daily-card ${claimed ? 'claimed' : ''} ${today ? 'today' : ''}">
                <div class="tier-tag">DAY ${r.day}</div>
                <div style="font-size:26px">${r.day === 7 ? '🏆' : '🪙'}</div>
                <div style="font-family:var(--font-tech);font-size:15px;color:var(--gold-300)">+${this.fmtCoins(r.coins)}</div>
                <div style="font-size:11px;color:var(--text-secondary)">${r.label}</div>
                <div style="font-size:10px;font-family:var(--font-tech);color:${claimed ? 'var(--accent-green)' : today ? 'var(--gold-300)' : 'var(--text-muted)'}">${claimed ? 'CLAIMED' : today ? 'READY' : 'LOCKED'}</div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex;justify-content:center;margin-top:14px">
          <button class="btn btn-gold" id="btn-claim-daily" ${canClaim ? '' : 'disabled'} style="padding:14px 36px;font-size:16px">
            ${canClaim ? `CLAIM DAY ${nextDay} REWARD` : 'COME BACK TOMORROW'}
          </button>
        </div>
      </div>
    `;
  }

  private renderWatchAd(): string {
    const remainingToday = Math.max(0, this.ads.config.dailyAdLimit - this.save.data.adsWatchedToday);
    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">WATCH AD &amp; EARN REWARDS</div>
            <div class="screen-subtitle">Voluntary rewarded video ads grant verified in-game coin bonuses</div>
          </div>
          <div class="stat-chip">${remainingToday} / ${this.ads.config.dailyAdLimit} AVAILABLE TODAY</div>
        </div>

        <div class="modal-card" style="margin:14px auto;max-width:560px">
          <div style="font-size:44px">🎬</div>
          <h2 style="font-family:var(--font-display);font-size:26px;color:var(--gold-300)">+${this.fmtCoins(this.ads.config.rewardedCoins)} COINS</h2>
          <p style="font-size:14px;color:var(--text-secondary);line-height:1.5">
            Watch a complete short rewarded advertisement to earn instant in-game coins for new supercars, upgrades, and destinations.
            Ads are <strong>never</strong> shown during active driving.
          </p>
          <button class="btn btn-gold" id="btn-start-rewarded-ad" ${remainingToday <= 0 ? 'disabled' : ''} style="padding:14px 28px;font-size:16px">
            ${ICONS.video} WATCH AD &amp; EARN +${this.fmtCoins(this.ads.config.rewardedCoins)}
          </button>
          <div class="ad-notice">
            <strong>Advertising Integration Notice (${this.ads.config.testMode ? 'Test Mode Active' : 'Live Mode'}):</strong><br/>
            AdMob Unit: <code>${this.ads.config.rewardedUnitId}</code><br/>
            Real advertising revenue is paid to the approved publisher account under AdMob policies—not automatically to players. Players receive verified in-game coin rewards upon completing each voluntary video.
          </div>
        </div>
      </div>
    `;
  }

  private renderAdPlaybackModal(): string {
    const st = this.adModalState!;
    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <span class="ad-tag" style="align-self:center">${this.ads.config.testMode ? 'ADMOB TEST REWARDED VIDEO' : 'REWARDED VIDEO'}</span>
          ${
            st.loading
              ? `<h2 style="font-family:var(--font-tech);color:var(--gold-300)">LOADING AD...</h2>
                 <p style="font-size:13px;color:var(--text-secondary)">Requesting rewarded unit ${this.ads.config.rewardedUnitId}</p>`
              : `<h2 style="font-family:var(--font-tech);font-size:44px;color:var(--gold-300)">${st.remaining}s</h2>
                 <p style="font-size:14px;color:var(--text-secondary)">${st.message}</p>
                 <div class="spec-bar"><div class="spec-fill" style="width:${((st.total - st.remaining) / Math.max(1, st.total)) * 100}%"></div></div>`
          }
          <button class="btn" id="btn-cancel-ad">CLOSE EARLY (NO REWARD)</button>
        </div>
      </div>
    `;
  }

  private renderSettings(): string {
    const s = this.save.data.settings;
    return `
      <div class="overlay-screen">
        <div class="screen-header">
          <div>
            <div class="screen-title">SETTINGS</div>
            <div class="screen-subtitle">Optimize graphics for Android mobile or Windows PC, tune audio, and pick your preferred controls</div>
          </div>
        </div>

        <div class="settings-grid">
          <div class="setting-card">
            <label for="set-music">Music Volume (${Math.round(s.musicVolume * 100)}%)</label>
            <input type="range" id="set-music" min="0" max="1" step="0.05" value="${s.musicVolume}"/>
            <label for="set-sfx">SFX &amp; Engine Volume (${Math.round(s.sfxVolume * 100)}%)</label>
            <input type="range" id="set-sfx" min="0" max="1" step="0.05" value="${s.sfxVolume}"/>
          </div>

          <div class="setting-card">
            <label for="set-gfx">Graphics Quality</label>
            <select id="set-gfx">
              ${(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[])
                .map((g) => `<option value="${g}" ${s.graphics === g ? 'selected' : ''}>${g.toUpperCase()}</option>`)
                .join('')}
            </select>
            <label for="set-cam">Default Camera</label>
            <select id="set-cam">
              <option value="chase" ${s.defaultCamera === 'chase' ? 'selected' : ''}>Third-Person Chase</option>
              <option value="cockpit" ${s.defaultCamera === 'cockpit' ? 'selected' : ''}>First-Person Cockpit</option>
              <option value="rear" ${s.defaultCamera === 'rear' ? 'selected' : ''}>Rear View</option>
            </select>
          </div>

          <div class="setting-card">
            <label for="set-ctrl">Touch Control Style</label>
            <select id="set-ctrl">
              <option value="keyboard" ${s.controlScheme === 'keyboard' ? 'selected' : ''}>PC Keyboard (WASD / Arrows)</option>
              <option value="arrows" ${s.controlScheme === 'arrows' ? 'selected' : ''}>Left / Right Touch Buttons</option>
              <option value="wheel" ${s.controlScheme === 'wheel' ? 'selected' : ''}>Interactive Steering Wheel</option>
            </select>
            <label for="set-touch">On-Screen Controls</label>
            <select id="set-touch">
              <option value="auto" ${s.showTouchControls === 'auto' ? 'selected' : ''}>Auto (Touch Devices)</option>
              <option value="on" ${s.showTouchControls === 'on' ? 'selected' : ''}>Always Show</option>
              <option value="off" ${s.showTouchControls === 'off' ? 'selected' : ''}>Always Hide</option>
            </select>
          </div>

          <div class="setting-card">
            <label for="set-units">Speed Units</label>
            <select id="set-units">
              <option value="kmh" ${s.units === 'kmh' ? 'selected' : ''}>KM/H</option>
              <option value="mph" ${s.units === 'mph' ? 'selected' : ''}>MPH</option>
            </select>
            <label style="display:flex;align-items:center;gap:8px;margin-top:6px;cursor:pointer">
              <input type="checkbox" id="set-auto-gas" ${s.autoAccelerate ? 'checked' : ''}/>
              Auto-Accelerate (Mobile Friendly)
            </label>
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
              <input type="checkbox" id="set-minimap" ${s.showMinimap ? 'checked' : ''}/>
              Show Radar / Mini-Map
            </label>
          </div>

          <div class="setting-card">
            <label>Display &amp; Controls Guide</label>
            <div style="font-size:12px;color:var(--text-secondary);line-height:1.5">
              <strong>PC:</strong> W/↑ Gas · S/↓ Brake · A/D or ←/→ Steer · Space Handbrake · Shift/N Nitro · C Camera · Q/E Rear Look · R Reset · P/Esc Pause
            </div>
            <button class="btn" id="btn-fullscreen">TOGGLE FULLSCREEN</button>
          </div>

          <div class="setting-card">
            <label>Save Data</label>
            <div style="font-size:12px;color:var(--text-secondary)">Progress auto-saves locally after every race, purchase, upgrade, and reward claim.</div>
            <button class="btn btn-danger" id="btn-reset-save">RESET ALL PROGRESS</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderHudShell(): string {
    const s = this.save.data.settings;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const showTouch = s.showTouchControls === 'on' || (s.showTouchControls === 'auto' && isTouch);
    const useWheel = s.controlScheme === 'wheel';

    return `
      <div class="hud-layer">
        <div class="hud-top">
          <div class="hud-box">
            <div class="hud-pos" id="hud-pos">P1 <span id="hud-total">/ 1</span></div>
            <div class="hud-meta-line" id="hud-weather" style="color:var(--gold-400);font-size:9px;margin-top:2px">SUNNY</div>
            <div class="police-alert" id="hud-police" style="display:none">POLICE PURSUIT</div>
          </div>

          <div class="hud-progress-wrap">
            <div class="hud-meta-line" id="hud-meta">0 / 10,000 M · 00:00.0</div>
            <div class="hud-progress-bar"><div class="hud-progress-fill" id="hud-dist-fill" style="width:0%"></div></div>
          </div>

          <div class="hud-top-actions">
            <button class="btn btn-icon" id="hud-cam" title="Switch Camera (C)">${ICONS.camera}</button>
            <button class="btn btn-icon" id="hud-pause" title="Pause (P)">${ICONS.pause}</button>
          </div>
        </div>

        <div class="hud-center-alert">
          <div class="countdown-text" id="hud-countdown"></div>
          <div class="drift-popup" id="hud-drift"></div>
          <div class="checkpoint-popup" id="hud-cp" style="display:none"></div>
        </div>

        <div class="hud-bottom" style="${showTouch ? 'margin-bottom:104px' : ''}">
          <div class="hud-cluster">
            ${
              s.showMinimap
                ? `<div class="radar-box" id="hud-radar">
                     <div class="radar-lane" style="left:25%"></div>
                     <div class="radar-lane" style="left:50%"></div>
                     <div class="radar-lane" style="left:75%"></div>
                     <div class="radar-dot player"></div>
                   </div>`
                : ''
            }
          </div>

          <div class="speedo-card">
            <div class="speedo-top">
              <div>
                <div class="speed-num" id="hud-speed">0</div>
                <div class="speed-unit">${s.units === 'mph' ? 'MPH' : 'KM/H'}</div>
              </div>
              <div class="gear-badge" id="hud-gear">1</div>
            </div>
            <div class="gauge-stack">
              <div class="gauge-row"><span>RPM</span><div class="gauge-track"><div class="gauge-fill" id="hud-rpm" style="width:15%;background:linear-gradient(90deg,#f0cf65,#ef233c)"></div></div></div>
              <div class="gauge-row"><span>NOS</span><div class="gauge-track"><div class="gauge-fill" id="hud-nitro" style="width:100%;background:linear-gradient(90deg,#00a6fb,#00f5d4)"></div></div></div>
              <div class="gauge-row"><span>FUEL</span><div class="gauge-track"><div class="gauge-fill" id="hud-fuel" style="width:100%;background:#10b981"></div></div></div>
              <div class="gauge-row"><span>BODY</span><div class="gauge-track"><div class="gauge-fill" id="hud-health" style="width:100%;background:#f59e0b"></div></div></div>
            </div>
          </div>
        </div>
      </div>

      ${
        showTouch
          ? `<div class="touch-controls">
               <div class="touch-group">
                 ${
                   useWheel
                     ? `<div class="steering-wheel-pad" id="touch-wheel"><div class="wheel-spoke"></div><div class="wheel-top-mark"></div></div>`
                     : `<button class="touch-btn" id="touch-left">◄</button>
                        <button class="touch-btn" id="touch-right">►</button>`
                 }
               </div>
               <div class="touch-group">
                 <button class="touch-btn nitro" id="touch-nitro">NOS</button>
                 <button class="touch-btn" id="touch-handbrake">DRIFT</button>
                 <button class="touch-btn brake" id="touch-brake">BRK</button>
                 <button class="touch-btn gas" id="touch-gas">GAS</button>
               </div>
             </div>`
          : ''
      }
    `;
  }

  updateHud(hud: HudSnapshot): void {
    if (this.screen !== 'race') return;
    if (!this.hudRefs.speed) {
      this.hudRefs = {
        pos: this.root.querySelector('#hud-pos') ?? undefined,
        total: this.root.querySelector('#hud-total') ?? undefined,
        distFill: this.root.querySelector('#hud-dist-fill') ?? undefined,
        meta: this.root.querySelector('#hud-meta') ?? undefined,
        speed: this.root.querySelector('#hud-speed') ?? undefined,
        gear: this.root.querySelector('#hud-gear') ?? undefined,
        rpmFill: this.root.querySelector('#hud-rpm') ?? undefined,
        nitroFill: this.root.querySelector('#hud-nitro') ?? undefined,
        fuelFill: this.root.querySelector('#hud-fuel') ?? undefined,
        healthFill: this.root.querySelector('#hud-health') ?? undefined,
        countdown: this.root.querySelector('#hud-countdown') ?? undefined,
        driftPop: this.root.querySelector('#hud-drift') ?? undefined,
        cpPop: this.root.querySelector('#hud-cp') ?? undefined,
        policeBox: this.root.querySelector('#hud-police') ?? undefined,
        radar: this.root.querySelector('#hud-radar') ?? undefined,
        weatherTag: this.root.querySelector('#hud-weather') ?? undefined,
      };
    }

    const useMph = this.save.data.settings.units === 'mph';
    const spd = useMph ? Math.round(hud.speedKmh * 0.621371) : hud.speedKmh;
    if (this.hudRefs.speed) this.hudRefs.speed.textContent = String(spd);
    if (this.hudRefs.gear) this.hudRefs.gear.textContent = String(hud.gear);
    if (this.hudRefs.rpmFill) this.hudRefs.rpmFill.style.width = `${Math.round(hud.rpmNorm * 100)}%`;
    if (this.hudRefs.nitroFill) this.hudRefs.nitroFill.style.width = `${hud.nitro}%`;
    if (this.hudRefs.fuelFill) this.hudRefs.fuelFill.style.width = `${hud.fuel}%`;
    if (this.hudRefs.healthFill) this.hudRefs.healthFill.style.width = `${hud.health}%`;
    if (this.hudRefs.weatherTag) this.hudRefs.weatherTag.textContent = hud.weather;

    if (this.hudRefs.pos) {
      this.hudRefs.pos.innerHTML = hud.totalRacers > 1 ? `P${hud.position} <span>/ ${hud.totalRacers}</span>` : `${hud.driftScore.toLocaleString()} <span>DRIFT</span>`;
    }

    if (this.hudRefs.meta) {
      const distStr = hud.targetDistance > 0
        ? `${hud.distanceMeters.toLocaleString()} / ${hud.targetDistance.toLocaleString()} M`
        : `${hud.distanceMeters.toLocaleString()} M`;
      const timeStr = hud.timeRemaining > 0 ? `⏱ ${this.fmtTime(hud.timeRemaining)}` : this.fmtTime(hud.timeElapsed);
      this.hudRefs.meta.textContent = `${distStr} · ${timeStr}`;
    }
    if (this.hudRefs.distFill) {
      const pct = hud.targetDistance > 0 ? Math.min(100, (hud.distanceMeters / hud.targetDistance) * 100) : (hud.distanceMeters % 1000) / 10;
      this.hudRefs.distFill.style.width = `${pct}%`;
    }

    if (this.hudRefs.countdown) {
      this.hudRefs.countdown.textContent = hud.countdown > 0 ? String(hud.countdown) : hud.goFlash ? 'GO!' : '';
    }
    if (this.hudRefs.driftPop) {
      this.hudRefs.driftPop.textContent = hud.isDrifting ? `DRIFT +${hud.currentDrift}` : '';
    }
    if (this.hudRefs.cpPop) {
      if (hud.checkpointBanner) {
        this.hudRefs.cpPop.style.display = 'inline-block';
        this.hudRefs.cpPop.textContent = hud.checkpointBanner;
      } else {
        this.hudRefs.cpPop.style.display = 'none';
      }
    }
    if (this.hudRefs.policeBox) {
      if (hud.policeDistance >= 0) {
        this.hudRefs.policeBox.style.display = 'block';
        this.hudRefs.policeBox.textContent = hud.bustedProgress > 0 ? `BUSTED ${hud.bustedProgress}%` : `POLICE ${Math.round(hud.policeDistance)}M`;
      } else {
        this.hudRefs.policeBox.style.display = 'none';
      }
    }

    if (this.hudRefs.radar) {
      const dots = hud.radarPoints
        .map((p) => {
          const left = Math.max(8, Math.min(92, 50 + (p.x / 10) * 40));
          const top = Math.max(6, Math.min(94, 56 + (p.z / 110) * 48));
          return `<div class="radar-dot ${p.kind}" style="left:${left}%;top:${top}%"></div>`;
        })
        .join('');
      this.hudRefs.radar.innerHTML = `<div class="radar-lane" style="left:25%"></div><div class="radar-lane" style="left:50%"></div><div class="radar-lane" style="left:75%"></div>${dots}<div class="radar-dot player"></div>`;
    }
  }

  private renderPauseModal(): string {
    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <h2 style="font-family:var(--font-display);font-size:28px;color:var(--gold-300)">RACE PAUSED</h2>
          <button class="btn btn-gold" id="btn-resume-race">${ICONS.play} RESUME</button>
          <button class="btn" id="btn-restart-race">RESTART RACE</button>
          <button class="btn" id="btn-pause-garage">GARAGE</button>
          <button class="btn btn-danger" id="btn-quit-race">MAIN MENU</button>
        </div>
      </div>
    `;
  }

  private renderResultsModal(): string {
    const r = this.lastResult!;
    const hasNextLevel = r.victory && r.config.levelNumber !== undefined && r.config.levelNumber < 100;
    return `
      <div class="modal-backdrop">
        <div class="modal-card">
          <div class="tier-tag" style="align-self:center">${r.config.title}</div>
          <h2 style="font-family:var(--font-display);font-size:32px;color:${r.victory ? 'var(--gold-300)' : 'var(--accent-red)'}">
            ${r.victory ? 'VICTORY' : 'RACE OVER'}
          </h2>
          <p style="font-size:13px;color:var(--text-secondary)">${r.reason}</p>
          <div class="results-stars">${this.renderStars(r.stars)}</div>

          <div class="results-grid">
            <div class="result-stat"><span>Position</span><strong>P${r.position} / ${r.totalRacers}</strong></div>
            <div class="result-stat"><span>Time</span><strong>${this.fmtTime(r.timeSeconds)}</strong></div>
            <div class="result-stat"><span>Distance</span><strong>${r.distanceMeters.toLocaleString()} M</strong></div>
            <div class="result-stat"><span>Top Speed</span><strong>${r.topSpeedKmh} KM/H</strong></div>
            <div class="result-stat"><span>Drift Score</span><strong>${r.driftScore.toLocaleString()}</strong></div>
            <div class="result-stat"><span>Near Misses</span><strong>${r.nearMisses}</strong></div>
          </div>

          <div style="background:rgba(212,175,55,0.12);border:1px solid var(--border-gold);border-radius:8px;padding:12px">
            <div style="font-family:var(--font-ui);font-size:12px;color:var(--gold-100)">REWARD EARNED</div>
            <div style="font-family:var(--font-tech);font-size:24px;color:var(--gold-300)">+${this.fmtCoins(r.totalReward * (this.doubledResult ? 2 : 1))} COINS</div>
            ${r.newLevelUnlocked ? `<div style="font-size:12px;color:var(--accent-green);margin-top:4px">LEVEL ${r.newLevelUnlocked} UNLOCKED!</div>` : ''}
          </div>

          ${
            !this.doubledResult && r.totalReward > 0
              ? `<button class="btn" id="btn-double-ad" style="border-color:var(--gold-400);color:var(--gold-300)">${ICONS.video} WATCH AD TO DOUBLE REWARD (+${this.fmtCoins(r.totalReward)})</button>`
              : ''
          }
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            ${hasNextLevel ? `<button class="btn btn-gold" id="btn-next-level">NEXT LEVEL →</button>` : `<button class="btn btn-gold" id="btn-retry-race">RACE AGAIN</button>`}
            <button class="btn" id="btn-res-menu">MAIN MENU</button>
          </div>
          <button class="btn" id="btn-res-garage">OPEN GARAGE</button>
        </div>
      </div>
    `;
  }

  private launchLevel(levelNumber: number): void {
    const lvl = getLevelByNumber(levelNumber);
    this.save.data.selectedLevel = levelNumber;
    this.save.data.selectedCountryId = lvl.countryId;
    this.save.save();
    this.cb.onStartRace({
      mode: lvl.mode,
      countryId: lvl.countryId,
      levelNumber: lvl.number,
      distance: lvl.distance,
      timeLimit: lvl.timeLimit,
      opponents: lvl.opponents,
      aiSkill: lvl.aiSkill,
      trafficDensity: lvl.trafficDensity,
      weather: lvl.weather,
      timeOfDay: lvl.timeOfDay,
      checkpoints: lvl.checkpoints,
      rewardCoins: lvl.rewardCoins,
      isChampionship: lvl.isChampionship,
      targetDriftScore: lvl.targetDriftScore,
      title: `LEVEL ${lvl.number} · ${lvl.title}`,
    });
  }

  private launchQuickMode(mode: RaceMode): void {
    if (mode === 'career') {
      this.launchLevel(this.save.data.highestUnlockedLevel);
      return;
    }
    if (mode === 'world_tour') {
      this.go('world_tour');
      return;
    }
    const c = getCountryById(this.save.data.selectedCountryId);
    const configs: Record<Exclude<RaceMode, 'career' | 'world_tour'>, ActiveRaceConfig> = {
      endless: { mode: 'endless', countryId: c.id, distance: 0, timeLimit: 0, opponents: 0, aiSkill: 0.8, trafficDensity: 0.72, weather: c.defaultWeather, timeOfDay: c.defaultTime, checkpoints: 0, rewardCoins: 0, title: `ENDLESS · ${c.city.toUpperCase()}` },
      time_trial: { mode: 'time_trial', countryId: c.id, distance: 10000, timeLimit: 185, opponents: 0, aiSkill: 0.8, trafficDensity: 0.38, weather: c.defaultWeather, timeOfDay: 'sunrise', checkpoints: 6, rewardCoins: 2400, title: `TIME TRIAL · ${c.city.toUpperCase()}` },
      drift: { mode: 'drift', countryId: c.id, distance: 10000, timeLimit: 240, opponents: 0, aiSkill: 0.7, trafficDensity: 0.35, weather: 'rain', timeOfDay: 'night', checkpoints: 5, rewardCoins: 2800, targetDriftScore: 2500, title: `DRIFT CHALLENGE · ${c.city.toUpperCase()}` },
      traffic: { mode: 'traffic', countryId: c.id, distance: 10000, timeLimit: 210, opponents: 0, aiSkill: 0.8, trafficDensity: 0.96, weather: c.defaultWeather, timeOfDay: 'day', checkpoints: 5, rewardCoins: 3000, title: `TRAFFIC RUSH · ${c.city.toUpperCase()}` },
      championship: { mode: 'championship', countryId: c.id, distance: 12000, timeLimit: 240, opponents: 5, aiSkill: 0.98, trafficDensity: 0.55, weather: c.defaultWeather, timeOfDay: 'night', checkpoints: 6, rewardCoins: 5500, isChampionship: true, title: `CHAMPIONSHIP · ${c.city.toUpperCase()}` },
      police_chase: { mode: 'police_chase', countryId: c.id, distance: 10000, timeLimit: 210, opponents: 0, aiSkill: 0.92, trafficDensity: 0.7, weather: 'heavy_rain', timeOfDay: 'night', checkpoints: 5, rewardCoins: 3800, title: `POLICE CHASE · ${c.city.toUpperCase()}` },
      duel: { mode: 'duel', countryId: c.id, distance: 10000, timeLimit: 210, opponents: 1, aiSkill: 0.88, trafficDensity: 0.4, weather: c.defaultWeather, timeOfDay: 'sunset', checkpoints: 5, rewardCoins: 3200, title: `SHADOW DUEL · ${c.city.toUpperCase()}` },
    };
    this.cb.onStartRace(configs[mode]);
  }

  private async triggerRewardedAd(rewardCoins: number, onSuccess?: () => void): Promise<void> {
    if (this.screen === 'race') return;
    if (this.ads.getBusy()) return;
    const cancelObj = { cancelled: false };
    this.adModalState = {
      active: true,
      loading: true,
      remaining: 5,
      total: 5,
      message: 'Watch until the timer finishes to verify your reward.',
      reward: rewardCoins,
      cancelObj,
    };
    this.render();

    const res = await this.ads.showRewardedAd({
      rewardCoins,
      durationSec: 5,
      isActiveDriving: false,
      signal: cancelObj,
      onLoad: () => {
        if (this.adModalState) {
          this.adModalState.loading = false;
          this.render();
        }
      },
      onTick: (rem) => {
        if (this.adModalState) {
          this.adModalState.remaining = rem;
          this.render();
        }
      },
    });

    this.adModalState = null;
    if (res.completed && res.verified) {
      this.save.recordAdWatched(res.rewardCoins);
      this.audio.playCash();
      this.toast(`Verified! +${this.fmtCoins(res.rewardCoins)} coins earned`);
      onSuccess?.();
    } else if (res.error) {
      this.toast(res.error);
    }
    this.render();
  }

  private bindEvents(): void {
    const q = (sel: string) => this.root.querySelector(sel);
    const qa = (sel: string) => Array.from(this.root.querySelectorAll(sel));

    q('#btn-top-back')?.addEventListener('click', () => { this.clickSfx(); this.go('menu'); });
    q('#btn-enter-game')?.addEventListener('click', () => { this.clickSfx(); this.go('menu'); });

    // Main Menu
    q('#menu-play')?.addEventListener('click', () => { this.clickSfx(); this.go('modes'); });
    q('#menu-world-tour')?.addEventListener('click', () => { this.clickSfx(); this.go('world_tour'); });
    q('#menu-garage')?.addEventListener('click', () => { this.clickSfx(); this.go('garage', { garageTab: 'paint' }); });
    q('#menu-collection')?.addEventListener('click', () => { this.clickSfx(); this.go('collection'); });
    q('#menu-upgrades')?.addEventListener('click', () => { this.clickSfx(); this.go('garage', { garageTab: 'upgrades' }); });
    q('#menu-levels')?.addEventListener('click', () => { this.clickSfx(); this.go('levels'); });
    q('#menu-missions')?.addEventListener('click', () => { this.clickSfx(); this.go('missions'); });
    q('#menu-daily')?.addEventListener('click', () => { this.clickSfx(); this.go('daily_rewards'); });
    q('#menu-watch-ad')?.addEventListener('click', () => { this.clickSfx(); this.go('watch_ad'); });
    q('#menu-settings')?.addEventListener('click', () => { this.clickSfx(); this.go('settings'); });
    q('#menu-exit')?.addEventListener('click', () => { this.clickSfx(); this.go('title'); });
    q('#btn-banner-watch')?.addEventListener('click', () => { this.clickSfx(); void this.triggerRewardedAd(this.ads.config.rewardedCoins); });

    // World Tour
    qa('[data-country-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-country-id') as BiomeType;
        const c = getCountryById(id);
        this.save.data.selectedCountryId = id;
        this.worldWeather = c.defaultWeather;
        this.worldTime = c.defaultTime;
        this.clickSfx();
        this.render();
      });
    });
    q('#wt-weather')?.addEventListener('change', (e) => {
      this.worldWeather = (e.target as HTMLSelectElement).value as WeatherType;
    });
    q('#wt-time')?.addEventListener('change', (e) => {
      this.worldTime = (e.target as HTMLSelectElement).value as TimeOfDay;
    });
    q('#btn-wt-unlock')?.addEventListener('click', () => {
      const c = getCountryById(this.save.data.selectedCountryId);
      if (this.save.unlockCountry(c.id, c.unlockCost)) {
        this.audio.playCash();
        this.toast(`${c.city} unlocked!`);
        this.render();
      } else {
        this.toast('Not enough coins — win races or watch a rewarded ad!');
      }
    });
    q('#btn-wt-race')?.addEventListener('click', () => {
      this.clickSfx();
      const c = getCountryById(this.save.data.selectedCountryId);
      this.cb.onStartRace({
        mode: 'world_tour',
        countryId: c.id,
        distance: 10500,
        timeLimit: 230,
        opponents: 4,
        aiSkill: Math.min(1.12, 0.62 + c.index * 0.022),
        trafficDensity: 0.55,
        weather: this.worldWeather,
        timeOfDay: this.worldTime,
        checkpoints: 6,
        rewardCoins: 1800 + c.index * 200,
        title: `${c.city.toUpperCase()}, ${c.country.toUpperCase()}`,
      });
    });

    // Garage
    q('#btn-car-prev')?.addEventListener('click', () => {
      this.clickSfx();
      const idx = CARS.findIndex((c) => c.id === this.garageCarId);
      this.garageCarId = CARS[(idx - 1 + CARS.length) % CARS.length].id;
      this.cb.onGarageCarChanged(this.garageCarId);
      this.render();
    });
    q('#btn-car-next')?.addEventListener('click', () => {
      this.clickSfx();
      const idx = CARS.findIndex((c) => c.id === this.garageCarId);
      this.garageCarId = CARS[(idx + 1) % CARS.length].id;
      this.cb.onGarageCarChanged(this.garageCarId);
      this.render();
    });
    q('#btn-car-select')?.addEventListener('click', () => {
      this.clickSfx();
      this.save.selectCar(this.garageCarId);
      this.toast('Vehicle equipped!');
      this.render();
    });
    q('#btn-car-buy')?.addEventListener('click', () => {
      const res = this.save.buyCar(this.garageCarId);
      if (res.ok) {
        this.audio.playCash();
        this.toast(`${getCarById(this.garageCarId).name} purchased!`);
        this.render();
      } else {
        this.toast(res.reason ?? 'Cannot purchase');
      }
    });
    q('#btn-rot-toggle')?.addEventListener('click', () => {
      this.clickSfx();
      this.garageAutoRot = !this.garageAutoRot;
      this.cb.onGarageAutoRotate(this.garageAutoRot);
      this.render();
    });
    qa('[data-cam-preset]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.garageAutoRot = false;
        this.cb.onGarageCameraPreset(el.getAttribute('data-cam-preset') as 'front' | 'rear' | 'side' | 'interior' | 'top');
        this.render();
      });
    });
    qa('[data-gtab]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.garageTab = el.getAttribute('data-gtab') as GarageTab;
        this.render();
      });
    });
    qa('[data-paint]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { paintColor: el.getAttribute('data-paint')! });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    q('#garage-custom-paint')?.addEventListener('input', (e) => {
      this.save.updateCustomization(this.garageCarId, { paintColor: (e.target as HTMLInputElement).value });
      this.cb.onGarageCarChanged(this.garageCarId);
    });
    qa('[data-finish]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { paintFinish: el.getAttribute('data-finish') as 'metallic' | 'matte' | 'gloss' | 'chrome' });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    qa('[data-rim-style]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { rimStyle: el.getAttribute('data-rim-style') as RimStyle });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    qa('[data-rim-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { rimColor: el.getAttribute('data-rim-color')! });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    qa('[data-spoiler]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { spoiler: el.getAttribute('data-spoiler') as SpoilerStyle });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    q('#btn-neon-toggle')?.addEventListener('click', () => {
      this.clickSfx();
      const cur = this.save.getCarCustomization(this.garageCarId).neonEnabled;
      this.save.updateCustomization(this.garageCarId, { neonEnabled: !cur });
      this.cb.onGarageCarChanged(this.garageCarId);
      this.render();
    });
    qa('[data-neon-color]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { neonColor: el.getAttribute('data-neon-color')!, neonEnabled: true });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    qa('[data-interior]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.save.updateCustomization(this.garageCarId, { interiorColor: el.getAttribute('data-interior')! });
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });
    q('#garage-tint')?.addEventListener('input', (e) => {
      this.save.updateCustomization(this.garageCarId, { windowTint: Number((e.target as HTMLInputElement).value) });
      this.cb.onGarageCarChanged(this.garageCarId);
    });
    qa('[data-upgrade]').forEach((el) => {
      el.addEventListener('click', () => {
        const key = el.getAttribute('data-upgrade') as keyof CarUpgrades;
        const car = getCarById(this.garageCarId);
        const curLvl = this.save.getCarUpgrades(car.id)[key];
        const cost = getUpgradeCost(key, curLvl, car.price);
        if (this.save.upgradeCar(car.id, key, cost)) {
          this.audio.playCash();
          this.toast(`${UPGRADE_INFO[key].label} upgraded to Stage ${curLvl + 1}!`);
          this.render();
        } else {
          this.toast('Not enough coins for upgrade.');
        }
      });
    });

    // Collection
    qa('[data-col-tier]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.collectionTier = el.getAttribute('data-col-tier') as typeof this.collectionTier;
        this.render();
      });
    });
    qa('[data-inspect-car]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.garageCarId = el.getAttribute('data-inspect-car')!;
        if (this.save.data.cars[this.garageCarId]?.owned) this.save.selectCar(this.garageCarId);
        this.screen = 'garage';
        this.cb.onScreenChanged('garage');
        this.cb.onGarageCarChanged(this.garageCarId);
        this.render();
      });
    });

    // Levels
    qa('[data-lvl-tier]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.levelTierFilter = el.getAttribute('data-lvl-tier') as LevelTier;
        this.render();
      });
    });
    qa('[data-play-level]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.launchLevel(Number(el.getAttribute('data-play-level')));
      });
    });

    // Modes
    q('#btn-quick-race')?.addEventListener('click', () => { this.clickSfx(); this.launchLevel(this.save.data.highestUnlockedLevel); });
    qa('[data-launch-mode]').forEach((el) => {
      el.addEventListener('click', () => {
        this.clickSfx();
        this.launchQuickMode(el.getAttribute('data-launch-mode') as RaceMode);
      });
    });

    // Missions
    qa('[data-claim-mission]').forEach((el) => {
      el.addEventListener('click', () => {
        const coins = this.save.claimMission(el.getAttribute('data-claim-mission')!);
        if (coins > 0) {
          this.audio.playCash();
          this.toast(`Mission complete! +${this.fmtCoins(coins)} coins`);
          this.render();
        }
      });
    });

    // Daily Rewards
    q('#btn-claim-daily')?.addEventListener('click', () => {
      const res = this.save.claimDailyReward();
      if (res) {
        this.audio.playCash();
        this.toast(`Day ${res.day} reward claimed! +${this.fmtCoins(res.coins)} coins`);
        this.render();
      }
    });

    // Watch Ad
    q('#btn-start-rewarded-ad')?.addEventListener('click', () => {
      this.clickSfx();
      void this.triggerRewardedAd(this.ads.config.rewardedCoins);
    });
    q('#btn-cancel-ad')?.addEventListener('click', () => {
      if (this.adModalState) this.adModalState.cancelObj.cancelled = true;
    });

    // Settings
    q('#set-music')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.save.updateSettings({ musicVolume: v });
      this.cb.onAudioChange(v, this.save.data.settings.sfxVolume);
    });
    q('#set-sfx')?.addEventListener('input', (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      this.save.updateSettings({ sfxVolume: v });
      this.cb.onAudioChange(this.save.data.settings.musicVolume, v);
    });
    q('#set-gfx')?.addEventListener('change', (e) => {
      const g = (e.target as HTMLSelectElement).value as GraphicsQuality;
      this.save.updateSettings({ graphics: g });
      this.cb.onGraphicsChange(g);
    });
    q('#set-cam')?.addEventListener('change', (e) => {
      this.save.updateSettings({ defaultCamera: (e.target as HTMLSelectElement).value as 'chase' | 'cockpit' | 'rear' });
    });
    q('#set-ctrl')?.addEventListener('change', (e) => {
      this.save.updateSettings({ controlScheme: (e.target as HTMLSelectElement).value as 'keyboard' | 'arrows' | 'wheel' });
    });
    q('#set-touch')?.addEventListener('change', (e) => {
      this.save.updateSettings({ showTouchControls: (e.target as HTMLSelectElement).value as 'auto' | 'on' | 'off' });
    });
    q('#set-units')?.addEventListener('change', (e) => {
      this.save.updateSettings({ units: (e.target as HTMLSelectElement).value as 'kmh' | 'mph' });
    });
    q('#set-auto-gas')?.addEventListener('change', (e) => {
      this.save.updateSettings({ autoAccelerate: (e.target as HTMLInputElement).checked });
    });
    q('#set-minimap')?.addEventListener('change', (e) => {
      this.save.updateSettings({ showMinimap: (e.target as HTMLInputElement).checked });
    });
    q('#btn-fullscreen')?.addEventListener('click', () => {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
    });
    q('#btn-reset-save')?.addEventListener('click', () => {
      if (confirm('Reset all coins, cars, levels, and upgrades?')) {
        this.save.resetAll();
        this.garageCarId = this.save.data.selectedCarId;
        this.toast('Progress reset to fresh start.');
        this.render();
      }
    });

    // HUD buttons & Touch controls
    q('#hud-cam')?.addEventListener('click', () => { this.clickSfx(); this.cb.onCycleCamera(); });
    q('#hud-pause')?.addEventListener('click', () => { this.clickSfx(); this.cb.onPauseToggle(true); });

    const bindHold = (sel: string, key: 'throttle' | 'brake' | 'left' | 'right' | 'handbrake' | 'nitro') => {
      const el = q(sel);
      if (!el) return;
      const down = (e: Event) => { e.preventDefault(); this.cb.onTouchInput({ [key]: true }); el.classList.add('active'); };
      const up = (e: Event) => { e.preventDefault(); this.cb.onTouchInput({ [key]: false }); el.classList.remove('active'); };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointerleave', up);
      el.addEventListener('pointercancel', up);
    };
    bindHold('#touch-left', 'left');
    bindHold('#touch-right', 'right');
    bindHold('#touch-gas', 'throttle');
    bindHold('#touch-brake', 'brake');
    bindHold('#touch-handbrake', 'handbrake');
    bindHold('#touch-nitro', 'nitro');

    const wheel = q('#touch-wheel') as HTMLElement | null;
    if (wheel) {
      let dragging = false;
      let startX = 0;
      wheel.addEventListener('pointerdown', (e) => {
        dragging = true;
        startX = e.clientX;
        wheel.setPointerCapture(e.pointerId);
      });
      wheel.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const delta = Math.max(-1, Math.min(1, (e.clientX - startX) / 56));
        wheel.style.transform = `rotate(${delta * 65}deg)`;
        this.cb.onTouchInput({ steerAnalog: delta });
      });
      const resetWheel = () => {
        dragging = false;
        wheel.style.transform = 'rotate(0deg)';
        this.cb.onTouchInput({ steerAnalog: 0 });
      };
      wheel.addEventListener('pointerup', resetWheel);
      wheel.addEventListener('pointercancel', resetWheel);
    }

    // Pause Modal
    q('#btn-resume-race')?.addEventListener('click', () => { this.clickSfx(); this.cb.onPauseToggle(false); });
    q('#btn-restart-race')?.addEventListener('click', () => { this.clickSfx(); this.cb.onRestartRace(); });
    q('#btn-pause-garage')?.addEventListener('click', () => { this.clickSfx(); this.cb.onExitRace(); this.go('garage'); });
    q('#btn-quit-race')?.addEventListener('click', () => { this.clickSfx(); this.cb.onExitRace(); this.go('menu'); });

    // Results Modal
    q('#btn-double-ad')?.addEventListener('click', () => {
      if (!this.lastResult) return;
      void this.triggerRewardedAd(this.lastResult.totalReward, () => {
        this.doubledResult = true;
      });
    });
    q('#btn-next-level')?.addEventListener('click', () => {
      if (this.lastResult?.config.levelNumber) {
        this.clickSfx();
        this.launchLevel(Math.min(100, this.lastResult.config.levelNumber + 1));
      }
    });
    q('#btn-retry-race')?.addEventListener('click', () => { this.clickSfx(); this.cb.onRestartRace(); });
    q('#btn-res-menu')?.addEventListener('click', () => { this.clickSfx(); this.go('menu'); });
    q('#btn-res-garage')?.addEventListener('click', () => { this.clickSfx(); this.go('garage'); });
  }
}
