import * as THREE from 'three';
import type { WeatherType, TimeOfDay } from '../types.ts';

export interface WeatherPhysicsModifiers {
  gripMultiplier: number;
  headlightsOn: boolean;
  wetness: number;
  snowCoverage: number;
  sandstorm: boolean;
  ambientAudio: 'rain' | 'wind' | 'none';
  ambientIntensity: number;
}

export class WeatherSystem {
  readonly group = new THREE.Group();
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  private skyMesh: THREE.Mesh;
  private skyMat: THREE.ShaderMaterial;
  private precipPoints: THREE.Points | null = null;
  private precipVelocities: Float32Array | null = null;
  private starsPoints: THREE.Points | null = null;
  private sunDisc: THREE.Mesh;
  private lightningTimer = 6;
  private flashIntensity = 0;
  private weather: WeatherType = 'sunny';
  private timeOfDay: TimeOfDay = 'day';
  private onThunder?: () => void;

  constructor(scene: THREE.Scene, weather: WeatherType, timeOfDay: TimeOfDay, onThunder?: () => void) {
    this.weather = weather;
    this.timeOfDay = timeOfDay;
    this.onThunder = onThunder;

    const palette = this.getPalette();

    // Sky dome gradient shader
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(palette.skyTop) },
        horizonColor: { value: new THREE.Color(palette.skyHorizon) },
        bottomColor: { value: new THREE.Color(palette.skyBottom) },
        uTime: { value: 0 },
        cloudOpacity: { value: weather === 'sunny' ? 0.25 : 0.6 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform float uTime;
        uniform float cloudOpacity;
        varying vec3 vWorldPos;
        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                     mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = dir.y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.65));
          if (h > 0.04) {
            vec2 uv = dir.xz / (h + 0.18) * 2.1 + vec2(uTime * 0.015, uTime * 0.008);
            float c = noise(uv) * 0.6 + noise(uv * 2.3) * 0.4;
            float cloud = smoothstep(0.52, 0.85, c) * smoothstep(0.04, 0.28, h);
            col = mix(col, mix(horizonColor, vec3(1.0, 0.98, 0.95), 0.35), cloud * cloudOpacity);
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(620, 24, 16), this.skyMat);
    this.group.add(this.skyMesh);

    // Sun / Moon disc
    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(timeOfDay === 'night' ? 14 : 26, 24),
      new THREE.MeshBasicMaterial({
        color: timeOfDay === 'night' ? 0xdbeafe : timeOfDay === 'sunset' ? 0xffb703 : 0xfff3c4,
        fog: false,
      }),
    );
    const sunElev = timeOfDay === 'day' ? 180 : timeOfDay === 'sunrise' || timeOfDay === 'sunset' ? 68 : 165;
    this.sunDisc.position.set(timeOfDay === 'sunrise' ? -240 : 120, sunElev, -480);
    this.group.add(this.sunDisc);

    // Stars at night
    if (timeOfDay === 'night') {
      const starGeo = new THREE.BufferGeometry();
      const count = 420;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.44;
        const r = 560;
        pos[i * 3] = Math.cos(theta) * Math.sin(phi) * r;
        pos[i * 3 + 1] = Math.cos(phi) * r + 40;
        pos[i * 3 + 2] = Math.sin(theta) * Math.sin(phi) * r;
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.starsPoints = new THREE.Points(
        starGeo,
        new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: true, fog: false }),
      );
      this.group.add(this.starsPoints);
    }

    // Hemisphere + directional sun/moon lighting
    this.hemiLight = new THREE.HemisphereLight(palette.hemiSky, palette.hemiGround, palette.hemiIntensity);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(palette.sunColor, palette.sunIntensity);
    this.sunLight.position.set(timeOfDay === 'sunrise' ? -80 : 60, timeOfDay === 'day' ? 110 : 48, -50);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 55;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    scene.fog = new THREE.FogExp2(palette.fogColor, palette.fogDensity);
    scene.background = new THREE.Color(palette.fogColor);
    scene.add(this.group);

    this.buildPrecipitation();
  }

  private getPalette(): {
    skyTop: number;
    skyHorizon: number;
    skyBottom: number;
    fogColor: number;
    fogDensity: number;
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    sunColor: number;
    sunIntensity: number;
  } {
    const isStorm = this.weather === 'thunderstorm' || this.weather === 'heavy_rain';
    const isRain = this.weather === 'rain' || isStorm;
    const isSand = this.weather === 'sandstorm';
    const isSnow = this.weather === 'snow';
    const isFog = this.weather === 'fog';

    if (isSand) {
      return {
        skyTop: 0x8f5b28,
        skyHorizon: 0xd9a05b,
        skyBottom: 0x9b6b34,
        fogColor: 0xc99252,
        fogDensity: 0.0085,
        hemiSky: 0xffd28a,
        hemiGround: 0x7a5122,
        hemiIntensity: 1.05,
        sunColor: 0xffbe6b,
        sunIntensity: 1.8,
      };
    }
    if (this.timeOfDay === 'night') {
      return {
        skyTop: isStorm ? 0x05070e : 0x060918,
        skyHorizon: isStorm ? 0x131926 : 0x182138,
        skyBottom: 0x07080d,
        fogColor: isFog ? 0x1a2030 : 0x0e1322,
        fogDensity: isFog ? 0.0095 : isStorm ? 0.0068 : 0.0038,
        hemiSky: 0x3b4d78,
        hemiGround: 0x14151c,
        hemiIntensity: 0.72,
        sunColor: 0x9ec5fe,
        sunIntensity: 0.85,
      };
    }
    if (this.timeOfDay === 'sunset') {
      return {
        skyTop: isRain ? 0x262f45 : 0x2c2240,
        skyHorizon: isRain ? 0x7d5a50 : 0xf48c42,
        skyBottom: 0x2a1f24,
        fogColor: isRain ? 0x5c4b4e : 0xc97b53,
        fogDensity: isFog ? 0.008 : 0.0032,
        hemiSky: 0xffb38a,
        hemiGround: 0x3d2e28,
        hemiIntensity: 0.95,
        sunColor: 0xff9f50,
        sunIntensity: 2.1,
      };
    }
    if (this.timeOfDay === 'sunrise') {
      return {
        skyTop: 0x2a547e,
        skyHorizon: 0xf7b281,
        skyBottom: 0x3b4252,
        fogColor: isFog ? 0xb5bcc7 : 0xdba98d,
        fogDensity: isFog ? 0.008 : 0.003,
        hemiSky: 0xffd6b8,
        hemiGround: 0x454f5e,
        hemiIntensity: 1.05,
        sunColor: 0xffd09e,
        sunIntensity: 2.0,
      };
    }
    // Day
    return {
      skyTop: isStorm ? 0x2b3648 : isRain ? 0x4e6078 : isSnow ? 0x7ea1bd : 0x1e6fb8,
      skyHorizon: isStorm ? 0x536173 : isRain ? 0x8ea0b5 : isSnow ? 0xdbe6ef : 0xaad4f5,
      skyBottom: 0x6c7a89,
      fogColor: isFog ? 0xaab4c0 : isStorm ? 0x4e5c6e : isSnow ? 0xcbd7e3 : 0x9ec6e8,
      fogDensity: isFog ? 0.009 : isStorm ? 0.0055 : isRain ? 0.004 : isSnow ? 0.0048 : 0.0019,
      hemiSky: isStorm ? 0x7d8ea3 : 0xdbeafe,
      hemiGround: isSnow ? 0xaebbc7 : 0x5c5c54,
      hemiIntensity: isStorm ? 0.95 : 1.25,
      sunColor: isStorm ? 0x9cb3c9 : 0xfff7e6,
      sunIntensity: isStorm ? 1.15 : isRain ? 1.55 : 2.35,
    };
  }

  private buildPrecipitation(): void {
    const w = this.weather;
    if (w === 'sunny' || w === 'fog') return;

    const count =
      w === 'thunderstorm' || w === 'heavy_rain' ? 1400 : w === 'rain' ? 900 : w === 'snow' ? 800 : 750;
    const pos = new Float32Array(count * 3);
    const vel = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 90;
      pos[i * 3 + 1] = Math.random() * 38;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 110;
      vel[i] = w === 'snow' ? 4 + Math.random() * 3 : w === 'sandstorm' ? 10 + Math.random() * 14 : 38 + Math.random() * 18;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));

    const mat = new THREE.PointsMaterial({
      color: w === 'sandstorm' ? 0xe0a95f : w === 'snow' ? 0xf8fbff : 0xbddcff,
      size: w === 'snow' ? 0.45 : w === 'sandstorm' ? 0.65 : 0.28,
      transparent: true,
      opacity: w === 'sandstorm' ? 0.48 : w === 'snow' ? 0.85 : 0.65,
      depthWrite: false,
    });

    this.precipVelocities = vel;
    this.precipPoints = new THREE.Points(geo, mat);
    this.precipPoints.frustumCulled = false;
    this.group.add(this.precipPoints);
  }

  getModifiers(): WeatherPhysicsModifiers {
    const night = this.timeOfDay === 'night' || this.timeOfDay === 'sunset';
    switch (this.weather) {
      case 'heavy_rain':
        return { gripMultiplier: 0.72, headlightsOn: true, wetness: 1.0, snowCoverage: 0, sandstorm: false, ambientAudio: 'rain', ambientIntensity: 0.9 };
      case 'thunderstorm':
        return { gripMultiplier: 0.68, headlightsOn: true, wetness: 1.0, snowCoverage: 0, sandstorm: false, ambientAudio: 'rain', ambientIntensity: 1.0 };
      case 'rain':
        return { gripMultiplier: 0.82, headlightsOn: true, wetness: 0.75, snowCoverage: 0, sandstorm: false, ambientAudio: 'rain', ambientIntensity: 0.6 };
      case 'snow':
        return { gripMultiplier: 0.64, headlightsOn: night || true, wetness: 0.2, snowCoverage: 1.0, sandstorm: false, ambientAudio: 'wind', ambientIntensity: 0.65 };
      case 'sandstorm':
        return { gripMultiplier: 0.76, headlightsOn: true, wetness: 0, snowCoverage: 0, sandstorm: true, ambientAudio: 'wind', ambientIntensity: 0.95 };
      case 'fog':
        return { gripMultiplier: 0.92, headlightsOn: true, wetness: 0.25, snowCoverage: 0, sandstorm: false, ambientAudio: 'wind', ambientIntensity: 0.25 };
      default:
        return { gripMultiplier: 1.0, headlightsOn: night, wetness: 0, snowCoverage: 0, sandstorm: false, ambientAudio: 'none', ambientIntensity: 0 };
    }
  }

  update(dt: number, anchorX: number, anchorY: number, anchorZ: number, timeSec: number): void {
    this.group.position.set(anchorX, anchorY, anchorZ);
    this.skyMat.uniforms.uTime.value = timeSec;
    this.sunDisc.lookAt(anchorX, anchorY, anchorZ);

    // Keep directional shadow frustum locked near the player car
    this.sunLight.position.set(anchorX + (this.timeOfDay === 'sunrise' ? -60 : 50), anchorY + (this.timeOfDay === 'day' ? 95 : 44), anchorZ - 45);
    this.sunLight.target.position.set(anchorX, anchorY, anchorZ - 18);

    // Update precipitation around anchor
    if (this.precipPoints && this.precipVelocities) {
      const attr = this.precipPoints.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const count = this.precipVelocities.length;
      const isSand = this.weather === 'sandstorm';
      const isSnow = this.weather === 'snow';
      for (let i = 0; i < count; i++) {
        if (isSand) {
          arr[i * 3] += this.precipVelocities[i] * dt * 1.4;
          arr[i * 3 + 1] -= dt * 1.6;
          if (arr[i * 3] > 45) arr[i * 3] = -45;
          if (arr[i * 3 + 1] < -2) arr[i * 3 + 1] = 24;
        } else {
          arr[i * 3 + 1] -= this.precipVelocities[i] * dt;
          if (isSnow) arr[i * 3] += Math.sin(timeSec * 1.6 + i) * dt * 1.8;
          if (arr[i * 3 + 1] < -2) {
            arr[i * 3 + 1] = 36;
            arr[i * 3] = (Math.random() - 0.5) * 90;
            arr[i * 3 + 2] = (Math.random() - 0.5) * 110;
          }
        }
      }
      attr.needsUpdate = true;
    }

    // Thunderstorm lightning flash
    if (this.weather === 'thunderstorm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.flashIntensity = 3.8;
        this.lightningTimer = 4.5 + Math.random() * 7;
        this.onThunder?.();
      }
      if (this.flashIntensity > 0) {
        this.flashIntensity = Math.max(0, this.flashIntensity - dt * 12);
        this.hemiLight.intensity = this.getPalette().hemiIntensity + this.flashIntensity;
      }
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
    scene.remove(this.sunLight);
    scene.remove(this.sunLight.target);
    scene.remove(this.hemiLight);
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
      const m = (o as THREE.Mesh).material;
      if (Array.isArray(m)) m.forEach((mm) => mm.dispose());
      else m?.dispose();
    });
  }
}
