import type { LevelSpec, LevelTier, BiomeType, WeatherType, TimeOfDay, RaceMode } from '../types.ts';
import { getCountryById } from './countries.ts';

const TIERS: LevelTier[] = [
  'BEGINNER',
  'NORMAL',
  'INTERMEDIATE',
  'HARD',
  'EXPERT',
  'ADVANCED',
  'PROFESSIONAL',
  'EXTREME',
  'MASTER',
  'LEGENDARY',
];

const TIER_COUNTRIES: BiomeType[][] = [
  ['dubai', 'doha', 'la', 'goldcoast', 'barcelona'],            // 1-10 Beginner
  ['doha', 'tokyo', 'paris', 'la', 'autobahn'],                // 11-20 Normal
  ['alps', 'amalfi', 'capetown', 'queenstown', 'tokyo'],       // 21-30 Intermediate
  ['london', 'tokyo', 'phuket', 'singapore', 'autobahn'],      // 31-40 Hard
  ['sahara', 'dubai', 'doha', 'sahara', 'dubai'],              // 41-50 Expert
  ['norway', 'rockies', 'himalayas', 'alps', 'norway'],        // 51-60 Advanced
  ['goldcoast', 'rio', 'barcelona', 'la', 'singapore'],        // 61-70 Professional
  ['himalayas', 'london', 'tokyo', 'phuket', 'alps'],          // 71-80 Extreme
  ['singapore', 'autobahn', 'amalfi', 'dubai', 'queenstown'],  // 81-90 Master
  ['singapore', 'himalayas', 'sahara', 'norway', 'dubai'],     // 91-100 Legendary
];

const TIER_WEATHERS: WeatherType[][] = [
  ['sunny', 'sunny', 'sunny', 'sunny', 'sunny'],
  ['sunny', 'fog', 'rain', 'sunny', 'fog'],
  ['sunny', 'fog', 'rain', 'sunny', 'fog'],
  ['rain', 'heavy_rain', 'thunderstorm', 'rain', 'heavy_rain'],
  ['sandstorm', 'sunny', 'sandstorm', 'sandstorm', 'sunny'],
  ['snow', 'snow', 'fog', 'snow', 'snow'],
  ['sunny', 'rain', 'sunny', 'heavy_rain', 'thunderstorm'],
  ['heavy_rain', 'thunderstorm', 'fog', 'sandstorm', 'snow'],
  ['rain', 'sunny', 'fog', 'heavy_rain', 'sandstorm'],
  ['thunderstorm', 'sandstorm', 'snow', 'heavy_rain', 'thunderstorm'],
];

const TIMES: TimeOfDay[] = ['day', 'sunrise', 'sunset', 'night'];

const TIER_TITLES: Record<LevelTier, string[]> = {
  BEGINNER: ['First Ignition', 'Golden Dawn', 'Corniche Sprint', 'Palm Boulevard', 'Harbor Dash', 'Horizon Cruise', 'Twilight Run', 'Desert Express', 'Coastline Push', 'Beginner Championship'],
  NORMAL: ['City Lights', 'Midnight Express', 'Slipstream Run', 'Boulevard Duel', 'Autobahn Entry', 'Drift Awakening', 'Traffic Weave', 'Fast Lane', 'Neon Chase', 'Normal Championship'],
  INTERMEDIATE: ['Alpine Ascent', 'Cliffside Apex', 'Stone Tunnel', 'Ridge Runner', 'Hairpin Mastery', 'Coastal Storm', 'Mountain Mist', 'Summit Pursuit', 'Valley Velocity', 'Intermediate Championship'],
  HARD: ['Wet Tarmac', 'Monsoon Run', 'Midnight Rain', 'Thunder Pass', 'Flash Flood', 'Slippery Surge', 'Storm Chaser', 'Black Asphalt', 'Lightning Split', 'Hard Championship'],
  EXPERT: ['Dune Storm', 'Solar Flare', 'Sand Curtain', 'Mirage Run', 'Oasis Express', 'Golden Tempest', 'Red Horizon', 'Dust Devils', 'Scorched Highway', 'Expert Championship'],
  ADVANCED: ['Black Ice', 'Glacier Pass', 'Subzero Sprint', 'Frostbite Curves', 'Whiteout Run', 'Blizzard Ridge', 'Arctic Drift', 'Frozen Fjord', 'Icebound Duel', 'Advanced Championship'],
  PROFESSIONAL: ['Grand Promenade', 'Bayfront Blitz', 'Apex Tour', 'Tropical Surge', 'Marina Sprint', 'Sunset Showdown', 'City Grid', 'Harbor Lights', 'Elite Pack', 'Pro Championship'],
  EXTREME: ['Needle Gap', 'Redline Rush', 'Narrow Ridge', 'Shadow Pursuit', 'Dense Rush', 'Cyclone Highway', 'Iron Gauntlet', 'No Margin', 'Razor Run', 'Extreme Championship'],
  MASTER: ['Grand Prix Heat', 'Hyperline', 'Nightfall Apex', 'Sovereign Sprint', 'Crown Duel', 'Final Approach', 'Velocity Reign', 'Titanium Run', 'Peak Velocity', 'Master Championship'],
  LEGENDARY: ['Titan Awakening', 'Apex Predator', 'Storm Sovereign', 'Sand Emperor', 'Ice Immortal', 'Zero Limit', 'Midnight Throne', 'Shadow Gauntlet', 'Final Horizon', 'Ultimate World Championship'],
};

