import * as THREE from 'three';
import type { CountrySpec, TimeOfDay, WeatherType } from '../types.ts';
import type { TextureFactory } from './TextureFactory.ts';

export const ROAD_WIDTH = 17;
export const LANE_CENTERS = [-5.8, -2.0, 2.0, 5.8];
const SEG_LEN = 40;
const VISIBLE_AHEAD = 15; // 600m ahead
const VISIBLE_BEHIND = 2; // 80m behind

export class TrackMath {
  private seed: number;
  private curveScale: number;
  private hillScale: number;

  constructor(country: CountrySpec) {
    this.seed = country.index * 13.7 + 1.3;
    this.curveScale = country.isMountain ? 1.35 : country.id === 'autobahn' ? 0.55 : 0.9;
    this.hillScale = country.isMountain ? 1.55 : country.isDesert ? 0.65 : 0.4;
  }

  getCenterX(z: number): number {
    // Player drives toward -Z; smooth sweeping curves
    const s = -z * 0.0022;
    return (
      (Math.sin(s * 1.1 + this.seed) * 19 +
        Math.sin(s * 0.48 + this.seed * 1.7) * 26 +
        Math.sin(s * 2.15 + this.seed * 0.5) * 7) *
      this.curveScale
    );
  }

  getElevationY(z: number): number {
    const s = -z * 0.0024;
    return (Math.sin(s * 0.9 + this.seed * 0.8) * 5.2 + Math.sin(s * 1.75 + this.seed) * 2.2) * this.hillScale;
  }

  getSlopeX(z: number): number {
    const eps = 2.0;
    return (this.getCenterX(z - eps) - this.getCenterX(z + eps)) / (2 * eps);
  }

  getSlopeY(z: number): number {
    const eps = 2.0;
    return (this.getElevationY(z - eps) - this.getElevationY(z + eps)) / (2 * eps);
  }
}

interface RoadSegment {
  index: number;
  group: THREE.Group;
}

export class EnvironmentBuilder {
  readonly root = new THREE.Group();
  readonly track: TrackMath;
  private country: CountrySpec;
  private textures: TextureFactory;
  private raceDistance: number;
  private checkpoints: number;
  private segments: Map<number, RoadSegment> = new Map();

  private roadMat: THREE.MeshStandardMaterial;
  private terrainMat: THREE.MeshStandardMaterial;
  private barrierMat: THREE.MeshStandardMaterial;
  private facadeMatA: THREE.MeshStandardMaterial;
  private facadeMatB: THREE.MeshStandardMaterial;
  private waterPlane: THREE.Mesh | null = null;
  private nightMode: boolean;

