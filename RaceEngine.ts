import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  ActiveRaceConfig,
  CameraMode,
  CarCustomization,
  CarSpec,
  CarUpgrades,
  RaceResult,
} from '../types.ts';
import { CARS, getEffectiveStats, getDefaultCustomization } from '../data/cars.ts';
import { getCountryById } from '../data/countries.ts';
import { buildCar, type BuiltCar } from './CarBuilder.ts';
import { EnvironmentBuilder, LANE_CENTERS, ROAD_WIDTH } from './EnvironmentBuilder.ts';
import { WeatherSystem } from './WeatherSystem.ts';
import { ParticleSystem } from './ParticleSystem.ts';
import type { TextureFactory } from './TextureFactory.ts';
import type { AudioManager } from './AudioManager.ts';

export interface HudSnapshot {
  speedKmh: number;
  rpmNorm: number;
  gear: number;
  nitro: number; // 0..100
  fuel: number;  // 0..100
  health: number; // 0..100
  distanceMeters: number;
  targetDistance: number;
  position: number;
  totalRacers: number;
  timeElapsed: number;
  timeRemaining: number; // 0 if no limit
  driftScore: number;
  currentDrift: number;
  isDrifting: boolean;
  nearMisses: number;
  countdown: number; // >0 means showing 3,2,1
  goFlash: boolean;
  checkpointBanner: string;
  cameraMode: CameraMode;
  policeDistance: number; // -1 if no police
  bustedProgress: number; // 0..100
  weather: string;
  wrongWay: boolean;
  radarPoints: Array<{ x: number; z: number; kind: 'ai' | 'traffic' | 'police' }>;
  nitroActive: boolean;
}

interface RivalCar {
  built: BuiltCar;
  offsetX: number;
  z: number;
  speedMs: number;
  targetSpeedMs: number;
  targetLaneOffset: number;
  laneTimer: number;
  skillFactor: number;
  name: string;
  isGhost?: boolean;
}

interface TrafficCar {
  mesh: THREE.Group;
  laneIdx: number;
  z: number;
  speedMs: number;
  width: number;
  length: number;
  nearMissed: boolean;
}

interface PoliceCar {
  built: BuiltCar;
  offsetX: number;
  z: number;
  speedMs: number;
  flashTimer: number;
}

export interface RaceInput {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  nitro: boolean;
  steerAnalog: number; // -1..1 from wheel/gamepad
}

export class RaceEngine {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private config: ActiveRaceConfig;
  private carSpec: CarSpec;
  private effectiveStats: ReturnType<typeof getEffectiveStats>;
  private audio: AudioManager;

  private env: EnvironmentBuilder;
  private weather: WeatherSystem;
  private particles: ParticleSystem;
  private playerBuilt: BuiltCar;

  private rivals: RivalCar[] = [];
  private traffic: TrafficCar[] = [];
  private police: PoliceCar[] = [];

  // Player physics state
  private playerZ = 0;
  private lateralX = 0; // relative to road center
  private lateralVel = 0;
  private speedMs = 0;
  private steerAngle = 0;
  private slipAngle = 0;
  private gear = 1;
  private rpmNorm = 0.15;
  private nitro = 100;
  private nitroActive = false;
  private nitroWasActive = false;
  private fuel = 100;
  private health = 100;
  private topSpeedKmh = 0;
  private driftScore = 0;
  private currentDrift = 0;
  private isDrifting = false;
  private nearMisses = 0;
  private collisions = 0;
  private hitCooldown = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private wheelSpin = 0;
  private cameraShake = 0;
  private cameraMode: CameraMode = 'chase';
  private lookBackHeld = false;

  // Race timing state
  private timeElapsed = 0;
  private countdownTimer = 3.2;
  private lastCountdownInt = 4;
  private goFlashTimer = 0;
  private nextCheckpointIdx = 1;
  private checkpointBanner = '';
  private checkpointBannerTimer = 0;
  private bustedProgress = 0;
  private finished = false;
  private paused = false;
  private autoAccelerate = false;

