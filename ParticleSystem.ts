import * as THREE from 'three';

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  r: number;
  g: number;
  b: number;
}

export class ParticleSystem {
  readonly points: THREE.Points;
  private maxParticles: number;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private geometry: THREE.BufferGeometry;

  constructor(texture: THREE.Texture, maxParticles = 420) {
    this.maxParticles = maxParticles;
    this.positions = new Float32Array(maxParticles * 3);
    this.colors = new Float32Array(maxParticles * 3);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setDrawRange(0, 0);

    const mat = new THREE.PointsMaterial({
      size: 1.05,
      map: texture,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.NormalBlending,
      sizeAttenuation: true,
    });

    this.points = new THREE.Points(this.geometry, mat);
    this.points.frustumCulled = false;
  }

  emit(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    life: number,
  ): void {
    if (this.particles.length >= this.maxParticles) {
      this.particles.shift();
    }
    const c = new THREE.Color(colorHex);
    this.particles.push({
      x: pos.x,
      y: pos.y,
      z: pos.z,
      vx: vel.x,
      vy: vel.y,
      vz: vel.z,
      age: 0,
      life,
      r: c.r,
      g: c.g,
      b: c.b,
    });
  }

  emitNitro(pos: THREE.Vector3, forwardVelZ: number): void {
    this.emit(
      pos,
      new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.4, forwardVelZ + 12 + Math.random() * 8),
      Math.random() < 0.45 ? 0xffd166 : 0x00d9ff,
      0.22 + Math.random() * 0.14,
    );
  }

  emitSmoke(pos: THREE.Vector3, colorHex = 0xdadce0, intensity = 1): void {
    this.emit(
      pos,
      new THREE.Vector3((Math.random() - 0.5) * 2.2 * intensity, 0.9 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
      colorHex,
      0.45 + Math.random() * 0.35,
    );
  }

  emitSparks(pos: THREE.Vector3, count = 14): void {
    for (let i = 0; i < count; i++) {
      this.emit(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 14, 2 + Math.random() * 8, (Math.random() - 0.5) * 14),
        Math.random() < 0.5 ? 0xffd166 : 0xff6b00,
        0.3 + Math.random() * 0.25,
      );
    }
  }

  update(dt: number): void {
    let write = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 0.35 * dt; // subtle rise

      const fade = 1 - p.age / p.life;
      this.positions[write * 3] = p.x;
      this.positions[write * 3 + 1] = p.y;
      this.positions[write * 3 + 2] = p.z;
      this.colors[write * 3] = p.r * fade;
      this.colors[write * 3 + 1] = p.g * fade;
      this.colors[write * 3 + 2] = p.b * fade;
      this.particles[write] = p;
      write += 1;
    }
    this.particles.length = write;
    this.geometry.setDrawRange(0, write);
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.particles = [];
    this.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
