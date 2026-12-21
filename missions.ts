import type { MissionSpec } from '../types.ts';

export const MISSIONS: MissionSpec[] = [
  // Missions
  { id: 'm_first_win', title: 'First Victory', description: 'Win your first race in any mode.', target: 1, rewardCoins: 1000, metric: 'races_won', category: 'mission' },
  { id: 'm_distance_25', title: 'Road Warrior', description: 'Drive a total distance of 25 km.', target: 25, rewardCoins: 1500, metric: 'distance_km', category: 'mission' },
  { id: 'm_drift_3000', title: 'Sideways Master', description: 'Earn 3,000 total drift points.', target: 3000, rewardCoins: 1800, metric: 'drift_score', category: 'mission' },
  { id: 'm_nitro_15', title: 'Nitro Junkie', description: 'Activate Nitro Boost 15 times.', target: 15, rewardCoins: 1200, metric: 'nitro_uses', category: 'mission' },
  { id: 'm_speed_300', title: '300 KM/H Club', description: 'Reach 300 km/h in any race.', target: 300, rewardCoins: 2000, metric: 'top_speed', category: 'mission' },
  { id: 'm_cars_3', title: 'Garage Builder', description: 'Own 3 supercars in your garage.', target: 3, rewardCoins: 2500, metric: 'cars_owned', category: 'mission' },
  { id: 'm_escape_police', title: 'Outrun the Law', description: 'Escape 2 Police Chases successfully.', target: 2, rewardCoins: 2200, metric: 'police_escapes', category: 'mission' },
  { id: 'm_ad_supporter', title: 'Reward Collector', description: 'Watch 1 complete Rewarded Ad.', target: 1, rewardCoins: 1000, metric: 'ads_watched', category: 'mission' },

  // Achievements
  { id: 'a_wins_10', title: 'Shadow Contender', description: 'Win 10 races across the globe.', target: 10, rewardCoins: 4000, metric: 'races_won', category: 'achievement' },
  { id: 'a_levels_10', title: 'Tier Conqueror', description: 'Clear 10 campaign levels.', target: 10, rewardCoins: 3500, metric: 'levels_cleared', category: 'achievement' },
  { id: 'a_levels_50', title: 'World Veteran', description: 'Clear 50 campaign levels.', target: 50, rewardCoins: 12000, metric: 'levels_cleared', category: 'achievement' },
  { id: 'a_levels_100', title: 'Shadow Legend', description: 'Complete all 100 levels.', target: 100, rewardCoins: 50000, metric: 'levels_cleared', category: 'achievement' },
  { id: 'a_champ_1', title: 'First Crown', description: 'Win a Championship Race (every 10th level).', target: 1, rewardCoins: 5000, metric: 'championships', category: 'achievement' },
  { id: 'a_champ_5', title: 'Global Champion', description: 'Win 5 Championship Races.', target: 5, rewardCoins: 18000, metric: 'championships', category: 'achievement' },
  { id: 'a_distance_150', title: 'Globe Trotter', description: 'Drive 150 km across 20 countries.', target: 150, rewardCoins: 6000, metric: 'distance_km', category: 'achievement' },
  { id: 'a_speed_400', title: 'Hypersonic', description: 'Break the 400 km/h barrier.', target: 400, rewardCoins: 10000, metric: 'top_speed', category: 'achievement' },
  { id: 'a_cars_10', title: 'Luxury Collector', description: 'Own 10 supercars.', target: 10, rewardCoins: 15000, metric: 'cars_owned', category: 'achievement' },
  { id: 'a_drift_25000', title: 'Drift Emperor', description: 'Earn 25,000 total drift points.', target: 25000, rewardCoins: 9000, metric: 'drift_score', category: 'achievement' },
];

export const DAILY_REWARDS = [
  { day: 1, coins: 1000, label: 'Starter Bonus' },
  { day: 2, coins: 1500, label: 'Momentum' },
  { day: 3, coins: 2500, label: 'Silver Drop' },
  { day: 4, coins: 3500, label: 'Nitro Pack' },
  { day: 5, coins: 5000, label: 'Gold Chest' },
  { day: 6, coins: 7500, label: 'VIP Vault' },
  { day: 7, coins: 15000, label: 'Hyper Jackpot' },
];
