import * as THREE from 'three';
import type { HoverButton } from '../world/HoverButton';
import styles from './InfoCard.module.css';

/**
 * The floating info card above the hovered button. Plain DOM (no Preact) because it moves every
 * frame; its text only changes when the button or its info changes.
 */
export class InfoCard {
  private readonly el: HTMLDivElement;
  private readonly title: HTMLDivElement;
  private readonly body: HTMLDivElement;
  private readonly action: HTMLDivElement;
  private shown: HoverButton | null = null;
  private lastKey = '';
  private readonly v = new THREE.Vector3();

  constructor(parent: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = styles.card!;
    this.title = document.createElement('div');
    this.title.className = styles.title!;
    this.body = document.createElement('div');
    this.body.className = styles.body!;
    this.action = document.createElement('div');
    this.action.className = styles.action!;
    this.el.append(this.title, this.body, this.action);
    this.el.style.display = 'none';
    parent.appendChild(this.el);
  }

  update(button: HoverButton | null, camera: THREE.Camera): void {
    if (!button) {
      if (this.shown) this.el.style.display = 'none';
      this.shown = null;
      return;
    }
    const info = button.info();
    const key = `${info.title}|${info.body}|${info.action}|${info.state}`;
    if (button !== this.shown || key !== this.lastKey) {
      this.title.textContent = info.title;
      this.body.textContent = info.body;
      this.action.textContent = info.action;
      this.action.className = `${styles.action} ${info.state === 'locked' ? styles.locked : ''}`;
      this.lastKey = key;
    }
    this.shown = button;
    // Anchor just above the button, but never over the HUD (cash counter and friends) or off screen.
    button.root.getWorldPosition(this.v);
    this.v.y += 1.6;
    this.v.project(camera);
    if (this.v.z > 1) {
      this.el.style.display = 'none';
      return;
    }
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = (this.v.x * 0.5 + 0.5) * vw;
    const y = (-this.v.y * 0.5 + 0.5) * vh;
    this.el.style.display = 'block';
    const w = this.el.offsetWidth;
    const h = this.el.offsetHeight;
    const pad = 8;
    let left = x - w / 2;
    let top = y - h - 14;
    let arrow = true;
    const hud = this.hudRect();
    const hits = (l: number, t: number) => !!hud && l < hud.right + pad && l + w > hud.left - pad && t < hud.bottom + pad && t + h > hud.top - pad;
    if (top < pad || hits(left, top)) {
      // Try below the button, then bottom-centre.
      arrow = false;
      top = y + 70;
      if (top + h > vh - pad || hits(left, top)) top = vh - h - 24;
    }
    const cl = Math.max(pad, Math.min(vw - w - pad, left));
    if (cl !== left) arrow = false;
    left = cl;
    top = Math.max(pad, Math.min(vh - h - pad, top));
    this.el.classList.toggle(styles.noArrow!, !arrow);
    this.el.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  private hudRect(): DOMRect | null {
    const cash = document.getElementById('cash-counter');
    const col = cash?.parentElement;
    return col ? col.getBoundingClientRect() : null;
  }
}
