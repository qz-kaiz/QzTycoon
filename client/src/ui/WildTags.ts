import type * as THREE from 'three';
import { hpColor } from '../logic/combat';
import styles from './Wild.module.css';

interface Tag {
  el: HTMLDivElement;
  name: HTMLSpanElement;
  bar: HTMLDivElement;
  fill: HTMLDivElement;
  hint: HTMLDivElement;
  key: string;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Floating "Wild Velociraptor" tags in rarity colours, with an HP bar when hurt and a hint when hovered. */
export class WildTags {
  private readonly tags: Tag[] = [];
  private used = 0;

  constructor(
    private readonly parent: HTMLElement,
    private readonly scratch: THREE.Vector3,
  ) {}

  begin(): void {
    this.used = 0;
  }

  show(text: string, color: number, world: THREE.Vector3, camera: THREE.Camera, hpFrac: number | null, hint: string | null): void {
    this.scratch.copy(world).project(camera);
    if (this.scratch.z > 1) return;
    let t = this.tags[this.used];
    if (!t) {
      const el = document.createElement('div');
      el.className = styles.tag!;
      const name = document.createElement('span');
      name.className = styles.name!;
      const bar = document.createElement('div');
      bar.className = styles.bar!;
      const fill = document.createElement('div');
      fill.className = styles.fill!;
      bar.appendChild(fill);
      const hintEl = document.createElement('div');
      hintEl.className = styles.hint!;
      el.append(name, bar, hintEl);
      this.parent.appendChild(el);
      t = { el, name, bar, fill, hint: hintEl, key: '' };
      this.tags.push(t);
    }
    this.used++;
    const key = `${text}|${color}|${hint ?? ''}`;
    if (key !== t.key) {
      t.key = key;
      t.name.textContent = text;
      t.el.style.setProperty('--rar', hex(color));
      t.hint.textContent = hint ?? '';
      t.hint.style.display = hint ? 'block' : 'none';
    }
    t.bar.style.display = hpFrac === null ? 'none' : 'block';
    if (hpFrac !== null) {
      t.fill.style.width = `${Math.round(Math.max(0, Math.min(1, hpFrac)) * 100)}%`;
      t.fill.style.background = hex(hpColor(hpFrac));
    }
    const x = (this.scratch.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-this.scratch.y * 0.5 + 0.5) * window.innerHeight;
    t.el.style.display = 'block';
    t.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
  }

  end(): void {
    for (let i = this.used; i < this.tags.length; i++) this.tags[i]!.el.style.display = 'none';
  }

  hideAll(): void {
    this.used = 0;
    this.end();
  }
}
