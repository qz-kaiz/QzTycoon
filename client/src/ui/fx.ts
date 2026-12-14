import styles from './Hud.module.css';

/** Coins that arc from one screen point to another (cash counter <-> a 3D button). */
export function flyCoins(from: { x: number; y: number }, to: { x: number; y: number }, count: number, onArrive?: () => void): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onArrive?.();
    return;
  }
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

/** A burst of falling confetti across the top of the screen (DOM bits, removed when done). */
export function confetti(count = 70): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const colors = ['#ffd23f', '#ff6aa8', '#3bceac', '#7be07b', '#7af3ff', '#ff8a2a', '#b072ff'];
  for (let i = 0; i < count; i++) {
    const el = document.createElement('div');
    const w = 7 + Math.random() * 7;
    el.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${w * 1.6}px;background:${colors[i % colors.length]};border-radius:2px;pointer-events:none;z-index:40;`;
    document.body.appendChild(el);
    const x0 = Math.random() * window.innerWidth;
    const x1 = x0 + (Math.random() - 0.5) * 240;
    const spin = (Math.random() - 0.5) * 1440;
    const anim = el.animate(
      [
        { transform: `translate(${x0}px, -30px) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${x1}px, ${window.innerHeight * (0.7 + Math.random() * 0.35)}px) rotate(${spin}deg)`, opacity: 0.9 },
      ],
      { duration: 1800 + Math.random() * 1500, delay: Math.random() * 500, easing: 'cubic-bezier(.3,.5,.6,1)', fill: 'both' },
    );
    anim.onfinish = () => el.remove();
  }
}

/**
 * The eruption warning's screen layer: an orange pulsing glow along the screen edges and a red tint over the sky
 * (the top of the screen). Two cheap divs; only touched when the values change.
 */
export class WarningOverlay {
  private readonly glow = document.createElement('div');
  private readonly sky = document.createElement('div');
  private lastGlow = -1;
  private lastSky = -1;

  constructor(parent: HTMLElement) {
    const base = 'position:fixed;inset:0;pointer-events:none;opacity:0;display:none;';
    this.sky.style.cssText = `${base}z-index:1;background:linear-gradient(180deg,rgba(255,70,20,.34) 0%,rgba(255,90,30,.14) 38%,rgba(255,90,30,0) 62%);`;
    this.glow.style.cssText = `${base}z-index:3;box-shadow:inset 0 0 90px 24px rgba(255,110,20,.85),inset 0 0 220px 40px rgba(255,60,10,.45);`;
    parent.append(this.sky, this.glow);
  }

  set(glow: number, sky: number): void {
    const g = Math.round(glow * 50) / 50;
    const s = Math.round(sky * 50) / 50;
    if (g !== this.lastGlow) {
      this.lastGlow = g;
      this.glow.style.display = g > 0 ? 'block' : 'none';
      this.glow.style.opacity = String(g);
    }
    if (s !== this.lastSky) {
      this.lastSky = s;
      this.sky.style.display = s > 0 ? 'block' : 'none';
      this.sky.style.opacity = String(s);
    }
  }
}
