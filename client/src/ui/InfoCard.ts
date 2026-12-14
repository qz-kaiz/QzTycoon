import * as THREE from 'three';
import type { HoverButton } from '../world/HoverButton';
import styles from './InfoCard.module.css';

function part(name: string) {
  const el = document.createElement('div');
  el.className = name;
  return el;
}

function updateText(el: HTMLElement, value: string): void {
  if (el.textContent !== value) el.textContent = value;
}

/** Follow the coin each frame, but only reformat prices and measure the HUD on the slower UI tick. */
export class InfoCard {
  private readonly el = part(styles.card!);
  private readonly title = part(styles.title!);
  private readonly price = part(styles.price!);
  private readonly body = part(styles.body!);
  private readonly effect = part(styles.effect!);
  private readonly action = part(styles.action!);
  private readonly v = new THREE.Vector3();
  private shown: HoverButton | null = null;
  private nextRead = 0;
  private width = 0;
  private height = 0;
  private zones: DOMRect[] = [];
  private left = NaN;
  private top = NaN;

  constructor(parent: HTMLElement) {
    const heading = part(styles.heading!);
    heading.append(this.title, this.price);
    this.el.append(heading, this.body, this.effect, this.action);
    this.el.hidden = true;
    parent.appendChild(this.el);
  }

  private refresh(button: HoverButton): void {
    const info = button.info();
    updateText(this.title, info.title);
    updateText(this.price, info.price ?? '');
    updateText(this.effect, info.effect ?? '');
    updateText(this.body, info.body);
    updateText(this.action, info.action);
    this.action.classList.toggle(styles.locked!, info.state === 'locked');
    this.width = this.el.offsetWidth;
    this.height = this.el.offsetHeight;
    this.zones = Array.from(document.querySelectorAll('[data-hud-zone]'), (el) => el.getBoundingClientRect());
  }

  private fits(x: number, y: number): boolean {
    const right = x + this.width;
    const bottom = y + this.height;
    if (x < 8 || y < 8 || right > innerWidth - 8 || bottom > innerHeight - 88) return false;
    for (const zone of this.zones) {
      if (x < zone.right + 6 && right > zone.left - 6 && y < zone.bottom + 6 && bottom > zone.top - 6) return false;
    }
    return true;
  }

  update(button: HoverButton | null, camera: THREE.Camera): void {
    if (button) button.root.getWorldPosition(this.v).project(camera);
    if (!button || Math.abs(this.v.z) > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) {
      if (this.shown) this.el.hidden = true;
      this.shown = null;
      return;
    }
    const now = performance.now();
    const changed = this.shown !== button;
    if (changed || now >= this.nextRead) {
      if (changed) this.el.hidden = false;
      this.refresh(button);
      this.shown = button;
      this.nextRead = now + 125;
    }

    const x = (this.v.x * 0.5 + 0.5) * innerWidth;
    const y = (-this.v.y * 0.5 + 0.5) * innerHeight;
    const gap = Math.max(34, Math.min(110, innerHeight * 0.105));
    const left = Math.max(8, Math.min(innerWidth - this.width - 8, x - this.width / 2));
    const side = Math.max(8, Math.min(innerHeight - this.height - 90, y - this.height / 2));
    let l = left;
    let t = y - gap - this.height;
    if (!this.fits(l, t)) {
      if (this.fits(l, y + gap)) t = y + gap;
      else if (this.fits(x + gap, side)) { l = x + gap; t = side; }
      else if (this.fits(x - gap - this.width, side)) { l = x - gap - this.width; t = side; }
      else t = y < innerHeight / 2 ? innerHeight - this.height - 90 : Math.max(8, y - gap - this.height);
    }
    l = Math.round(l);
    t = Math.round(Math.max(8, Math.min(innerHeight - this.height - 8, t)));
    if (l === this.left && t === this.top) return;
    this.left = l;
    this.top = t;
    this.el.style.transform = `translate(${l}px, ${t}px)`;
  }
}
