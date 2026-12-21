export interface AdConfig {
  publisherId: string;
  rewardedUnitId: string;
  bannerUnitId: string;
  interstitialUnitId: string;
  testMode: boolean;
  dailyAdLimit: number;
  rewardedCoins: number;
  interstitialCooldownSec: number;
}

export const DEFAULT_AD_CONFIG: AdConfig = {
  publisherId: 'ca-app-pub-3940256099942544', // Google official test publisher ID
  rewardedUnitId: 'ca-app-pub-3940256099942544/5224354917',
  bannerUnitId: 'ca-app-pub-3940256099942544/6300978111',
  interstitialUnitId: 'ca-app-pub-3940256099942544/1033173712',
  testMode: true,
  dailyAdLimit: 12,
  rewardedCoins: 1500,
  interstitialCooldownSec: 90,
};

export interface AdWatchResult {
  completed: boolean;
  verified: boolean;
  rewardCoins: number;
  error?: string;
}

/**
 * Advertising integration abstraction for AdMob / Web Rewarded Ads.
 * Uses Google official test unit IDs during development and strictly
 * never displays ads during active driving.
 *
 * Note: Real advertising revenue goes to the approved publisher account,
 * while players receive verified in-game coin rewards.
 */
export class AdManager {
  readonly config: AdConfig;
  private lastInterstitialAt = 0;
  private isLoading = false;
  private isShowing = false;

  constructor(config: Partial<AdConfig> = {}) {
    this.config = { ...DEFAULT_AD_CONFIG, ...config };
  }

  getBusy(): boolean {
    return this.isLoading || this.isShowing;
  }

  canShowInterstitial(isActiveDriving: boolean): boolean {
    if (isActiveDriving) return false;
    const elapsed = (Date.now() - this.lastInterstitialAt) / 1000;
    return elapsed >= this.config.interstitialCooldownSec;
  }

  /**
   * Simulates AdMob rewarded video load -> play -> server/client verification.
   * Calls `onTick(remainingSec)` while the ad plays inside the voluntary modal.
   */
  showRewardedAd(options: {
    rewardCoins?: number;
    durationSec?: number;
    isActiveDriving: boolean;
    onLoad?: () => void;
    onTick?: (remaining: number, total: number) => void;
    signal?: { cancelled: boolean };
  }): Promise<AdWatchResult> {
    const rewardCoins = options.rewardCoins ?? this.config.rewardedCoins;
    if (options.isActiveDriving) {
      return Promise.resolve({
        completed: false,
        verified: false,
        rewardCoins: 0,
        error: 'Ads are disabled during active driving.',
      });
    }
    if (this.getBusy()) {
      return Promise.resolve({
        completed: false,
        verified: false,
        rewardCoins: 0,
        error: 'Another advertisement is already loading.',
      });
    }

    const duration = options.durationSec ?? 5;
    this.isLoading = true;

    return new Promise((resolve) => {
      window.setTimeout(() => {
        this.isLoading = false;
        if (options.signal?.cancelled) {
          resolve({ completed: false, verified: false, rewardCoins: 0, error: 'Ad cancelled before playback.' });
          return;
        }
        this.isShowing = true;
        options.onLoad?.();

        let remaining = duration;
        options.onTick?.(remaining, duration);

        const interval = window.setInterval(() => {
          if (options.signal?.cancelled) {
            window.clearInterval(interval);
            this.isShowing = false;
            resolve({ completed: false, verified: false, rewardCoins: 0, error: 'Ad closed early — reward not granted.' });
            return;
          }
          remaining -= 1;
          options.onTick?.(Math.max(0, remaining), duration);
          if (remaining <= 0) {
            window.clearInterval(interval);
            this.isShowing = false;
            // Verify completion token (in production, validate SSV callback from AdMob)
            resolve({ completed: true, verified: true, rewardCoins });
          }
        }, 1000);
      }, 450);
    });
  }

  markInterstitialShown(): void {
    this.lastInterstitialAt = Date.now();
  }
}