  constructor(
    scene: THREE.Scene,
    country: CountrySpec,
    textures: TextureFactory,
    weather: WeatherType,
    timeOfDay: TimeOfDay,
    raceDistance: number,
    checkpoints: number,
  ) {
    this.country = country;
    this.textures = textures;
    this.raceDistance = raceDistance;
    this.checkpoints = checkpoints;
    this.track = new TrackMath(country);
    this.nightMode = timeOfDay === 'night' || timeOfDay === 'sunset';

    const wet = weather === 'rain' || weather === 'heavy_rain' || weather === 'thunderstorm';
    const snow = weather === 'snow' || country.isSnow;

    const roadTex = textures.getRoadTexture(country.roadColor, wet, snow);
    roadTex.repeat.set(1, 2);
    this.roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: wet ? 0.16 : snow ? 0.55 : 0.72,
      metalness: wet ? 0.35 : 0.08,
    });

    const terrainKind = country.isDesert ? 'sand' : country.isSnow ? 'snow' : country.isMountain ? 'grass' : 'city';
    const terrainTex = textures.getTerrainTexture(country.terrainColor, terrainKind);
    terrainTex.repeat.set(3, 2);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      roughness: snow ? 0.65 : 0.92,
      metalness: 0.02,
    });

    this.barrierMat = new THREE.MeshStandardMaterial({
      color: country.isSnow ? 0xc8d2dc : country.isDesert ? 0xb59c7a : 0x5c626d,
      roughness: 0.6,
      metalness: 0.25,
    });

    const facadeStyleA =
      country.id === 'tokyo' || country.id === 'singapore'
        ? 'neon'
        : country.id === 'dubai' || country.id === 'doha'
        ? 'gold'
        : country.id === 'amalfi' || country.id === 'paris'
        ? 'warm'
        : 'glass';
    const facadeStyleB = facadeStyleA === 'gold' ? 'glass' : facadeStyleA === 'neon' ? 'gold' : 'glass';

    const fTexA = textures.getBuildingFacade(facadeStyleA, this.nightMode);
    const fTexB = textures.getBuildingFacade(facadeStyleB, this.nightMode);
    this.facadeMatA = new THREE.MeshStandardMaterial({
      map: fTexA,
      roughness: 0.35,
      metalness: 0.5,
      emissive: new THREE.Color(this.nightMode ? 0x222630 : 0x050508),
      emissiveMap: this.nightMode ? fTexA : null,
      emissiveIntensity: this.nightMode ? 1.15 : 0,
    });
    this.facadeMatB = new THREE.MeshStandardMaterial({
      map: fTexB,
      roughness: 0.32,
      metalness: 0.55,
      emissive: new THREE.Color(this.nightMode ? 0x1e222e : 0x040406),
      emissiveMap: this.nightMode ? fTexB : null,
      emissiveIntensity: this.nightMode ? 0.95 : 0,
    });

    if (country.waterPresent) {
      const wGeo = new THREE.PlaneGeometry(1800, 1800);
      wGeo.rotateX(-Math.PI / 2);
      const wMat = new THREE.MeshStandardMaterial({
        color: this.nightMode ? 0x0c2138 : country.id === 'amalfi' || country.id === 'phuket' || country.id === 'goldcoast' ? 0x0e87a8 : 0x155e75,
        roughness: 0.14,
        metalness: 0.78,
      });
      this.waterPlane = new THREE.Mesh(wGeo, wMat);
      this.waterPlane.position.y = -8;
      this.root.add(this.waterPlane);
    }

    scene.add(this.root);
    this.update(0);
  }

  private rand(seed: number): number {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  }

  private buildGantry(zPos: number, label: string, subLabel: string, accent: string, checkered = false): THREE.Group {
    const g = new THREE.Group();
    const cx = this.track.getCenterX(zPos);
    const cy = this.track.getElevationY(zPos);
    g.position.set(cx, cy, zPos);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x17181d, roughness: 0.35, metalness: 0.8 });
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 8.6, 0.9), pillarMat);
      pillar.position.set(side * (ROAD_WIDTH / 2 + 1.0), 4.3, 0);
      pillar.castShadow = true;
      g.add(pillar);
    }

    const bannerTex = this.textures.getBannerTexture(label, subLabel, accent, checkered);
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    const banner = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.8, 2.7, 0.5), bannerMat);
    banner.position.set(0, 7.6, 0);
    g.add(banner);

    if (checkered) {
      const stripTex = this.textures.getCheckeredRoadStrip();
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(ROAD_WIDTH, 2.2),
        new THREE.MeshBasicMaterial({ map: stripTex }),
      );
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(0, 0.08, 0);
      g.add(strip);
    }
    return g;
  }

  private createSegment(index: number): RoadSegment {
    const group = new THREE.Group();
    const zStart = -index * SEG_LEN;
    const zEnd = zStart - SEG_LEN;
    const zMid = (zStart + zEnd) / 2;

    const x0 = this.track.getCenterX(zStart);
    const y0 = this.track.getElevationY(zStart);
    const x1 = this.track.getCenterX(zEnd);
    const y1 = this.track.getElevationY(zEnd);
    const xm = (x0 + x1) / 2;
    const ym = (y0 + y1) / 2;

    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = zEnd - zStart; // -SEG_LEN
    const horizLen = Math.hypot(dx, dz);
    const totalLen = Math.hypot(horizLen, dy);
    const yaw = Math.atan2(-dx, -dz);
    const pitch = Math.atan2(dy, horizLen);

    // Road deck plane aligned between zStart and zEnd
    const segHolder = new THREE.Group();
    segHolder.position.set(xm, ym, zMid);
    segHolder.rotation.order = 'YXZ';
    segHolder.rotation.y = yaw;
    segHolder.rotation.x = pitch;

    const roadGeo = new THREE.PlaneGeometry(ROAD_WIDTH, totalLen + 1.2);
    roadGeo.rotateX(-Math.PI / 2);
    const roadMesh = new THREE.Mesh(roadGeo, this.roadMat);
    roadMesh.receiveShadow = true;
    segHolder.add(roadMesh);

    // Concrete guard barriers on left & right
    const barrierGeo = new THREE.BoxGeometry(0.65, 1.05, totalLen + 1.2);
    for (const side of [-1, 1]) {
      const b = new THREE.Mesh(barrierGeo, this.barrierMat);
      b.position.set(side * (ROAD_WIDTH / 2 + 0.35), 0.5, 0);
      b.castShadow = true;
      b.receiveShadow = true;
      segHolder.add(b);
    }

    // Shoulders & wide terrain ground skirt
    const terrainGeo = new THREE.PlaneGeometry(130, totalLen + 1.8);
    terrainGeo.rotateX(-Math.PI / 2);
    for (const side of [-1, 1]) {
      // On coastal water tracks, leave ocean open on the right side
      if (this.country.waterPresent && side === 1 && !this.country.isDesert && this.country.id !== 'singapore') {
        const beach = new THREE.Mesh(new THREE.PlaneGeometry(16, totalLen + 1.5), this.terrainMat);
        beach.rotation.x = -Math.PI / 2;
        beach.position.set(ROAD_WIDTH / 2 + 8.5, -0.15, 0);
        segHolder.add(beach);
        continue;
      }
      const ground = new THREE.Mesh(terrainGeo, this.terrainMat);
      ground.position.set(side * (ROAD_WIDTH / 2 + 65.5), -0.12, 0);
      ground.receiveShadow = true;
      segHolder.add(ground);
    }

    // Streetlights along both sides
    if (index % 1 === 0) {
      const poleMat = new THREE.MeshStandardMaterial({ color: 0x262930, roughness: 0.45, metalness: 0.8 });
      const lampColor = this.country.id === 'tokyo' ? 0xff4d6d : this.country.id === 'singapore' ? 0x00e5ff : 0xffdf9e;
      const bulbMat = new THREE.MeshBasicMaterial({ color: this.nightMode ? lampColor : 0xdde2e8 });
      for (const side of [-1, 1]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7.2, 6), poleMat);
        pole.position.set(side * (ROAD_WIDTH / 2 + 1.1), 3.6, 0);
        segHolder.add(pole);

        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.12, 0.14), poleMat);
        arm.position.set(side * (ROAD_WIDTH / 2 + 0.2), 7.1, 0);
        segHolder.add(arm);

        const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.14, 0.35), bulbMat);
        bulb.position.set(side * (ROAD_WIDTH / 2 - 0.55), 7.0, 0);
        segHolder.add(bulb);
      }
    }

    // Periodic Tunnel section (for countries with tunnels)
    const isTunnel = this.country.hasTunnels && index > 8 && Math.floor(index / 6) % 9 === 4;
    if (isTunnel) {
      const archMat = new THREE.MeshStandardMaterial({ color: 0x202329, roughness: 0.9, metalness: 0.1, side: THREE.DoubleSide });
      const tunnelGeo = new THREE.CylinderGeometry(ROAD_WIDTH / 2 + 2.2, ROAD_WIDTH / 2 + 2.2, totalLen + 1.5, 12, 1, true, 0, Math.PI);
      tunnelGeo.rotateZ(Math.PI / 2);
      tunnelGeo.rotateY(Math.PI / 2);
      const arch = new THREE.Mesh(tunnelGeo, archMat);
      arch.position.set(0, 0.2, 0);
      segHolder.add(arch);

      const lightStrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.12, totalLen * 0.65),
        new THREE.MeshBasicMaterial({ color: 0xffe8a3 }),
      );
      lightStrip.position.set(0, ROAD_WIDTH / 2 + 1.7, 0);
      segHolder.add(lightStrip);
    }

    // Periodic Highway Bridge Trusses / Overhead Gantries
    const isBridge = this.country.hasBridges && !isTunnel && index > 10 && Math.floor(index / 5) % 11 === 7;
    if (isBridge) {
      const steelMat = new THREE.MeshStandardMaterial({ color: this.country.id === 'rio' || this.country.id === 'london' ? 0x6b7280 : 0x22262f, metalness: 0.78, roughness: 0.35 });
      for (const side of [-1, 1]) {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.8, 18, 0.8), steelMat);
        tower.position.set(side * (ROAD_WIDTH / 2 + 0.9), 9, 0);
        segHolder.add(tower);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(ROAD_WIDTH + 2.6, 0.9, 0.9), steelMat);
      beam.position.set(0, 17.5, 0);
      segHolder.add(beam);
    }

    // Biome-specific roadside scenery (buildings, mountains, trees, pyramids, neon arches)
    this.populateScenery(segHolder, index, isTunnel);

    group.add(segHolder);

    // Start gantry at index 0
    if (index === 0) {
      group.add(this.buildGantry(-10, 'SHADOW RACING 3D', `${this.country.city.toUpperCase()} · ${this.country.country.toUpperCase()}`, '#d4af37', true));
    }

    // Checkpoint gantries
    if (this.raceDistance > 0 && this.checkpoints > 0) {
      const cpInterval = this.raceDistance / (this.checkpoints + 1);
      for (let c = 1; c <= this.checkpoints; c++) {
        const cpDist = c * cpInterval;
        const cpIdx = Math.round(cpDist / SEG_LEN);
        if (cpIdx === index) {
          group.add(this.buildGantry(-cpDist, `CHECKPOINT ${c}/${this.checkpoints}`, `${Math.round(cpDist)} M`, '#00e5ff', false));
        }
      }
      // Finish gantry
      const finIdx = Math.round(this.raceDistance / SEG_LEN);
      if (finIdx === index) {
        group.add(this.buildGantry(-this.raceDistance, 'FINISH', 'ULTIMATE WORLD EDITION', '#ffd166', true));
      }
    }

    // Speed-limit/destination gantry on Autobahn / Tokyo / Singapore
    if (!isTunnel && index > 3 && index % 18 === 0 && (this.country.id === 'autobahn' || this.country.id === 'tokyo' || this.country.id === 'singapore')) {
      const msg = this.country.id === 'autobahn' ? 'NO LIMIT' : this.country.id === 'tokyo' ? 'SHUTO EXPRESS' : 'MARINA BAY';
      group.add(this.buildGantry(zMid, msg, this.country.city.toUpperCase(), this.country.accentColor, false));
    }

    this.root.add(group);
    return { index, group };
  }

  private populateScenery(seg: THREE.Group, index: number, isTunnel: boolean): void {
    const c = this.country;
    const sides = c.waterPresent && !c.isDesert && c.id !== 'singapore' ? [-1] : [-1, 1];

    const isCity = ['dubai', 'doha', 'tokyo', 'la', 'paris', 'london', 'goldcoast', 'rio', 'barcelona', 'singapore'].includes(c.id);
    const isPalm = ['dubai', 'doha', 'la', 'goldcoast', 'rio', 'phuket', 'barcelona'].includes(c.id);

    for (const side of sides) {
      const r1 = this.rand(index * 7 + side * 3);
      const r2 = this.rand(index * 13 + side * 11);

      // City skyscrapers
      if (isCity && !isTunnel && r1 > 0.14) {
        const bW = 8 + r1 * 12;
        const bD = 10 + r2 * 14;
        const isTower = c.id === 'dubai' || c.id === 'doha' || c.id === 'singapore' || c.id === 'tokyo';
        const bH = (isTower ? 28 : 16) + r1 * (isTower ? 78 : 34);
        const mat = r2 > 0.5 ? this.facadeMatA : this.facadeMatB;
        const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bW, bH, bD), mat);
        bMesh.position.set(side * (ROAD_WIDTH / 2 + 16 + r2 * 22), bH / 2 - 0.5, (r1 - 0.5) * 18);
        seg.add(bMesh);

        // Spire topper for Dubai / Doha / Paris
        if ((c.id === 'dubai' || c.id === 'doha' || c.id === 'paris') && r2 > 0.65) {
          const spire = new THREE.Mesh(
            new THREE.ConeGeometry(bW * 0.25, 24, 4),
            new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.9, roughness: 0.2 }),
          );
          spire.position.set(bMesh.position.x, bH + 11.5, bMesh.position.z);
          seg.add(spire);
        }

        // Neon billboard in Tokyo / Singapore
        if ((c.id === 'tokyo' || c.id === 'singapore') && r1 > 0.62) {
          const nColor = r2 > 0.5 ? 0xff4d6d : 0x00e5ff;
          const sign = new THREE.Mesh(
            new THREE.BoxGeometry(0.6, 5.5, 9),
            new THREE.MeshBasicMaterial({ color: nColor }),
          );
          sign.position.set(side * (ROAD_WIDTH / 2 + 9.5), 11 + r2 * 8, 0);
          seg.add(sign);
        }
      }

      // Pyramids & sand dunes in Sahara / desert (safely clear of highway barriers)
      if (c.isDesert && r1 > 0.35) {
        if (c.id === 'sahara' && index % 6 === 0 && side === -1) {
          const pyrRadius = 32 + r2 * 16;
          const pyr = new THREE.Mesh(
            new THREE.ConeGeometry(pyrRadius, 42 + r1 * 22, 4),
            new THREE.MeshStandardMaterial({ color: 0xb38246, roughness: 0.92 }),
          );
          pyr.position.set(side * (ROAD_WIDTH / 2 + pyrRadius + 28), 18, 0);
          pyr.rotation.y = Math.PI / 4;
          seg.add(pyr);
        } else {
          const duneRad = 12 + r1 * 12;
          const scaleX = 1.35;
          const halfSpan = duneRad * scaleX;
          const dune = new THREE.Mesh(
            new THREE.SphereGeometry(duneRad, 12, 8),
            new THREE.MeshStandardMaterial({ color: 0xb98b52, roughness: 0.96, metalness: 0.0 }),
          );
          dune.scale.set(scaleX, 0.34, 1.25);
          // Place strictly outside the road barrier + safety margin (+14m)
          dune.position.set(side * (ROAD_WIDTH / 2 + 18 + halfSpan + r2 * 18), -1.6, 0);
          seg.add(dune);
        }
      }

      // Mountains & alpine peaks
      if (c.isMountain && r1 > 0.1) {
        const mh = 26 + r2 * 52;
        const mr = 20 + r1 * 22;
        const rockColor = c.isSnow ? 0x6c7a89 : c.id === 'rio' ? 0x2f5e39 : c.id === 'himalayas' ? 0x736b63 : 0x4f5d52;
        const peak = new THREE.Mesh(
          new THREE.ConeGeometry(mr, mh, 6),
          new THREE.MeshStandardMaterial({ color: rockColor, roughness: 0.92 }),
        );
        peak.position.set(side * (ROAD_WIDTH / 2 + 28 + r1 * 26), mh / 2 - 4, (r2 - 0.5) * 14);
        seg.add(peak);

        if (c.isSnow) {
          const cap = new THREE.Mesh(
            new THREE.ConeGeometry(mr * 0.44, mh * 0.38, 6),
            new THREE.MeshStandardMaterial({ color: 0xeef5fc, roughness: 0.6 }),
          );
          cap.position.set(peak.position.x, mh * 0.78 - 2, peak.position.z);
          seg.add(cap);
        }
      }

      // Trees (palms or pines)
      if (!c.isDesert && !isTunnel && r2 > 0.22) {
        for (let t = 0; t < 2; t++) {
          const tx = side * (ROAD_WIDTH / 2 + 4.8 + t * 3.8 + r1 * 3);
          const tz = (t - 0.5) * 18;
          if (isPalm) {
            const trunk = new THREE.Mesh(
              new THREE.CylinderGeometry(0.2, 0.34, 7.5, 6),
              new THREE.MeshStandardMaterial({ color: 0x6e4e2e, roughness: 0.95 }),
            );
            trunk.position.set(tx, 3.7, tz);
            seg.add(trunk);
            const crown = new THREE.Mesh(
              new THREE.DodecahedronGeometry(2.2, 0),
              new THREE.MeshStandardMaterial({ color: 0x2c7a3b, roughness: 0.85 }),
            );
            crown.scale.set(1.3, 0.45, 1.3);
            crown.position.set(tx, 7.5, tz);
            seg.add(crown);
          } else {
            const trunk = new THREE.Mesh(
              new THREE.CylinderGeometry(0.22, 0.32, 3.0, 5),
              new THREE.MeshStandardMaterial({ color: 0x4b3621, roughness: 0.95 }),
            );
            trunk.position.set(tx, 1.5, tz);
            seg.add(trunk);
            const leafColor = c.isSnow ? 0xcfe2ed : 0x234d2c;
            const pine = new THREE.Mesh(
              new THREE.ConeGeometry(2.2, 7.2, 6),
              new THREE.MeshStandardMaterial({ color: leafColor, roughness: 0.88 }),
            );
            pine.position.set(tx, 5.4, tz);
            seg.add(pine);
          }
        }
      }
    }

    // Paris tower landmark silhouette on the horizon
    if (c.id === 'paris' && index % 15 === 6) {
      const tower = new THREE.Mesh(
        new THREE.ConeGeometry(11, 88, 4),
        new THREE.MeshStandardMaterial({ color: 0x8d7249, metalness: 0.7, roughness: 0.4 }),
      );
      tower.position.set(-56, 40, 0);
      seg.add(tower);
    }
    // Airport control tower on Autobahn/Singapore
    if (c.isAirport && index % 20 === 10) {
      const shaft = new THREE.Mesh(
        new THREE.CylinderGeometry(2.2, 3.2, 26, 8),
        new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.5 }),
      );
      shaft.position.set(34, 13, 0);
      seg.add(shaft);
      const pod = new THREE.Mesh(
        new THREE.CylinderGeometry(5.8, 3.6, 5.2, 8),
        new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.2 }),
      );
      pod.position.set(34, 28, 0);
      seg.add(pod);
    }
  }

  update(playerZ: number): void {
    const currentIdx = Math.floor(-playerZ / SEG_LEN);
    const minIdx = Math.max(-1, currentIdx - VISIBLE_BEHIND);
    const maxIdx = currentIdx + VISIBLE_AHEAD;

    // Remove out-of-range segments
    for (const [idx, seg] of this.segments.entries()) {
      if (idx < minIdx || idx > maxIdx) {
        this.root.remove(seg.group);
        seg.group.traverse((o) => {
          if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        });
        this.segments.delete(idx);
      }
    }

    // Create newly entering segments
    for (let i = minIdx; i <= maxIdx; i++) {
      if (!this.segments.has(i)) {
        this.segments.set(i, this.createSegment(i));
      }
    }

    if (this.waterPlane) {
      this.waterPlane.position.z = playerZ - 180;
      this.waterPlane.position.x = this.track.getCenterX(playerZ);
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
    this.segments.forEach((seg) => {
      seg.group.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
      });
    });
    this.segments.clear();
    this.roadMat.dispose();
    this.terrainMat.dispose();
    this.barrierMat.dispose();
    this.facadeMatA.dispose();
    this.facadeMatB.dispose();
  }
}
