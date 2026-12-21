import type {
  SaveData,
  CarCustomization,
  CarUpgrades,
  GameSettings,
  BiomeType,
  RaceResult,
  MissionSpec,
} from '../types.ts';
import { CARS, getDefaultCustomization, getDefaultUpgrades, getCarById } from '../data/cars.ts';
import { DAILY_REWARDS, MISSIONS } from '../data/missions.ts';

const SAVE_KEY = 'shadow_racing_3d_save_v1';

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function createDefaultSave(): SaveData {
  const cars: SaveData['cars'] = {};
  for (const car of CARS) {
    cars[car.id] = {
      owned: car.price === 0,
      customization: getDefaultCustomization(car),
      upgrades: getDefaultUpgrades(),
    };
  }
  return {
    version: 1,
    coins: 6500, // Generous starter balance so player can immediately customize or buy another car
    selectedCarId: 'bmw-m4',
    selectedCountryId: 'dubai',
    selectedLevel: 1,
    highestUnlockedLevel: 1,
    unlockedCountries: ['dubai', 'doha'],
    cars,
    levelStars: {},
    levelBestTimes: {},
    claimedMissions: [],
    dailyStreak: 0,
    lastDailyClaimDate: '',
    adsWatchedToday: 0,
    lastAdDate: todayStr(),
    stats: {
      racesPlayed: 0,
      racesWon: 0,
      distanceKm: 0,
      totalDriftScore: 0,
      nitroUses: 0,
      championshipsWon: 0,
      policeEscapes: 0,
      adsWatched: 0,
      maxSpeedKmh: 0,
      nearMisses: 0,
      totalCoinsEarned: 6500,
    },
    settings: {
      musicVolume: 0.45,
      sfxVolume: 0.75,
      graphics: 'high',
      controlScheme: 'keyboard',
      showTouchControls: 'auto',
      defaultCamera: 'chase',
      units: 'kmh',
      autoAccelerate: false,
      showMinimap: true,
    },
  };
}

export class SaveManager {
  data: SaveData;
  private listeners: Set<() => void> = new Set();

  constructor() {
    this.data = this.load();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  load(): SaveData {
    const fallback = createDefaultSave();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      const merged: SaveData = {
        ...fallback,
        ...parsed,
        stats: { ...fallback.stats, ...(parsed.stats ?? {}) },
        settings: { ...fallback.settings, ...(parsed.settings ?? {}) },
        cars: { ...fallback.cars },
        levelStars: { ...(parsed.levelStars ?? {}) },
        levelBestTimes: { ...(parsed.levelBestTimes ?? {}) },
        unlockedCountries: Array.isArray(parsed.unlockedCountries)
          ? Array.from(new Set(['dubai', 'doha', ...parsed.unlockedCountries])) as BiomeType[]
          : fallback.unlockedCountries,
        claimedMissions: Array.isArray(parsed.claimedMissions) ? parsed.claimedMissions : [],
      };
      // Ensure every car exists in save (upgrade-safe)
      for (const car of CARS) {
        const existing = parsed.cars?.[car.id];
        if (existing) {
          merged.cars[car.id] = {
            owned: existing.owned || car.price === 0,
            customization: { ...getDefaultCustomization(car), ...(existing.customization ?? {}) },
            upgrades: { ...getDefaultUpgrades(), ...(existing.upgrades ?? {}) },
          };
        } else {
          merged.cars[car.id] = {
            owned: car.price === 0,
            customization: getDefaultCustomization(car),
            upgrades: getDefaultUpgrades(),
          };
        }
      }
      if (merged.lastAdDate !== todayStr()) {
        merged.adsWatchedToday = 0;
        merged.lastAdDate = todayStr();
      }
      return merged;
    } catch {
      return fallback;
    }
  }

