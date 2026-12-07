import * as THREE from 'three';

/** Pooled instanced cube particles (chips, puffs, sparks) plus floating text sprites. One draw call for all particles. */
const MAX = 320;

export class Fx {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly geo = new THREE.BoxGeometry(1, 1, 1);
  private readonly material = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8 });
  private readonly px = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly maxLife = new Float32Array(MAX);
  private readonly size = new Float32Array(MAX);
  private readonly grow = new Float32Array(MAX);
  /** 0..1 share of particles to spawn (graphics quality). */
  density = 1;
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly col = new THREE.Color();
  private texts: { sprite: THREE.Sprite; tex: THREE.CanvasTexture; t: number; y0: number; aspect: number; scale: number }[] = [];

  constructor() {
    this.mesh = new THREE.InstancedMesh(this.geo, this.material, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.s.set(0, 0, 0);
    for (let i = 0; i < MAX; i++) {
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.col.setHex(0xffffff));
    }
    this.group.add(this.mesh);
  }

  /** Burst of `n` cubes at a point. `up` biases the launch upward; `grow` > 0 makes smoke-like puffs that swell. */
  burst(x: number, y: number, z: number, color: number, n: number, speed = 3, size = 0.18, life = 0.7, grow = 0): void {
    this.col.setHex(color);
    const count = this.density >= 1 ? n : Math.max(1, Math.round(n * this.density));
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.px[i * 3] = x;
      this.px[i * 3 + 1] = y;
      this.px[i * 3 + 2] = z;
      this.vel[i * 3] = Math.cos(a) * sp;
      this.vel[i * 3 + 1] = sp * (0.6 + Math.random() * 0.9);
      this.vel[i * 3 + 2] = Math.sin(a) * sp;
      this.life[i] = this.maxLife[i] = life * (0.7 + Math.random() * 0.5);
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      this.grow[i] = grow;
      this.mesh.setColorAt(i, this.col);
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /** Floating text that rises and fades ("+2 Copper"). */
  text(text: string, color: string, x: number, y: number, z: number, scale = 1): void {
    const c = document.createElement('canvas');
    const g = c.getContext('2d')!;
    const font = '900 56px system-ui, sans-serif';
    g.font = font;
    c.width = Math.ceil(g.measureText(text).width) + 24;
    c.height = 84;
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 12;
    g.lineJoin = 'round';
    g.strokeStyle = '#2b1a12';
    g.strokeText(text, c.width / 2, 44);
    g.fillStyle = color;
    g.fillText(text, c.width / 2, 44);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    const h = 0.9 * scale;
    sprite.scale.set((h * c.width) / c.height, h, 1);
    sprite.position.set(x, y, z);
    sprite.renderOrder = 20;
    this.group.add(sprite);
    this.texts.push({ sprite, tex, t: 0, y0: y, aspect: c.width / c.height, scale });
  }

  update(dt: number): void {
    let dirty = false;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i]! -= dt;
      dirty = true;
      const k = Math.max(0, this.life[i]! / this.maxLife[i]!);
      if (this.grow[i]! === 0) this.vel[i * 3 + 1]! -= 12 * dt;
      this.px[i * 3]! += this.vel[i * 3]! * dt;
      this.px[i * 3 + 1]! += this.vel[i * 3 + 1]! * dt;
      this.px[i * 3 + 2]! += this.vel[i * 3 + 2]! * dt;
      if (this.px[i * 3 + 1]! < 0.05 && this.grow[i]! === 0) {
        this.px[i * 3 + 1] = 0.05;
        this.vel[i * 3 + 1] = Math.abs(this.vel[i * 3 + 1]!) * 0.3;
        this.vel[i * 3]! *= 0.6;
        this.vel[i * 3 + 2]! *= 0.6;
      }
      const sz = this.grow[i]! > 0 ? this.size[i]! * (1 + (1 - k) * this.grow[i]!) * k * 1.6 : this.size[i]! * Math.min(1, k * 3);
      this.s.set(sz, sz, sz);
      this.p.set(this.px[i * 3]!, this.px[i * 3 + 1]!, this.px[i * 3 + 2]!);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
      if (this.life[i]! <= 0) {
        this.s.set(0, 0, 0);
        this.m.compose(this.p, this.q, this.s);
        this.mesh.setMatrixAt(i, this.m);
      }
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i]!;
      t.t += dt;
      const k = t.t / 1.3;
      t.sprite.position.y = t.y0 + 1.6 * t.scale * (1 - (1 - k) * (1 - k));
      (t.sprite.material as THREE.SpriteMaterial).opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
      const pop = k < 0.12 ? 0.6 + (k / 0.12) * 0.5 : 1.1 - Math.min(0.1, (k - 0.12) * 0.5);
      t.sprite.scale.x = t.aspect * 0.9 * t.scale * pop;
      t.sprite.scale.y = 0.9 * t.scale * pop;
      if (k >= 1) {
        t.sprite.removeFromParent();
        (t.sprite.material as THREE.SpriteMaterial).dispose();
        t.tex.dispose();
        this.texts.splice(i, 1);
      }
    }
  }

  dispose(): void {
    for (const t of this.texts) {
      t.sprite.removeFromParent();
      (t.sprite.material as THREE.SpriteMaterial).dispose();
      t.tex.dispose();
    }
    this.texts = [];
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.material.dispose();
  }
}
