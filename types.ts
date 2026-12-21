export type BodyStyle = 'coupe' | 'sedan_sport' | 'wedge' | 'hyper' | 'gt' | 'track' | 'supercar';
export type EngineType = 'i6' | 'v6' | 'v8' | 'v10' | 'v12' | 'w16';
export type RimStyle = 'sport5' | 'mesh' | 'turbo' | 'splity' | 'blade';
export type SpoilerStyle = 'none' | 'lip' | 'gt' | 'swan';
export type WeatherType = 'sunny' | 'rain' | 'heavy_rain' | 'thunderstorm' | 'snow' | 'fog' | 'sandstorm';
export type TimeOfDay = 'sunrise' | 'day' | 'sunset' | 'night';
export type BiomeType = 'dubai' | 'doha' | 'tokyo' | 'la' | 'autobahn' | 'amalfi' | 'paris' | 'alps' | 'norway' | 'goldcoast' | 'sahara' | 'rio' | 'rockies' | 'phuket' | 'london' | 'himalayas' | 'capetown' | 'barcelona' | 'queenstown' | 'singapore';
export type RaceMode = 'career' | 'world_tour' | 'endless' | 'time_trial' | 'drift' | 'traffic' | 'championship' | 'police_chase' | 'duel';
export type ControlScheme = 'keyboard' | 'arrows' | 'wheel';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'chase' | 'cockpit' | 'rear';

export type ScreenId =
  | 'loading'
  | 'title'
  | 'menu'
  | 'world_tour'
  | 'garage'
  | 'collection'
  | 'levels'
  | 'modes'
  | 'missions'
  | 'daily_rewards'
  | 'watch_ad'
  | 'settings'
  | 'race'
  | 'pause'
  | 'results';

export interface CarStats {
  topSpeed: number;     // km/h
  acceleration: number; // 0-100 rating
  handling: number;     // 0-100 rating
  braking: number;      // 0-100 rating
  nitro: number;        // 0-100 rating
}

export interface CarSpec {
  id: string;
  brand: string;
  inspiredLabel: string;
  name: string;
  tier: 'Sport' | 'Super' | 'Hyper' | 'Legend';
  price: number;
  unlockLevel: number;
  bodyStyle: BodyStyle;
  engine: EngineType;
  gears: number;
  weightKg: number;
  horsepower: number;
  defaultColor: string;
  secondaryColor: string;
  caliperColor: string;
  length: number;
  width: number;
  height: number;
  stats: CarStats;
  description: string;
  exhaustCount: 2 | 4;
  headlightStyle: 'angel' | 'blade' | 'quad' | 'chevron' | 'round' | 'strip';
  taillightStyle: 'bar' | 'quad' | 'yshape' | 'dual' | 'blade';
  hasFrontSplitter: boolean;
  hasHoodVent: boolean;
  hasSideIntake: boolean;
  rearWidthBoost: number;
}

export interface CarUpgrades {
  engine: number;     // 0..5
  turbo: number;      // 0..5
  brakes: number;     // 0..5
  suspension: number; // 0..5
  tires: number;      // 0..5
  nitro: number;      // 0..5
}

export interface CarCustomization {
  paintColor: string;
  paintFinish: 'metallic' | 'matte' | 'gloss' | 'chrome';
  rimStyle: RimStyle;
  rimColor: string;
  spoiler: SpoilerStyle;
  neonEnabled: boolean;
  neonColor: string;
  interiorColor: string;
  windowTint: number; // 0..1
}

export interface CarOwnership {
  owned: boolean;
  customization: CarCustomization;
  upgrades: CarUpgrades;
}

