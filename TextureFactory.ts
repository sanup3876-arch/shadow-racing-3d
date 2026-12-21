import * as THREE from 'three';

export class TextureFactory {
  private cache = new Map<string, THREE.CanvasTexture>();

  dispose(): void {
    this.cache.forEach((t) => t.dispose());
    this.cache.clear();
  }

  getRoadTexture(baseHex: string, wet = false, snow = false): THREE.CanvasTexture {
    const key = `road_${baseHex}_${wet}_${snow}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const w = 512;
    const h = 512;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);

    // Subtle aggregate asphalt speckle
    for (let i = 0; i < 6500; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const shade = Math.random() > 0.5 ? 255 : 0;
      const alpha = snow ? 0.08 : 0.045 + Math.random() * 0.045;
      ctx.fillStyle = `rgba(${shade},${shade},${shade},${alpha})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle tire wear tracks
    ctx.fillStyle = wet ? 'rgba(0,0,0,0.28)' : 'rgba(0,0,0,0.16)';
    for (const laneCenter of [0.16, 0.38, 0.62, 0.84]) {
      ctx.fillRect(w * laneCenter - 20, 0, 12, h);
      ctx.fillRect(w * laneCenter + 8, 0, 12, h);
    }

    if (snow) {
      // Frosted edges
      const gL = ctx.createLinearGradient(0, 0, 80, 0);
      gL.addColorStop(0, 'rgba(220,235,248,0.85)');
      gL.addColorStop(1, 'rgba(220,235,248,0)');
      ctx.fillStyle = gL;
      ctx.fillRect(0, 0, 80, h);
      const gR = ctx.createLinearGradient(w, 0, w - 80, 0);
      gR.addColorStop(0, 'rgba(220,235,248,0.85)');
      gR.addColorStop(1, 'rgba(220,235,248,0)');
      ctx.fillStyle = gR;
      ctx.fillRect(w - 80, 0, 80, h);
    }

    // Rumble strips on outer borders
    const stripeH = 32;
    for (let y = 0; y < h; y += stripeH) {
      ctx.fillStyle = (y / stripeH) % 2 === 0 ? '#c82333' : '#f1f3f5';
      ctx.fillRect(0, y, 14, stripeH);
      ctx.fillRect(w - 14, y, 14, stripeH);
    }

    // Solid white shoulder lines
    ctx.fillStyle = 'rgba(245,245,248,0.88)';
    ctx.fillRect(22, 0, 6, h);
    ctx.fillRect(w - 28, 0, 6, h);

    // Center gold double line
    ctx.fillStyle = 'rgba(232,189,70,0.9)';
    ctx.fillRect(w / 2 - 7, 0, 4, h);
    ctx.fillRect(w / 2 + 3, 0, 4, h);

    // Dashed lane dividers
    ctx.fillStyle = 'rgba(238,240,245,0.75)';
    for (let y = 16; y < h; y += 96) {
      ctx.fillRect(w * 0.26, y, 5, 48);
      ctx.fillRect(w * 0.74, y, 5, 48);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.cache.set(key, tex);
    return tex;
  }

  getTerrainTexture(baseHex: string, kind: 'sand' | 'snow' | 'grass' | 'city'): THREE.CanvasTexture {
    const key = `terrain_${baseHex}_${kind}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    if (kind === 'sand') {
      ctx.strokeStyle = 'rgba(255,235,190,0.12)';
      ctx.lineWidth = 3;
      for (let y = 0; y < size; y += 14) {
        ctx.beginPath();
        for (let x = 0; x <= size; x += 16) {
          ctx.lineTo(x, y + Math.sin((x / size) * Math.PI * 2 + y * 0.1) * 4);
        }
        ctx.stroke();
      }
    } else if (kind === 'snow') {
      for (let i = 0; i < 1200; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(155,180,210,0.12)';
        ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
      }
    } else {
      for (let i = 0; i < 1600; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.09)';
        ctx.fillRect(Math.random() * size, Math.random() * size, 3, 3);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  getBuildingFacade(style: 'glass' | 'neon' | 'warm' | 'gold', nightMode: boolean): THREE.CanvasTexture {
    const key = `facade_${style}_${nightMode}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const w = 128;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    const baseBg =
      style === 'gold' ? '#1c1812' : style === 'neon' ? '#0e1120' : style === 'warm' ? '#2c2520' : '#17202b';
    ctx.fillStyle = baseBg;
    ctx.fillRect(0, 0, w, h);

    const cols = 6;
    const rows = 16;
    const padX = 5;
    const padY = 4;
    const cw = (w - padX * (cols + 1)) / cols;
    const ch = (h - padY * (rows + 1)) / rows;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = Math.random() < (nightMode ? 0.62 : 0.35);
        if (lit) {
          if (style === 'neon') {
            ctx.fillStyle = Math.random() < 0.3 ? '#ff4d6d' : Math.random() < 0.5 ? '#00e5ff' : '#ffd166';
          } else if (style === 'gold') {
            ctx.fillStyle = Math.random() < 0.4 ? '#f4d06f' : '#c9a227';
          } else if (style === 'warm') {
            ctx.fillStyle = Math.random() < 0.5 ? '#ffdf9e' : '#e0a96d';
          } else {
            ctx.fillStyle = nightMode ? (Math.random() < 0.4 ? '#ffe8b3' : '#9ad1f5') : '#5d8aa8';
          }
        } else {
          ctx.fillStyle = nightMode ? '#141923' : '#263445';
        }
        ctx.fillRect(padX + c * (cw + padX), padY + r * (ch + padY), cw, ch);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    this.cache.set(key, tex);
    return tex;
  }

  getBannerTexture(text: string, subText: string, accent = '#d4af37', checkered = false): THREE.CanvasTexture {
    const key = `banner_${text}_${subText}_${accent}_${checkered}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const w = 1024;
    const h = 192;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, w, h);

    if (checkered) {
      const sq = 32;
      for (let x = 0; x < w; x += sq) {
        for (let r = 0; r < 2; r++) {
          ctx.fillStyle = ((x / sq) + r) % 2 === 0 ? '#f4f4f6' : '#111216';
          ctx.fillRect(x, r === 0 ? 0 : h - sq, sq, sq);
        }
      }
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, w, 12);
      ctx.fillRect(0, h - 12, w, 12);
    }

    ctx.fillStyle = accent;
    ctx.font = 'bold 68px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 - 14);

    ctx.fillStyle = '#f2f3f5';
    ctx.font = '600 28px Rajdhani, sans-serif';
    ctx.fillText(subText, w / 2, h / 2 + 42);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  getCheckeredRoadStrip(): THREE.CanvasTexture {
    const key = 'checkered_strip';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const w = 512;
    const h = 64;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const sq = 32;
    for (let y = 0; y < h; y += sq) {
      for (let x = 0; x < w; x += sq) {
        ctx.fillStyle = ((x / sq) + (y / sq)) % 2 === 0 ? '#ffffff' : '#0a0b0e';
        ctx.fillRect(x, y, sq, sq);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  getFloorGridTexture(): THREE.CanvasTexture {
    const key = 'garage_floor';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 20, size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#1e2028');
    grad.addColorStop(0.7, '#111218');
    grad.addColorStop(1, '#08090d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(212,175,55,0.22)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size * 0.36, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.cache.set(key, tex);
    return tex;
  }

  getSoftParticleTexture(): THREE.CanvasTexture {
    const key = 'soft_particle';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 64;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    this.cache.set(key, tex);
    return tex;
  }
}
