import * as THREE from 'three';

// Shared geometry for all player views (disposed with the last view via refcount).
let sharedRefs = 0;
let bodyGeo: THREE.BoxGeometry | null = null;
let noseGeo: THREE.BoxGeometry | null = null;

/** Placeholder avatar: a 1x2x1 box with a nose block and a floating name label. */
export class PlayerView {
  readonly root = new THREE.Group();
  private readonly bodyMat: THREE.MeshStandardMaterial;
  private readonly noseMat: THREE.MeshStandardMaterial;
  private readonly label: THREE.Sprite;
  private readonly labelMat: THREE.SpriteMaterial;
  private readonly labelTex: THREE.CanvasTexture;

  constructor(name: string, color: number) {
    if (sharedRefs++ === 0) {
      bodyGeo = new THREE.BoxGeometry(1, 2, 1);
      noseGeo = new THREE.BoxGeometry(0.4, 0.4, 0.5);
    }
    this.bodyMat = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7 });
    this.noseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.7 });

    const body = new THREE.Mesh(bodyGeo!, this.bodyMat);
    body.position.y = 1;
    body.castShadow = true;
    // Forward is +Z in local space; rotY from the server rotates around Y with atan2(vx, vz).
    const nose = new THREE.Mesh(noseGeo!, this.noseMat);
    nose.position.set(0, 1.5, 0.7);
    nose.castShadow = true;
    this.root.add(body, nose);

    this.labelTex = makeLabelTexture(name);
    this.labelMat = new THREE.SpriteMaterial({ map: this.labelTex, depthTest: false, transparent: true });
    this.label = new THREE.Sprite(this.labelMat);
    const aspect = this.labelTex.image.width / this.labelTex.image.height;
    this.label.scale.set(1.0 * aspect, 1.0, 1);
    this.label.position.y = 2.9;
    this.label.renderOrder = 10;
    this.root.add(this.label);
  }

  setPose(x: number, y: number, z: number, rotY: number): void {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotY;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.bodyMat.dispose();
    this.noseMat.dispose();
    this.labelMat.dispose();
    this.labelTex.dispose();
    if (--sharedRefs === 0) {
      bodyGeo?.dispose();
      noseGeo?.dispose();
      bodyGeo = null;
      noseGeo = null;
    }
  }
}

function makeLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = 'bold 40px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 32;
  canvas.width = w;
  canvas.height = 64;
  ctx.font = font;
  ctx.fillStyle = 'rgba(20,20,28,0.72)';
  ctx.beginPath();
  ctx.roundRect(0, 4, w, 56, 18);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, 33);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
