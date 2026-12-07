import styles from './Hud.module.css';

/** Coins that arc from one screen point to another (cash counter <-> a 3D button). */
export function flyCoins(from: { x: number; y: number }, to: { x: number; y: number }, count: number, onArrive?: () => void): void {
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    el.className = styles.coinFx!;
    document.body.appendChild(el);
    const mx = (from.x + to.x) / 2 + (Math.random() - 0.5) * 120;
    const my = Math.min(from.y, to.y) - 60 - Math.random() * 70;
    const delay = i * 45;
    const anim = el.animate(
      [
        { transform: `translate(${from.x - 11}px, ${from.y - 11}px) scale(0.6)`, opacity: 0.2 },
        { transform: `translate(${mx - 11}px, ${my - 11}px) scale(1.1)`, opacity: 1, offset: 0.45 },
        { transform: `translate(${to.x - 11}px, ${to.y - 11}px) scale(0.7)`, opacity: 1 },
      ],
      { duration: 650, delay, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' },
    );
    anim.onfinish = () => {
      el.remove();
      if (i === count - 1) onArrive?.();
    };
  }
}

/** Screen-edge arrow pointing at something off-screen. Plain DOM; moved every frame. */
export class EdgeArrowEl {
  readonly el = document.createElement('div');
  private readonly icon = document.createElement('div');
  private readonly text = document.createElement('span');
  private lastText = '';

  constructor(parent: HTMLElement) {
    this.el.className = styles.arrow!;
    this.icon.textContent = '➤';
    this.el.append(this.icon, this.text);
    parent.appendChild(this.el);
  }

  show(x: number, y: number, angle: number, label: string): void {
    if (label !== this.lastText) {
      this.text.textContent = label;
      this.lastText = label;
    }
    this.el.style.display = 'block';
    this.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -50%)`;
    this.icon.style.transform = `rotate(${angle}rad)`;
  }

  hide(): void {
    this.el.style.display = 'none';
  }
}

/** Screen centre of an element, or null. */
export function centerOf(id: string): { x: number; y: number } | null {
  const e = document.getElementById(id);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}
