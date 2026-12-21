import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CarSpec, CarCustomization } from '../types.ts';
import { buildCar, type BuiltCar } from './CarBuilder.ts';
import type { TextureFactory } from './TextureFactory.ts';

export class GarageScene {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private turntable = new THREE.Group();
  private currentCar: BuiltCar | null = null;
  private autoRotate = true;
  private orbitYaw = Math.PI * 0.22;
  private orbitPitch = 0.22;
  private orbitDist = 6.2;
  private targetYaw = Math.PI * 0.22;
  private targetPitch = 0.22;
  private targetDist = 6.2;
  private isDragging = false;
  private lastX = 0;
  private lastY = 0;
  private domElement: HTMLElement;
  private mode: 'menu' | 'garage' = 'menu';

  private boundDown: (e: PointerEvent) => void;
  private boundMove: (e: PointerEvent) => void;
  private boundUp: () => void;
  private boundWheel: (e: WheelEvent) => void;

  constructor(renderer: THREE.WebGLRenderer, textures: TextureFactory, domElement: HTMLElement) {
    this.domElement = domElement;
    this.camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 120);

    // Rich HDR-like studio reflections for metallic clearcoat car paint
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.background = new THREE.Color(0x07080c);
    this.scene.fog = new THREE.FogExp2(0x07080c, 0.032);

    this.buildShowroom(textures);
    this.scene.add(this.turntable);

    this.boundDown = (e) => {
      if (this.mode !== 'garage') return;
      this.isDragging = true;
      this.autoRotate = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    };
    this.boundMove = (e) => {
      if (!this.isDragging || this.mode !== 'garage') return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.targetYaw -= dx * 0.008;
      this.targetPitch = Math.max(0.06, Math.min(0.68, this.targetPitch + dy * 0.005));
    };
    this.boundUp = () => {
      this.isDragging = false;
    };
    this.boundWheel = (e) => {
      if (this.mode !== 'garage') return;
      this.targetDist = Math.max(4.0, Math.min(9.5, this.targetDist + e.deltaY * 0.004));
    };

