import './style.css';
import * as THREE from 'three';
import type { ActiveRaceConfig, GraphicsQuality, ScreenId } from './types.ts';
import { getCarById } from './data/cars.ts';
import { SaveManager } from './game/SaveManager.ts';
import { AudioManager } from './game/AudioManager.ts';
import { AdManager } from './game/AdManager.ts';
import { TextureFactory } from './game/TextureFactory.ts';
import { GarageScene } from './game/GarageScene.ts';
import { RaceEngine } from './game/RaceEngine.ts';
import { AppUI } from './ui/AppUI.ts';

const canvasContainer = document.getElementById('canvas-container')!;
const uiRoot = document.getElementById('ui-root')!;

const save = new SaveManager();
const audio = new AudioManager(save.data.settings.musicVolume, save.data.settings.sfxVolume);
const ads = new AdManager();
const textures = new TextureFactory();

// Configure Three.js WebGLRenderer tuned for Full HD 1920x1080 and smooth mobile FPS
const renderer = new THREE.WebGLRenderer({
  antialias: save.data.settings.graphics !== 'low',
  powerPreference: 'high-performance',
});
renderer.shadowMap.enabled = save.data.settings.graphics !== 'low';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.outputColorSpace = THREE.SRGBColorSpace;
canvasContainer.appendChild(renderer.domElement);

function applyGraphicsQuality(q: GraphicsQuality): void {
  const maxDpr = q === 'ultra' ? 2.0 : q === 'high' ? 1.5 : q === 'medium' ? 1.25 : 0.85;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.shadowMap.enabled = q !== 'low';
  renderer.setSize(window.innerWidth, window.innerHeight);
}
applyGraphicsQuality(save.data.settings.graphics);

const garage = new GarageScene(renderer, textures, renderer.domElement);
const selectedCar = getCarById(save.data.selectedCarId);
garage.showCar(selectedCar, save.getCarCustomization(selectedCar.id));

let raceEngine: RaceEngine | null = null;
let lastRaceConfig: ActiveRaceConfig | null = null;
let currentMode: 'garage' | 'race' = 'garage';

const ui = new AppUI(uiRoot, save, audio, ads, {
  onScreenChanged: (screen: ScreenId) => {
    if (screen === 'race' || screen === 'pause') {
      currentMode = 'race';
    } else {
      currentMode = 'garage';
      garage.setMode(screen === 'garage' ? 'garage' : 'menu');
      if (screen === 'menu' || screen === 'title') {
        const car = getCarById(save.data.selectedCarId);
        garage.showCar(car, save.getCarCustomization(car.id));
        audio.setMusicMode('menu');
      }
    }
  },
  onGarageCarChanged: (carId: string) => {
    const car = getCarById(carId);
    garage.showCar(car, save.getCarCustomization(carId));
  },
  onGarageCameraPreset: (preset) => {
    garage.setCameraPreset(preset);
  },
  onGarageAutoRotate: (on) => {
    garage.setAutoRotate(on);
  },
  onStartRace: (config) => {
    startRace(config);
  },
  onPauseToggle: (paused) => {
    if (!raceEngine) return;
    raceEngine.setPaused(paused);
    ui.go(paused ? 'pause' : 'race');
  },
  onExitRace: () => {
    destroyRace();
    currentMode = 'garage';
    const car = getCarById(save.data.selectedCarId);
    garage.showCar(car, save.getCarCustomization(car.id));
    audio.setMusicMode('menu');
  },
  onRestartRace: () => {
    if (lastRaceConfig) startRace(lastRaceConfig);
  },
  onCycleCamera: () => {
    raceEngine?.cycleCamera();
  },
  onTouchInput: (patch) => {
    raceEngine?.setTouchInput(patch);
  },
  onGraphicsChange: (q) => {
    applyGraphicsQuality(q);
  },
  onAudioChange: (music, sfx) => {
    audio.setVolumes(music, sfx);
  },
});

function destroyRace(): void {
  if (raceEngine) {
    raceEngine.dispose();
    raceEngine = null;
  }
}

function startRace(config: ActiveRaceConfig): void {
  audio.unlock();
  destroyRace();
  lastRaceConfig = config;
  currentMode = 'race';

  const car = getCarById(save.data.selectedCarId);
  const cust = save.getCarCustomization(car.id);
  const up = save.getCarUpgrades(car.id);

  raceEngine = new RaceEngine({
    renderer,
    textures,
    audio,
    config,
    carSpec: car,
    customization: cust,
    upgrades: up,
    defaultCamera: save.data.settings.defaultCamera,
    autoAccelerate: save.data.settings.autoAccelerate,
    onHud: (hud) => ui.updateHud(hud),
    onNitroUse: () => {
      save.data.stats.nitroUses += 1;
      save.save();
    },
    onPauseToggle: () => {
      const isPaused = ui.getScreen() === 'pause';
      raceEngine?.setPaused(!isPaused);
      ui.go(isPaused ? 'race' : 'pause');
    },
    onFinish: (result) => {
      save.recordRaceResult(result);
      ui.showResults(result);
      // Optionally offer clean non-intrusive interstitial only after race ends (never during driving)
      if (ads.canShowInterstitial(false)) {
        ads.markInterstitialShown();
      }
    },
  });

  ui.go('race');
}

// Handle responsive window resizing
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  garage.resize(w, h);
  raceEngine?.resize(w, h);
});

// Unlock Web Audio on first user interaction anywhere
const unlockOnce = () => {
  audio.unlock();
  audio.setMusicMode(currentMode === 'race' ? 'race' : 'menu');
  window.removeEventListener('pointerdown', unlockOnce);
  window.removeEventListener('keydown', unlockOnce);
};
window.addEventListener('pointerdown', unlockOnce);
window.addEventListener('keydown', unlockOnce);

// Smooth animated loading sequence before revealing live 3D showroom
const bootSteps = [
  { pct: 25, tip: 'Loading 22 Luxury Supercars & Physics Profiles...' },
  { pct: 55, tip: 'Building 20 World Tour Destinations...' },
  { pct: 82, tip: 'Compiling 3D Showroom Reflections & Weather Shaders...' },
  { pct: 100, tip: 'Ready to Ignite.' },
];
ui.setLoadingProgress(8, 'Booting Shadow Engine...');
bootSteps.forEach((step, idx) => {
  window.setTimeout(() => {
    ui.setLoadingProgress(step.pct, step.tip);
    if (idx === bootSteps.length - 1) {
      window.setTimeout(() => ui.go('title'), 320);
    }
  }, 240 * (idx + 1));
});

// Main 60 FPS animation loop
let lastTs = performance.now();
function animate(now: number): void {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTs) / 1000);
  lastTs = now;

  if (currentMode === 'race' && raceEngine) {
    raceEngine.update(dt);
    renderer.render(raceEngine.scene, raceEngine.camera);
  } else {
    garage.update(dt);
    renderer.render(garage.scene, garage.camera);
  }
}
requestAnimationFrame(animate);
