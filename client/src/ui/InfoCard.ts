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
    // Anchor just above the button.
    button.root.getWorldPosition(this.v);
    this.v.y += 1.6;
    this.v.project(camera);
    if (this.v.z > 1) {
      this.el.style.display = 'none';
      return;
    }
    const x = (this.v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.v.y * 0.5 + 0.5) * window.innerHeight;
    this.el.style.display = 'block';
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }
}