    domElement.addEventListener('pointerdown', this.boundDown);
    window.addEventListener('pointermove', this.boundMove);
    window.addEventListener('pointerup', this.boundUp);
    domElement.addEventListener('wheel', this.boundWheel, { passive: true });
  }

  private buildShowroom(textures: TextureFactory): void {
    // Wide obsidian marble floor
    const floorTex = textures.getFloorGridTexture();
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(32, 64),
      new THREE.MeshStandardMaterial({
        map: floorTex,
        roughness: 0.22,
        metalness: 0.72,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Raised turntable platform
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.85, 0.18, 48),
      new THREE.MeshStandardMaterial({ color: 0x111218, roughness: 0.2, metalness: 0.75 }),
    );
    plinth.position.y = 0.09;
    plinth.receiveShadow = true;
    this.scene.add(plinth);

    // Glowing gold trim ring around turntable
    const goldRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.68, 0.035, 12, 72),
      new THREE.MeshBasicMaterial({ color: 0xe6bf47 }),
    );
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 0.175;
    this.scene.add(goldRing);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(7.2, 0.03, 8, 72),
      new THREE.MeshBasicMaterial({ color: 0x735b1c }),
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = 0.03;
    this.scene.add(outerRing);

    // Architectural dark showroom pillars with vertical gold LED strips
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x121319, roughness: 0.4, metalness: 0.65 });
    const stripMat = new THREE.MeshBasicMaterial({ color: 0xe0b84f });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const px = Math.cos(a) * 14.5;
      const pz = Math.sin(a) * 14.5;
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 10, 1.1), pillarMat);
      pillar.position.set(px, 5, pz);
      pillar.lookAt(0, 5, 0);
      this.scene.add(pillar);

      const led = new THREE.Mesh(new THREE.BoxGeometry(0.08, 7.6, 0.08), stripMat);
      led.position.set(Math.cos(a) * 13.85, 4.6, Math.sin(a) * 13.85);
      this.scene.add(led);
    }

    // Overhead circular softbox light halo
    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(4.8, 0.12, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0xfff3d6 }),
    );
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 5.4;
    this.scene.add(halo);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight(0xfef3c7, 0x0b0c12, 0.65);
    this.scene.add(hemi);

    const key = new THREE.SpotLight(0xfff5dc, 65, 30, Math.PI / 4, 0.55, 1.2);
    key.position.set(5, 8.5, 6);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    this.scene.add(key);

    const rimGold = new THREE.DirectionalLight(0xd4af37, 1.6);
    rimGold.position.set(-7, 4, -6);
    this.scene.add(rimGold);

    const rimCool = new THREE.DirectionalLight(0x60a5fa, 1.0);
    rimCool.position.set(7, 3, -5);
    this.scene.add(rimCool);
  }

  setMode(mode: 'menu' | 'garage'): void {
    this.mode = mode;
    if (mode === 'menu') {
      this.autoRotate = true;
      this.targetPitch = 0.16;
      this.targetDist = 6.5;
    } else {
      this.targetPitch = 0.22;
      this.targetDist = 6.0;
    }
  }

  setAutoRotate(on: boolean): void {
    this.autoRotate = on;
  }

  setCameraPreset(preset: 'front' | 'rear' | 'side' | 'interior' | 'top'): void {
    this.autoRotate = false;
    switch (preset) {
      case 'front':
        this.targetYaw = Math.PI;
        this.targetPitch = 0.14;
        this.targetDist = 5.6;
        break;
      case 'rear':
        this.targetYaw = 0;
        this.targetPitch = 0.18;
        this.targetDist = 5.6;
        break;
      case 'side':
        this.targetYaw = Math.PI / 2;
        this.targetPitch = 0.12;
        this.targetDist = 6.2;
        break;
      case 'interior':
        this.targetYaw = Math.PI * 0.15;
        this.targetPitch = 0.34;
        this.targetDist = 3.2;
        break;
      case 'top':
        this.targetYaw = Math.PI * 0.25;
        this.targetPitch = 0.68;
        this.targetDist = 7.4;
        break;
    }
  }

  showCar(spec: CarSpec, customization: CarCustomization): void {
    if (this.currentCar) {
      this.turntable.remove(this.currentCar.root);
      this.currentCar.dispose();
    }
    this.currentCar = buildCar(spec, customization, { withSpotlights: false });
    this.currentCar.root.position.y = 0.18;
    // Slight headlight glow in showroom
    this.currentCar.neonLight.intensity = customization.neonEnabled ? 6.5 : 0;
    this.turntable.add(this.currentCar.root);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  update(dt: number): void {
    if (this.autoRotate) {
      this.targetYaw += dt * (this.mode === 'menu' ? 0.22 : 0.32);
    }
    this.orbitYaw += (this.targetYaw - this.orbitYaw) * Math.min(1, dt * 7);
    this.orbitPitch += (this.targetPitch - this.orbitPitch) * Math.min(1, dt * 7);
    this.orbitDist += (this.targetDist - this.orbitDist) * Math.min(1, dt * 7);

    const cx = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
    const cy = Math.sin(this.orbitPitch) * this.orbitDist + 0.8;
    const cz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;

    this.camera.position.set(cx, cy, cz);
    const lookX = this.mode === 'menu' ? -0.9 : 0;
    this.camera.lookAt(lookX, 0.78, 0);
  }

  dispose(): void {
    this.domElement.removeEventListener('pointerdown', this.boundDown);
    window.removeEventListener('pointermove', this.boundMove);
    window.removeEventListener('pointerup', this.boundUp);
    this.domElement.removeEventListener('wheel', this.boundWheel);
    this.currentCar?.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
  }
}