  save(): void {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Storage quota or restricted mode
    }
    this.emit();
  }

  resetAll(): void {
    this.data = createDefaultSave();
    this.save();
  }

  addCoins(amount: number): void {
    if (amount <= 0) return;
    this.data.coins += Math.round(amount);
    this.data.stats.totalCoinsEarned += Math.round(amount);
    this.save();
  }

  spendCoins(amount: number): boolean {
    if (this.data.coins < amount) return false;
    this.data.coins -= Math.round(amount);
    this.save();
    return true;
  }

  selectCar(carId: string): void {
    if (!this.data.cars[carId]?.owned) return;
    this.data.selectedCarId = carId;
    this.save();
  }

  buyCar(carId: string): { ok: boolean; reason?: string } {
    const car = getCarById(carId);
    const ownership = this.data.cars[carId];
    if (ownership?.owned) return { ok: true };
    if (this.data.coins < car.price) return { ok: false, reason: 'Not enough coins' };
    this.data.coins -= car.price;
    this.data.cars[carId].owned = true;
    this.data.selectedCarId = carId;
    this.save();
    return { ok: true };
  }

  getCarCustomization(carId: string): CarCustomization {
    const car = getCarById(carId);
    return this.data.cars[carId]?.customization ?? getDefaultCustomization(car);
  }

  getCarUpgrades(carId: string): CarUpgrades {
    return this.data.cars[carId]?.upgrades ?? getDefaultUpgrades();
  }

  updateCustomization(carId: string, patch: Partial<CarCustomization>): void {
    if (!this.data.cars[carId]) return;
    this.data.cars[carId].customization = {
      ...this.data.cars[carId].customization,
      ...patch,
    };
    this.save();
  }

  upgradeCar(carId: string, stat: keyof CarUpgrades, cost: number): boolean {
    const up = this.data.cars[carId]?.upgrades;
    if (!up || up[stat] >= 5) return false;
    if (!this.spendCoins(cost)) return false;
    up[stat] += 1;
    this.save();
    return true;
  }

  unlockCountry(countryId: BiomeType, cost: number): boolean {
    if (this.data.unlockedCountries.includes(countryId)) return true;
    if (cost > 0 && !this.spendCoins(cost)) return false;
    this.data.unlockedCountries.push(countryId);
    this.data.selectedCountryId = countryId;
    this.save();
    return true;
  }

  isCountryUnlocked(countryId: BiomeType, unlockLevel: number): boolean {
    return this.data.unlockedCountries.includes(countryId) || this.data.highestUnlockedLevel >= unlockLevel;
  }

  updateSettings(patch: Partial<GameSettings>): void {
    this.data.settings = { ...this.data.settings, ...patch };
    this.save();
  }

  canClaimDailyReward(): boolean {
    return this.data.lastDailyClaimDate !== todayStr();
  }

  getNextDailyDay(): number {
    if (!this.canClaimDailyReward()) return this.data.dailyStreak || 1;
    return ((this.data.dailyStreak || 0) % DAILY_REWARDS.length) + 1;
  }

  claimDailyReward(): { coins: number; day: number } | null {
    if (!this.canClaimDailyReward()) return null;
    const nextDay = this.getNextDailyDay();
    const reward = DAILY_REWARDS[nextDay - 1] ?? DAILY_REWARDS[0];
    this.data.dailyStreak = nextDay;
    this.data.lastDailyClaimDate = todayStr();
    this.addCoins(reward.coins);
    return { coins: reward.coins, day: nextDay };
  }

  recordAdWatched(rewardCoins: number): void {
    const today = todayStr();
    if (this.data.lastAdDate !== today) {
      this.data.adsWatchedToday = 0;
      this.data.lastAdDate = today;
    }
    this.data.adsWatchedToday += 1;
    this.data.stats.adsWatched += 1;
    this.addCoins(rewardCoins);
  }

  getMissionProgress(mission: MissionSpec): number {
    const s = this.data.stats;
    switch (mission.metric) {
      case 'races_won': return s.racesWon;
      case 'distance_km': return Math.floor(s.distanceKm);
      case 'drift_score': return s.totalDriftScore;
      case 'nitro_uses': return s.nitroUses;
      case 'cars_owned': return Object.values(this.data.cars).filter((c) => c.owned).length;
      case 'levels_cleared': return Object.keys(this.data.levelStars).length;
      case 'championships': return s.championshipsWon;
      case 'police_escapes': return s.policeEscapes;
      case 'ads_watched': return s.adsWatched;
      case 'top_speed': return Math.round(s.maxSpeedKmh);
    }
  }

  claimMission(missionId: string): number {
    if (this.data.claimedMissions.includes(missionId)) return 0;
    const mission = MISSIONS.find((m) => m.id === missionId);
    if (!mission) return 0;
    if (this.getMissionProgress(mission) < mission.target) return 0;
    this.data.claimedMissions.push(missionId);
    this.addCoins(mission.rewardCoins);
    return mission.rewardCoins;
  }

  getClaimableMissionCount(): number {
    return MISSIONS.filter(
      (m) => !this.data.claimedMissions.includes(m.id) && this.getMissionProgress(m) >= m.target,
    ).length;
  }

  getTotalStars(): number {
    return Object.values(this.data.levelStars).reduce((a, b) => a + b, 0);
  }

  recordRaceResult(result: RaceResult): void {
    const s = this.data.stats;
    s.racesPlayed += 1;
    s.distanceKm += result.distanceMeters / 1000;
    s.totalDriftScore += Math.round(result.driftScore);
    s.nearMisses += result.nearMisses;
    if (result.topSpeedKmh > s.maxSpeedKmh) s.maxSpeedKmh = Math.round(result.topSpeedKmh);
    if (result.victory) {
      s.racesWon += 1;
      if (result.config.isChampionship) s.championshipsWon += 1;
      if (result.config.mode === 'police_chase') s.policeEscapes += 1;
      if (result.config.levelNumber) {
        const lvl = result.config.levelNumber;
        const prevStars = this.data.levelStars[lvl] ?? 0;
        if (result.stars > prevStars) this.data.levelStars[lvl] = result.stars;
        const prevBest = this.data.levelBestTimes[lvl];
        if (prevBest === undefined || result.timeSeconds < prevBest) {
          this.data.levelBestTimes[lvl] = Number(result.timeSeconds.toFixed(2));
        }
        if (lvl >= this.data.highestUnlockedLevel && lvl < 100) {
          this.data.highestUnlockedLevel = lvl + 1;
          result.newLevelUnlocked = lvl + 1;
        }
      }
    }
    this.data.coins += Math.round(result.totalReward);
    s.totalCoinsEarned += Math.round(result.totalReward);
    this.save();
  }
}