export interface CountrySpec {
  id: BiomeType;
  index: number;
  country: string;
  city: string;
  code: string;
  flag: string;
  environmentTag: string;
  description: string;
  mapX: number; // 0..1000 SVG coords
  mapY: number; // 0..500 SVG coords
  defaultWeather: WeatherType;
  defaultTime: TimeOfDay;
  roadColor: string;
  shoulderColor: string;
  terrainColor: string;
  accentColor: string;
  waterPresent: boolean;
  hasTunnels: boolean;
  hasBridges: boolean;
  isMountain: boolean;
  isSnow: boolean;
  isDesert: boolean;
  isAirport?: boolean;
  unlockCost: number;
  unlockLevel: number;
}

export type LevelTier =
  | 'BEGINNER'
  | 'NORMAL'
  | 'INTERMEDIATE'
  | 'HARD'
  | 'EXPERT'
  | 'ADVANCED'
  | 'PROFESSIONAL'
  | 'EXTREME'
  | 'MASTER'
  | 'LEGENDARY';

export interface LevelSpec {
  number: number; // 1..100
  title: string;
  tier: LevelTier;
  countryId: BiomeType;
  mode: RaceMode;
  isChampionship: boolean;
  distance: number; // meters (>= 10000)
  timeLimit: number; // seconds
  opponents: number;
  aiSkill: number; // 0.55..1.18
  trafficDensity: number; // 0.2..1.0
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  checkpoints: number;
  rewardCoins: number;
  targetPosition: number; // 1..3 or 0 for non-position
  targetDriftScore?: number;
  description: string;
}

export interface MissionSpec {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardCoins: number;
  metric: 'races_won' | 'distance_km' | 'drift_score' | 'nitro_uses' | 'cars_owned' | 'levels_cleared' | 'championships' | 'police_escapes' | 'ads_watched' | 'top_speed';
  category: 'mission' | 'achievement';
}

export interface PlayerStats {
  racesPlayed: number;
  racesWon: number;
  distanceKm: number;
  totalDriftScore: number;
  nitroUses: number;
  championshipsWon: number;
  policeEscapes: number;
  adsWatched: number;
  maxSpeedKmh: number;
  nearMisses: number;
  totalCoinsEarned: number;
}

export interface GameSettings {
  musicVolume: number;   // 0..1
  sfxVolume: number;     // 0..1
  graphics: GraphicsQuality;
  controlScheme: ControlScheme;
  showTouchControls: 'auto' | 'on' | 'off';
  defaultCamera: CameraMode;
  units: 'kmh' | 'mph';
  autoAccelerate: boolean;
  showMinimap: boolean;
}

export interface SaveData {
  version: number;
  coins: number;
  selectedCarId: string;
  selectedCountryId: BiomeType;
  selectedLevel: number;
  highestUnlockedLevel: number;
  unlockedCountries: BiomeType[];
  cars: Record<string, CarOwnership>;
  levelStars: Record<number, number>; // 1..3
  levelBestTimes: Record<number, number>;
  claimedMissions: string[];
  dailyStreak: number;
  lastDailyClaimDate: string; // YYYY-MM-DD
  adsWatchedToday: number;
  lastAdDate: string;
  stats: PlayerStats;
  settings: GameSettings;
}

export interface ActiveRaceConfig {
  mode: RaceMode;
  countryId: BiomeType;
  levelNumber?: number;
  distance: number; // 0 = endless
  timeLimit: number; // 0 = none
  opponents: number;
  aiSkill: number;
  trafficDensity: number;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  checkpoints: number;
  rewardCoins: number;
  isChampionship?: boolean;
  targetDriftScore?: number;
  title: string;
}

export interface RaceResult {
  victory: boolean;
  reason: string;
  config: ActiveRaceConfig;
  position: number;
  totalRacers: number;
  timeSeconds: number;
  distanceMeters: number;
  topSpeedKmh: number;
  driftScore: number;
  nearMisses: number;
  collisions: number;
  stars: number;
  baseReward: number;
  positionBonus: number;
  driftBonus: number;
  totalReward: number;
  newLevelUnlocked?: number;
  newHighScore?: boolean;
}
