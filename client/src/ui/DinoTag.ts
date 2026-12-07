import type * as THREE from 'three';
import { RARITY_INFO, type DinoDef } from '@qztycoon/shared';
import styles from './Dino.module.css';

/** Floating "Name · Lv N" tag over the dino under the pointer. Plain DOM, moved every frame. */
export class DinoTag {
  private readonly el = document.createElement('div');
  private readonly name = document.createElement('b');
  private readonly rar = document.createElement('span');
  private key = '';
  private readonly v: THREE.Vector3;

  constructor(parent: HTMLElement, scratch: THREE.Vector3) {
    this.v = scratch;
    this.el.className = styles.tag!;
    this.el.append(this.name, this.rar);
    parent.appendChild(this.el);
  }

  show(def: DinoDef, level: number, world: THREE.Vector3, camera: THREE.Camera): void {
    const key = `${def.id}|${level}`;
    if (key !== this.key) {
      this.key = key;
      const info = RARITY_INFO[def.rarity];
      this.name.textContent = `${def.name} · Lv ${level}`;
      this.rar.textContent = info.name;
      this.rar.style.background = `#${info.color.toString(16).padStart(6, '0')}`;
    }
    this.v.copy(world).project(camera);
    if (this.v.z > 1) return this.hide();
    const x = (this.v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.v.y * 0.5 + 0.5) * window.innerHeight;
    this.el.style.display = 'block';
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }

  hide(): void {
    this.el.style.display = 'none';
    this.key = '';
  }
}