const MODES_BY_OFFSET: RaceMode[] = [
  'career',
  'career',
  'time_trial',
  'traffic',
  'drift',
  'career',
  'police_chase',
  'time_trial',
  'career',
  'championship',
];

function buildLevels(): LevelSpec[] {
  const levels: LevelSpec[] = [];

  for (let i = 1; i <= 100; i++) {
    const tierIndex = Math.floor((i - 1) / 10);
    const offset = (i - 1) % 10;
    const tier = TIERS[tierIndex];
    const isChampionship = offset === 9;

    const countryPool = TIER_COUNTRIES[tierIndex];
    const countryId = countryPool[(offset + tierIndex) % countryPool.length];
    const country = getCountryById(countryId);

    const mode: RaceMode = isChampionship
      ? 'championship'
      : i <= 2
      ? 'career'
      : MODES_BY_OFFSET[offset];

    const weatherPool = TIER_WEATHERS[tierIndex];
    const weather: WeatherType = isChampionship
      ? (tierIndex >= 8 ? 'thunderstorm' : tierIndex === 4 ? 'sandstorm' : tierIndex === 5 ? 'snow' : country.defaultWeather)
      : weatherPool[offset % weatherPool.length];

    const timeOfDay: TimeOfDay = isChampionship
      ? 'night'
      : TIMES[(i + tierIndex) % TIMES.length];

    // Minimum distance strictly >= 10,000 meters
    const distance = 10000 + Math.floor(tierIndex * 400) + (isChampionship ? 2000 : offset * 150);

    // Calibrated achievable time limits (average speed ~185-295 km/h depending on tier)
    const targetAvgKmh = 148 + tierIndex * 11 + (mode === 'time_trial' ? 14 : 0);
    const timeLimit = Math.round((distance / (targetAvgKmh / 3.6)) * (mode === 'drift' ? 1.25 : 1.18));

    const opponents = mode === 'time_trial' || mode === 'drift' ? 0 : isChampionship ? 5 : Math.min(5, 2 + Math.floor(tierIndex / 2));
    const aiSkill = Number((0.58 + tierIndex * 0.056 + offset * 0.008 + (isChampionship ? 0.05 : 0)).toFixed(2));
    const trafficDensity = Number(Math.min(0.98, 0.25 + tierIndex * 0.068 + (mode === 'traffic' ? 0.22 : 0)).toFixed(2));

    const checkpoints = Math.max(5, Math.round(distance / 1800));
    const rewardCoins = Math.round((500 + i * 75 + (isChampionship ? 1800 + tierIndex * 400 : 0)) / 50) * 50;

    const title = TIER_TITLES[tier][offset];
    const modeLabel =
      mode === 'championship'
        ? 'Championship Final'
        : mode === 'police_chase'
        ? 'Police Pursuit Escape'
        : mode === 'drift'
        ? 'Drift Score Challenge'
        : mode === 'traffic'
        ? 'Heavy Traffic Sprint'
        : mode === 'time_trial'
        ? 'Checkpoint Time Trial'
        : 'Head-to-Head Race';

    const targetDriftScore = mode === 'drift' ? 1200 + tierIndex * 550 : undefined;

    levels.push({
      number: i,
      title,
      tier,
      countryId,
      mode,
      isChampionship,
      distance,
      timeLimit,
      opponents,
      aiSkill,
      trafficDensity,
      weather,
      timeOfDay,
      checkpoints,
      rewardCoins,
      targetPosition: mode === 'time_trial' || mode === 'drift' || mode === 'police_chase' ? 0 : isChampionship ? 1 : Math.min(3, Math.max(1, 3 - Math.floor(tierIndex / 3))),
      targetDriftScore,
      description: `${modeLabel} in ${country.city}, ${country.country}. ${(distance / 1000).toFixed(1)} km · ${weather.replace('_', ' ')} · ${timeOfDay}.`,
    });
  }

  return levels;
}

export const LEVELS: LevelSpec[] = buildLevels();

export const LEVEL_TIERS: LevelTier[] = TIERS;

export function getLevelByNumber(num: number): LevelSpec {
  const clamped = Math.max(1, Math.min(100, Math.round(num)));
  return LEVELS[clamped - 1];
}