  // Input state
  private input: RaceInput = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    nitro: false,
    steerAnalog: 0,
  };
  private touchInput: Partial<RaceInput> = {};

  private onHud: (hud: HudSnapshot) => void;
  private onFinish: (result: RaceResult) => void;
  private onNitroUse?: () => void;
  private hudTimer = 0;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;

  constructor(options: {
    renderer: THREE.WebGLRenderer;
    textures: TextureFactory;
    audio: AudioManager;
    config: ActiveRaceConfig;
    carSpec: CarSpec;
    customization: CarCustomization;
    upgrades: CarUpgrades;
    defaultCamera: CameraMode;
    autoAccelerate: boolean;
    onHud: (hud: HudSnapshot) => void;
    onFinish: (result: RaceResult) => void;
    onNitroUse?: () => void;
    onPauseToggle?: () => void;
  }) {
    this.config = options.config;
    this.carSpec = options.carSpec;
    this.effectiveStats = getEffectiveStats(options.carSpec, options.upgrades);
    this.audio = options.audio;
    this.cameraMode = options.defaultCamera;
    this.autoAccelerate = options.autoAccelerate;
    this.onHud = options.onHud;
    this.onFinish = options.onFinish;
    this.onNitroUse = options.onNitroUse;

    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.12, 750);

    // Environment reflection map for realistic car paint
    this.pmrem = new THREE.PMREMGenerator(options.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.05);
    this.scene.environment = this.envRT.texture;

    const country = getCountryById(options.config.countryId);

    this.weather = new WeatherSystem(this.scene, options.config.weather, options.config.timeOfDay, () => {
      this.audio.playThunder();
    });

    this.env = new EnvironmentBuilder(
      this.scene,
      country,
      options.textures,
      options.config.weather,
      options.config.timeOfDay,
      options.config.distance,
      options.config.checkpoints,
    );

    this.particles = new ParticleSystem(options.textures.getSoftParticleTexture(), 440);
    this.scene.add(this.particles.points);

    // Build player supercar with live dynamic headlights
    this.playerBuilt = buildCar(options.carSpec, options.customization, { withSpotlights: true });
    const mods = this.weather.getModifiers();
    this.playerBuilt.headlightSpots.forEach((spot) => {
      spot.intensity = mods.headlightsOn ? 85 : 0;
    });
    this.scene.add(this.playerBuilt.root);

    // Spawn AI opponents (or Ghost Rival in Duel mode)
    this.spawnRivals();
    // Spawn traffic vehicles
    this.spawnTraffic();
    // Spawn police interceptors if Police Chase mode
    if (this.config.mode === 'police_chase') {
      this.spawnPolice();
    }

    // Position player at starting grid
    this.lateralX = this.rivals.length > 0 ? -2.0 : 0;
    this.updatePlayerTransform();

    // Start engine sound
    this.audio.startEngine(options.carSpec.engine);
    this.audio.setMusicMode('race');

    // Keyboard bindings
    this.boundKeyDown = (e) => {
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      if (k === 'w' || k === 'arrowup') this.input.throttle = true;
      if (k === 's' || k === 'arrowdown') this.input.brake = true;
      if (k === 'a' || k === 'arrowleft') this.input.left = true;
      if (k === 'd' || k === 'arrowright') this.input.right = true;
      if (k === ' ') this.input.handbrake = true;
      if (k === 'shift' || k === 'n') this.input.nitro = true;
      if (k === 'c') this.cycleCamera();
      if (k === 'q' || k === 'e') this.lookBackHeld = true;
      if (k === 'r') this.recoverToCenter();
      if ((k === 'p' || k === 'escape') && !this.finished) options.onPauseToggle?.();
    };
    this.boundKeyUp = (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 'arrowup') this.input.throttle = false;
      if (k === 's' || k === 'arrowdown') this.input.brake = false;
      if (k === 'a' || k === 'arrowleft') this.input.left = false;
      if (k === 'd' || k === 'arrowright') this.input.right = false;
      if (k === ' ') this.input.handbrake = false;
      if (k === 'shift' || k === 'n') this.input.nitro = false;
      if (k === 'q' || k === 'e') this.lookBackHeld = false;
    };
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
  }

  private spawnRivals(): void {
    const count = this.config.mode === 'duel' ? 1 : this.config.opponents;
    if (count <= 0) return;

    const palette = ['#c81d25', '#00a896', '#f4c430', '#3a86ff', '#e85d04', '#f1f3f5'];
    for (let i = 0; i < count; i++) {
      const specIdx = Math.min(CARS.length - 1, Math.floor((this.config.aiSkill - 0.5) * 28) + i * 2);
      const spec = CARS[Math.max(0, specIdx % CARS.length)];
      const cust: CarCustomization = {
        ...getDefaultCustomization(spec),
        paintColor: palette[i % palette.length],
        neonEnabled: this.config.timeOfDay === 'night',
        neonColor: palette[(i + 2) % palette.length],
      };
      const built = buildCar(spec, cust, { simple: true });
      if (this.config.mode === 'duel') {
        built.paintMaterial.transparent = true;
        built.paintMaterial.opacity = 0.65;
        built.paintMaterial.color.set('#00e5ff');
      }
      this.scene.add(built.root);

      const offsetX = LANE_CENTERS[(i + 1) % LANE_CENTERS.length];
      const startZ = -12 - i * 11;
      const baseMax = (this.effectiveStats.topSpeed / 3.6) * (0.76 + (this.config.aiSkill - 0.55) * 0.52);

      this.rivals.push({
        built,
        offsetX,
        z: startZ,
        speedMs: 0,
        targetSpeedMs: Math.max(46, baseMax * (0.9 + (i % 3) * 0.06)),
        targetLaneOffset: offsetX,
        laneTimer: 2 + Math.random() * 4,
        skillFactor: this.config.aiSkill * (0.92 + Math.random() * 0.16),
        name: this.config.mode === 'duel' ? 'SHADOW GHOST' : spec.name,
        isGhost: this.config.mode === 'duel',
      });
    }
  }

  private createTrafficVehicleMesh(kind: 'sedan' | 'suv' | 'truck'): { group: THREE.Group; w: number; l: number } {
    const g = new THREE.Group();
    const colors = [0x94a3b8, 0x475569, 0x1e293b, 0x7f1d1d, 0x14532d, 0x1e3a8a, 0xd4d4d8, 0xb45309];
    const col = colors[Math.floor(Math.random() * colors.length)];
    const bodyMat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.4, metalness: 0.55 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.8 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x111216, roughness: 0.85 });

    const w = kind === 'truck' ? 2.4 : kind === 'suv' ? 2.05 : 1.88;
    const h = kind === 'truck' ? 2.9 : kind === 'suv' ? 1.82 : 1.42;
    const l = kind === 'truck' ? 7.6 : kind === 'suv' ? 4.8 : 4.45;

    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.52, l), bodyMat);
    lower.position.y = 0.34 + h * 0.26;
    lower.castShadow = true;
    g.add(lower);

    if (kind === 'truck') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(w * 0.98, h * 0.78, l * 0.72),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.65 }),
      );
      box.position.set(0, 0.34 + h * 0.54, l * 0.12);
      g.add(box);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.55, l * 0.24), bodyMat);
      cab.position.set(0, 0.34 + h * 0.48, -l * 0.36);
      g.add(cab);
    } else {
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, h * 0.44, l * 0.54), glassMat);
      cabin.position.set(0, 0.34 + h * 0.72, 0.15);
      g.add(cabin);
    }

    // Wheels
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.25, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const wh = new THREE.Mesh(wheelGeo, darkMat);
        wh.position.set(sx * w * 0.47, 0.36, sz * l * 0.32);
        g.add(wh);
      }
    }

    // Taillights
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
    for (const sx of [-1, 1]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.08), tlMat);
      tl.position.set(sx * w * 0.32, 0.78, l / 2 + 0.02);
      g.add(tl);
    }

    return { group: g, w, l };
  }

  private spawnTraffic(): void {
    const count = Math.round(7 + this.config.trafficDensity * 14);
    for (let i = 0; i < count; i++) {
      const kind = i % 7 === 0 ? 'truck' : i % 3 === 0 ? 'suv' : 'sedan';
      const { group, w, l } = this.createTrafficVehicleMesh(kind);
      const laneIdx = i % LANE_CENTERS.length;
      const z = -65 - i * (58 / Math.max(0.45, this.config.trafficDensity));
      const speedMs = (kind === 'truck' ? 17 : 22 + Math.random() * 11) * (laneIdx < 2 ? 1.1 : 0.92);
      this.scene.add(group);
      this.traffic.push({ mesh: group, laneIdx, z, speedMs, width: w, length: l, nearMissed: false });
    }
  }

  private spawnPolice(): void {
    const spec = CARS.find((c) => c.id === 'bmw-m5') ?? CARS[1];
    const cust = getDefaultCustomization(spec);
    for (let i = 0; i < 2; i++) {
      const built = buildCar(spec, cust, { isPolice: true, simple: true });
      this.scene.add(built.root);
      this.police.push({
        built,
        offsetX: i === 0 ? -3.2 : 3.2,
        z: 18 + i * 16,
        speedMs: 0,
        flashTimer: i * 0.25,
      });
    }
  }

  setTouchInput(patch: Partial<RaceInput>): void {
    this.touchInput = { ...this.touchInput, ...patch };
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'rear'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
  }

  setCamera(mode: CameraMode): void {
    this.cameraMode = mode;
  }

  recoverToCenter(): void {
    this.lateralX *= 0.25;
    this.lateralVel = 0;
    this.slipAngle = 0;
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  private pollGamepad(): { throttle: number; brake: number; steer: number; handbrake: boolean; nitro: boolean } | null {
    const pads = navigator.getGamepads?.();
    if (!pads) return null;
    const pad = Array.from(pads).find((p) => p && p.connected);
    if (!pad) return null;
    const dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
    return {
      steer: dead(pad.axes[0] ?? 0),
      throttle: pad.buttons[7]?.value ?? 0,
      brake: pad.buttons[6]?.value ?? 0,
      handbrake: Boolean(pad.buttons[0]?.pressed),
      nitro: Boolean(pad.buttons[1]?.pressed || pad.buttons[5]?.pressed),
    };
  }

  update(rawDt: number): void {
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    if (this.paused) return;

    this.timeElapsed += this.countdownTimer <= 0 ? dt : 0;

    // Countdown phase
    if (this.countdownTimer > 0) {
      this.countdownTimer -= dt;
      const curInt = Math.ceil(this.countdownTimer);
      if (curInt < this.lastCountdownInt && curInt >= 1 && curInt <= 3) {
        this.lastCountdownInt = curInt;
        this.audio.playCountdown(false);
      }
      if (this.countdownTimer <= 0) {
        this.goFlashTimer = 1.0;
        this.audio.playCountdown(true);
      }
      this.weather.update(dt, this.env.track.getCenterX(this.playerZ), this.env.track.getElevationY(this.playerZ), this.playerZ, performance.now() / 1000);
      this.updateCamera(dt);
      this.emitHud();
      return;
    }

    if (this.goFlashTimer > 0) this.goFlashTimer = Math.max(0, this.goFlashTimer - dt);
    if (this.checkpointBannerTimer > 0) {
      this.checkpointBannerTimer = Math.max(0, this.checkpointBannerTimer - dt);
      if (this.checkpointBannerTimer <= 0) this.checkpointBanner = '';
    }
    if (this.hitCooldown > 0) this.hitCooldown -= dt;

    const weatherMods = this.weather.getModifiers();
    const gp = this.pollGamepad();

    const throttle =
      this.finished
        ? 0
        : this.autoAccelerate || this.input.throttle || this.touchInput.throttle || (gp?.throttle ?? 0) > 0.2
        ? 1
        : 0;
    const brake = this.input.brake || this.touchInput.brake || (gp?.brake ?? 0) > 0.2 ? 1 : 0;
    const handbrake = Boolean(this.input.handbrake || this.touchInput.handbrake || gp?.handbrake);
    const wantNitro = Boolean(this.input.nitro || this.touchInput.nitro || gp?.nitro);

    let steerInput = 0;
    if (this.input.left || this.touchInput.left) steerInput -= 1;
    if (this.input.right || this.touchInput.right) steerInput += 1;
    if (Math.abs(this.touchInput.steerAnalog ?? 0) > 0.02) steerInput = this.touchInput.steerAnalog!;
    else if (gp && Math.abs(gp.steer) > 0.05) steerInput = gp.steer;

    // Effective car physics derived from car specs + upgrades + weather
    const baseTopSpeedMs = this.effectiveStats.topSpeed / 3.6;
    const accelPower = 11.5 + this.effectiveStats.acceleration * 0.21;
    const brakePower = 20 + this.effectiveStats.braking * 0.26;
    const handlingFactor = 0.72 + this.effectiveStats.handling * 0.008;
    const nitroPower = 1.24 + this.effectiveStats.nitro * 0.0022;
    const grip = weatherMods.gripMultiplier * (0.85 + handlingFactor * 0.16);

    // Nitro logic
    this.nitroActive = !this.finished && wantNitro && this.nitro > 2 && throttle > 0 && this.fuel > 0;
    if (this.nitroActive) {
      if (!this.nitroWasActive) this.onNitroUse?.();
      this.nitro = Math.max(0, this.nitro - dt * (24 - this.effectiveStats.nitro * 0.07));
      this.cameraShake = Math.max(this.cameraShake, 0.05);
    } else {
      this.nitro = Math.min(100, this.nitro + dt * (this.isDrifting ? 15 : 4.2));
    }
    this.nitroWasActive = this.nitroActive;

    // Longitudinal acceleration, braking, slope & drag
    const maxSpeedNow = this.nitroActive ? baseTopSpeedMs * nitroPower : baseTopSpeedMs;
    const slopeY = this.env.track.getSlopeY(this.playerZ);

    if (throttle > 0 && this.fuel > 0) {
      const speedRatio = Math.min(1.25, this.speedMs / Math.max(1, maxSpeedNow));
      const torque = Math.max(0.18, 1 - speedRatio * 0.84);
      const boost = this.nitroActive ? 1.85 : 1.0;
      this.speedMs += accelPower * torque * boost * dt;
      // Subtle fuel consumption on endurance/endless/career (replenished at checkpoints)
      this.fuel = Math.max(0, this.fuel - dt * (this.nitroActive ? 1.05 : 0.42));
    } else {
      // Natural engine braking & aero drag
      this.speedMs -= (3.8 + this.speedMs * 0.09) * dt;
    }

    if (brake > 0) {
      this.speedMs -= brakePower * (0.65 + grip * 0.35) * dt;
    }
    if (handbrake) {
      this.speedMs -= brakePower * 0.45 * dt;
    }

    // Slope gravity effect
    this.speedMs -= slopeY * 9.5 * dt;
    // Clamp speed
    this.speedMs = Math.max(0, Math.min(maxSpeedNow, this.speedMs));

    // Steering & lateral drift physics
    const speedFactor = Math.min(1, this.speedMs / 16);
    const turnAuthority = (14.5 + handlingFactor * 6.5) * speedFactor * (handbrake ? 1.38 : 1.0);
    const roadSlopeX = this.env.track.getSlopeX(this.playerZ);

    // Centrifugal force pushes player gently outward on curves!
    const centrifugal = roadSlopeX * this.speedMs * 0.58;
    const targetLatVel = steerInput * turnAuthority * (0.62 + grip * 0.38) - centrifugal * (1.15 - grip * 0.35);
    const response = (handbrake ? 3.2 : 6.8) * grip;
    this.lateralVel += (targetLatVel - this.lateralVel) * Math.min(1, dt * response);
    this.lateralX += this.lateralVel * dt;

    // Wall / guardrail collision
    const maxLat = ROAD_WIDTH / 2 - this.carSpec.width * 0.55 - 0.15;
    if (Math.abs(this.lateralX) > maxLat) {
      this.lateralX = Math.sign(this.lateralX) * maxLat;
      if (Math.abs(this.lateralVel) > 3.5 && this.hitCooldown <= 0) {
        this.audio.playCollision(Math.min(0.65, Math.abs(this.lateralVel) / 14));
        this.cameraShake = 0.25;
        this.health = Math.max(0, this.health - 4);
        this.collisions += 1;
        this.hitCooldown = 0.35;
        this.particles.emitSparks(new THREE.Vector3(this.env.track.getCenterX(this.playerZ) + this.lateralX, this.env.track.getElevationY(this.playerZ) + 0.5, this.playerZ), 8);
      }
      this.lateralVel *= -0.35;
      this.speedMs *= 0.94;
    }

    // Advance forward along -Z
    this.playerZ -= this.speedMs * dt;
    const speedKmh = this.speedMs * 3.6;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    // Drift detection & scoring
    const targetSlip = steerInput * (handbrake ? 0.42 : Math.abs(steerInput) > 0.4 && speedKmh > 110 && grip < 0.9 ? 0.24 : 0.08);
    this.slipAngle += (targetSlip - this.slipAngle) * Math.min(1, dt * 8);
    this.isDrifting = speedKmh > 75 && (handbrake || Math.abs(this.slipAngle) > 0.16) && Math.abs(steerInput) > 0.1;
    if (this.isDrifting) {
      this.currentDrift += (speedKmh * 0.45 + Math.abs(this.slipAngle) * 180) * dt;
    } else if (this.currentDrift > 0) {
      if (this.currentDrift >= 40) {
        this.driftScore += Math.round(this.currentDrift);
      }
      this.currentDrift = 0;
    }

    // Gearbox & RPM simulation
    const totalGears = this.carSpec.gears;
    const speedNorm = Math.min(1, this.speedMs / Math.max(1, baseTopSpeedMs));
    const desiredGear = Math.max(1, Math.min(totalGears, Math.floor(speedNorm * totalGears) + 1));
    if (desiredGear !== this.gear) {
      if (desiredGear > this.gear && throttle > 0) this.audio.playGearShift();
      this.gear = desiredGear;
    }
    const gearMin = (this.gear - 1) / totalGears;
    const gearSpan = 1 / totalGears;
    const gearRpm = (speedNorm - gearMin) / Math.max(0.08, gearSpan);
    this.rpmNorm = Math.max(0.14, Math.min(1.0, 0.22 + gearRpm * 0.78 + (this.nitroActive ? 0.12 : 0)));

    // Suspension pitch, roll, steer angle & wheel spin
    this.steerAngle += (steerInput * 0.48 - this.steerAngle) * Math.min(1, dt * 12);
    const targetPitch = brake > 0 ? 0.045 : this.nitroActive ? -0.055 : throttle > 0 ? -0.025 : 0;
    const targetRoll = -steerInput * Math.min(1, this.speedMs / 35) * 0.068;
    this.bodyPitch += (targetPitch - this.bodyPitch) * Math.min(1, dt * 8);
    this.bodyRoll += (targetRoll - this.bodyRoll) * Math.min(1, dt * 9);
    this.wheelSpin += (this.speedMs / 0.34) * dt;

    // Brake lights intensity (vivid glow when braking)
    for (const bl of this.playerBuilt.brakeLights) {
      const m = bl.material as THREE.MeshBasicMaterial;
      m.color.setHex(brake > 0 || handbrake ? 0xff5566 : 0xe01028);
    }

    // Update world transforms & recycling road segments
    this.updatePlayerTransform();
    this.env.update(this.playerZ);

    // Emit particles (nitro flames, exhaust smoke, drift smoke, wet spray, desert dust)
    this.emitCarParticles(weatherMods);
    this.particles.update(dt);

    // Update AI rivals, Traffic & Police
    this.updateRivals(dt);
    this.updateTraffic(dt);
    const policeDist = this.updatePolice(dt);

    // Checkpoints
    const distMeters = Math.max(0, -this.playerZ);
    if (this.config.distance > 0 && this.config.checkpoints > 0 && this.nextCheckpointIdx <= this.config.checkpoints) {
      const cpDist = (this.config.distance / (this.config.checkpoints + 1)) * this.nextCheckpointIdx;
      if (distMeters >= cpDist) {
        this.audio.playCheckpoint();
        this.fuel = Math.min(100, this.fuel + 22);
        this.nitro = Math.min(100, this.nitro + 18);
        this.checkpointBanner = `CHECKPOINT ${this.nextCheckpointIdx}/${this.config.checkpoints} · +FUEL`;
        this.checkpointBannerTimer = 2.0;
        this.nextCheckpointIdx += 1;
      }
    }

    // Weather & Sky update
    this.weather.update(
      dt,
      this.env.track.getCenterX(this.playerZ),
      this.env.track.getElevationY(this.playerZ),
      this.playerZ,
      performance.now() / 1000,
    );

    // Camera update
    this.updateCamera(dt);

    // Audio update
    this.audio.updateEngine({
      rpmNorm: this.rpmNorm,
      throttle,
      driftIntensity: this.isDrifting ? 0.9 : 0,
      nitroActive: this.nitroActive,
      weatherIntensity: weatherMods.ambientIntensity,
      weatherType: weatherMods.ambientAudio,
      policeIntensity: policeDist >= 0 ? Math.max(0, 1 - policeDist / 90) : 0,
      dt,
    });

    // Check win / lose conditions
    if (!this.finished) {
      if (this.fuel <= 0 && this.speedMs < 2) {
        this.finishRace(false, 'Out of Fuel');
      } else if (this.health <= 0) {
        this.finishRace(false, 'Vehicle Totaled');
      } else if (this.bustedProgress >= 100) {
        this.finishRace(false, 'Busted by Police');
      } else if (this.config.timeLimit > 0 && this.timeElapsed >= this.config.timeLimit) {
        if (this.config.mode === 'endless') {
          this.finishRace(true, 'Run Complete');
        } else {
          this.finishRace(false, 'Time Expired');
        }
      } else if (this.config.distance > 0 && distMeters >= this.config.distance) {
        if (this.config.mode === 'drift' && this.config.targetDriftScore && this.driftScore + Math.round(this.currentDrift) < this.config.targetDriftScore) {
          this.finishRace(false, `Drift Target ${this.config.targetDriftScore.toLocaleString()} Not Reached`);
        } else {
          const pos = this.computePosition();
          const win = this.config.mode === 'championship' ? pos === 1 : pos <= 3 || this.rivals.length === 0;
          this.finishRace(win, win ? (this.config.isChampionship ? 'Championship Winner!' : 'Finish Line Reached!') : `Finished P${pos}`);
        }
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.emitHud(policeDist);
    }
  }

  private updatePlayerTransform(): void {
    const cx = this.env.track.getCenterX(this.playerZ);
    const cy = this.env.track.getElevationY(this.playerZ);
    const slopeX = this.env.track.getSlopeX(this.playerZ);
    const slopeY = this.env.track.getSlopeY(this.playerZ);
    const roadYaw = Math.atan2(-slopeX, 1);
    const roadPitch = Math.atan2(slopeY, 1);

    this.playerBuilt.root.position.set(cx + this.lateralX, cy, this.playerZ);
    this.playerBuilt.root.rotation.order = 'YXZ';
    this.playerBuilt.root.rotation.y = roadYaw - this.slipAngle;
    this.playerBuilt.root.rotation.x = roadPitch;

    this.playerBuilt.bodyGroup.rotation.x = this.bodyPitch;
    this.playerBuilt.bodyGroup.rotation.z = this.bodyRoll;

    this.playerBuilt.wheelFL.rotation.y = -this.steerAngle;
    this.playerBuilt.wheelFR.rotation.y = -this.steerAngle;
    this.playerBuilt.steeringWheel.rotation.z = -this.steerAngle * 2.2;

    for (const sp of this.playerBuilt.wheelSpinMeshes) {
      sp.rotation.x = -this.wheelSpin;
    }
  }

  private emitCarParticles(weatherMods: ReturnType<WeatherSystem['getModifiers']>): void {
    const worldPos = this.playerBuilt.root.position;
    if (this.nitroActive) {
      for (const ex of this.playerBuilt.exhaustPositions) {
        const p = ex.clone().applyMatrix4(this.playerBuilt.root.matrixWorld);
        this.particles.emitNitro(p, -this.speedMs * 0.2);
      }
    } else if (this.speedMs > 18 && Math.random() < 0.28) {
      const ex = this.playerBuilt.exhaustPositions[0].clone().applyMatrix4(this.playerBuilt.root.matrixWorld);
      this.particles.emitSmoke(ex, 0xbec3cc, 0.5);
    }

    if (this.isDrifting) {
      const rearL = new THREE.Vector3(-0.85, 0.14, 1.4).applyMatrix4(this.playerBuilt.root.matrixWorld);
      const rearR = new THREE.Vector3(0.85, 0.14, 1.4).applyMatrix4(this.playerBuilt.root.matrixWorld);
      this.particles.emitSmoke(rearL, weatherMods.sandstorm ? 0xd9a05b : 0xebedf2, 1.3);
      this.particles.emitSmoke(rearR, weatherMods.sandstorm ? 0xd9a05b : 0xebedf2, 1.3);
    } else if (this.speedMs > 28 && (weatherMods.wetness > 0.5 || weatherMods.snowCoverage > 0.5 || weatherMods.sandstorm)) {
      if (Math.random() < 0.55) {
        const side = Math.random() < 0.5 ? -0.85 : 0.85;
        const p = new THREE.Vector3(side, 0.15, 1.5).applyMatrix4(this.playerBuilt.root.matrixWorld);
        const col = weatherMods.sandstorm ? 0xd9a05b : weatherMods.snowCoverage > 0.5 ? 0xf1f5f9 : 0xbfdfff;
        this.particles.emitSmoke(p, col, 0.9);
      }
    }
    void worldPos;
  }

  private updateRivals(dt: number): void {
    for (const r of this.rivals) {
      // Gentle rubber-banding keeps races exciting & competitive
      const distBehind = this.playerZ - r.z; // >0 means rival is ahead
      let target = r.targetSpeedMs;
      if (!r.isGhost) {
        if (distBehind > 140) target *= 0.84;
        else if (distBehind < -120) target *= 1.16;
      }

      r.speedMs += (target - r.speedMs) * Math.min(1, dt * 1.4);
      r.z -= r.speedMs * dt;

      // Lane weaving
      r.laneTimer -= dt;
      if (r.laneTimer <= 0) {
        r.laneTimer = 2.5 + Math.random() * 4.5;
        r.targetLaneOffset = LANE_CENTERS[Math.floor(Math.random() * LANE_CENTERS.length)];
      }
      r.offsetX += (r.targetLaneOffset - r.offsetX) * Math.min(1, dt * 1.6);

      const cx = this.env.track.getCenterX(r.z);
      const cy = this.env.track.getElevationY(r.z);
      const slopeX = this.env.track.getSlopeX(r.z);
      r.built.root.position.set(cx + r.offsetX, cy, r.z);
      r.built.root.rotation.y = Math.atan2(-slopeX, 1);

      for (const sp of r.built.wheelSpinMeshes) {
        sp.rotation.x -= (r.speedMs / 0.34) * dt;
      }

      // Collision check with player (non-ghost)
      if (!r.isGhost) {
        const dz = Math.abs(r.z - this.playerZ);
        const dx = Math.abs(r.offsetX - this.lateralX);
        if (dz < 4.2 && dx < 1.9 && this.hitCooldown <= 0) {
          this.handleImpact(Math.sign(this.lateralX - r.offsetX || 1), 0.72, 7);
          r.offsetX -= Math.sign(this.lateralX - r.offsetX || 1) * 1.2;
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    const recycleAhead = 420;
    const recycleBehind = 75;

    for (const t of this.traffic) {
      t.z -= t.speedMs * dt;

      // Recycle behind player to far ahead
      if (t.z > this.playerZ + recycleBehind) {
        t.z = this.playerZ - (recycleAhead + Math.random() * 140);
        t.laneIdx = Math.floor(Math.random() * LANE_CENTERS.length);
        t.nearMissed = false;
      }

      const laneX = LANE_CENTERS[t.laneIdx];
      const cx = this.env.track.getCenterX(t.z);
      const cy = this.env.track.getElevationY(t.z);
      const slopeX = this.env.track.getSlopeX(t.z);
      t.mesh.position.set(cx + laneX, cy, t.z);
      t.mesh.rotation.y = Math.atan2(-slopeX, 1);

      const dz = Math.abs(t.z - this.playerZ);
      const dx = Math.abs(laneX - this.lateralX);

      // Near miss bonus!
      if (!t.nearMissed && dz < 4.6 && dx >= t.width * 0.5 + 0.8 && dx < t.width * 0.5 + 2.4 && this.speedMs > 30) {
        t.nearMissed = true;
        this.nearMisses += 1;
        this.nitro = Math.min(100, this.nitro + 6);
        this.driftScore += 120;
      }

      // Collision check
      if (dz < (t.length + this.carSpec.length) * 0.44 && dx < (t.width + this.carSpec.width) * 0.44 && this.hitCooldown <= 0) {
        this.handleImpact(Math.sign(this.lateralX - laneX || 1), 0.95, 14);
        t.z -= 8; // push slightly forward so player doesn't get trapped
      }
    }
  }

  private updatePolice(dt: number): number {
    if (this.police.length === 0) return -1;
    let closest = 9999;

    for (const p of this.police) {
      const gap = p.z - this.playerZ; // >0 means police is behind player
      const chaseSpeed = Math.max(this.speedMs * (gap > 35 ? 1.16 : 0.98), 44 + this.config.aiSkill * 22);
      p.speedMs += (chaseSpeed - p.speedMs) * Math.min(1, dt * 1.8);
      p.z -= p.speedMs * dt;
      if (p.z < this.playerZ - 14) p.z = this.playerZ - 14; // stay alongside or behind

      // Steer toward player lane
      p.offsetX += (this.lateralX - p.offsetX) * Math.min(1, dt * 1.85);

      const cx = this.env.track.getCenterX(p.z);
      const cy = this.env.track.getElevationY(p.z);
      const slopeX = this.env.track.getSlopeX(p.z);
      p.built.root.position.set(cx + p.offsetX, cy, p.z);
      p.built.root.rotation.y = Math.atan2(-slopeX, 1);

      // Flash red/blue siren lightbar
      p.flashTimer += dt * 9;
      const redOn = Math.sin(p.flashTimer) > 0;
      if (p.built.policeLightRed && p.built.policeLightBlue && p.built.policePoint) {
        (p.built.policeLightRed.material as THREE.MeshBasicMaterial).color.setHex(redOn ? 0xff1e38 : 0x33050a);
        (p.built.policeLightBlue.material as THREE.MeshBasicMaterial).color.setHex(!redOn ? 0x0088ff : 0x051833);
        p.built.policePoint.color.setHex(redOn ? 0xff1e38 : 0x0088ff);
      }

      const dist = Math.hypot(p.z - this.playerZ, p.offsetX - this.lateralX);
      if (dist < closest) closest = dist;

      // Ram collision
      if (Math.abs(p.z - this.playerZ) < 4.5 && Math.abs(p.offsetX - this.lateralX) < 1.9 && this.hitCooldown <= 0) {
        this.handleImpact(Math.sign(this.lateralX - p.offsetX || 1), 0.85, 8);
      }
    }

    if (closest < 14 && this.speedMs < 24) {
      this.bustedProgress = Math.min(100, this.bustedProgress + dt * 28);
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - dt * 16);
    }
    return closest;
  }

  private handleImpact(pushSign: number, audioStrength: number, damage: number): void {
    this.audio.playCollision(audioStrength);
    this.cameraShake = 0.42;
    this.speedMs *= 0.62;
    this.lateralVel = pushSign * 9.5;
    this.health = Math.max(0, this.health - damage);
    this.collisions += 1;
    this.hitCooldown = 0.55;
    const p = this.playerBuilt.root.position.clone().add(new THREE.Vector3(0, 0.7, -1.5));
    this.particles.emitSparks(p, 16);
  }

  private updateCamera(dt: number): void {
    const rootPos = this.playerBuilt.root.position;
    const yaw = this.playerBuilt.root.rotation.y + this.slipAngle * 0.6;
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);

    // Dynamic FOV warp when speeding / nitro
    const targetFov = 62 + Math.min(18, (this.speedMs / 100) * 16) + (this.nitroActive ? 9 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
    const sx = (Math.random() - 0.5) * this.cameraShake;
    const sy = (Math.random() - 0.5) * this.cameraShake;

    const effectiveMode = this.lookBackHeld ? 'rear' : this.cameraMode;
    if (effectiveMode === 'cockpit') {
      const eyeOffset = new THREE.Vector3(-0.28, 1.12, -0.15).applyEuler(new THREE.Euler(0, this.playerBuilt.root.rotation.y, 0));
      this.camera.position.set(rootPos.x + eyeOffset.x + sx * 0.3, rootPos.y + eyeOffset.y + sy * 0.3, rootPos.z + eyeOffset.z);
      const look = new THREE.Vector3(-0.22, 0.95, -24).applyEuler(new THREE.Euler(0, this.playerBuilt.root.rotation.y, 0));
      this.camera.lookAt(rootPos.x + look.x, rootPos.y + look.y, rootPos.z + look.z);
    } else if (effectiveMode === 'rear') {
      const dist = 6.2;
      this.camera.position.set(rootPos.x - sinY * dist, rootPos.y + 2.35, rootPos.z - cosY * dist);
      this.camera.lookAt(rootPos.x + sinY * 14, rootPos.y + 1.1, rootPos.z + cosY * 14);
    } else {
      // Dynamic Third-person chase camera
      const dist = 7.4 + (this.nitroActive ? 0.9 : 0) + Math.min(0.8, this.speedMs * 0.008);
      const tx = rootPos.x + sinY * dist;
      const ty = rootPos.y + 2.65 + (this.nitroActive ? -0.18 : 0);
      const tz = rootPos.z + cosY * dist;
      this.camera.position.lerp(new THREE.Vector3(tx + sx, ty + sy, tz), Math.min(1, dt * 11));
      this.camera.lookAt(rootPos.x - sinY * 14, rootPos.y + 1.15, rootPos.z - cosY * 14);
    }
  }

  private computePosition(): number {
    let pos = 1;
    for (const r of this.rivals) {
      if (r.z < this.playerZ) pos += 1;
    }
    return pos;
  }

  private finishRace(victory: boolean, reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.audio.playVictory(victory);
    this.audio.stopEngine();
    this.audio.setMusicMode('menu');

    const totalDrift = this.driftScore + Math.round(this.currentDrift);
    const pos = this.computePosition();
    const totalRacers = this.rivals.length + 1;
    const distMeters = Math.max(0, Math.round(-this.playerZ));

    const stars = victory
      ? pos === 1 && this.collisions <= 4 && this.health >= 45
        ? 3
        : pos <= 2 || this.health >= 35
        ? 2
        : 1
      : 0;

    const baseReward = victory ? this.config.rewardCoins : Math.round(Math.min(450, distMeters * 0.03));
    const positionBonus = victory && totalRacers > 1 ? Math.max(0, (totalRacers - pos) * 180) : 0;
    const driftBonus = Math.round(totalDrift * 0.25);

    this.onFinish({
      victory,
      reason,
      config: this.config,
      position: pos,
      totalRacers,
      timeSeconds: this.timeElapsed,
      distanceMeters: distMeters,
      topSpeedKmh: Math.round(this.topSpeedKmh),
      driftScore: totalDrift,
      nearMisses: this.nearMisses,
      collisions: this.collisions,
      stars,
      baseReward,
      positionBonus,
      driftBonus,
      totalReward: baseReward + positionBonus + driftBonus,
    });
  }

  private emitHud(policeDistance = -1): void {
    const radarPoints: HudSnapshot['radarPoints'] = [];
    for (const r of this.rivals) {
      const dz = r.z - this.playerZ;
      if (Math.abs(dz) < 120) radarPoints.push({ x: r.offsetX - this.lateralX, z: dz, kind: 'ai' });
    }
    for (const t of this.traffic) {
      const dz = t.z - this.playerZ;
      if (Math.abs(dz) < 100) radarPoints.push({ x: LANE_CENTERS[t.laneIdx] - this.lateralX, z: dz, kind: 'traffic' });
    }
    for (const p of this.police) {
      const dz = p.z - this.playerZ;
      if (Math.abs(dz) < 120) radarPoints.push({ x: p.offsetX - this.lateralX, z: dz, kind: 'police' });
    }

    this.onHud({
      speedKmh: Math.round(this.speedMs * 3.6),
      rpmNorm: this.rpmNorm,
      gear: this.gear,
      nitro: Math.round(this.nitro),
      fuel: Math.round(this.fuel),
      health: Math.round(this.health),
      distanceMeters: Math.max(0, Math.round(-this.playerZ)),
      targetDistance: this.config.distance,
      position: this.computePosition(),
      totalRacers: this.rivals.length + 1,
      timeElapsed: this.timeElapsed,
      timeRemaining: this.config.timeLimit > 0 ? Math.max(0, this.config.timeLimit - this.timeElapsed) : 0,
      driftScore: this.driftScore,
      currentDrift: Math.round(this.currentDrift),
      isDrifting: this.isDrifting,
      nearMisses: this.nearMisses,
      countdown: this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : 0,
      goFlash: this.goFlashTimer > 0,
      checkpointBanner: this.checkpointBanner,
      cameraMode: this.cameraMode,
      policeDistance,
      bustedProgress: Math.round(this.bustedProgress),
      weather: this.config.weather.replace('_', ' ').toUpperCase(),
      wrongWay: false,
      radarPoints,
      nitroActive: this.nitroActive,
    });
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    this.audio.stopEngine();
    this.playerBuilt.dispose();
    this.rivals.forEach((r) => r.built.dispose());
    this.police.forEach((p) => p.built.dispose());
    this.particles.dispose();
    this.env.dispose(this.scene);
    this.weather.dispose(this.scene);
    this.envRT.dispose();
    this.pmrem.dispose();
  }
}
