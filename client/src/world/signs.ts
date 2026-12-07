import * as THREE from 'three';

/** A wooden sign face: bold title, smaller subtitle, optional emoji icon on the left. */
export function signTexture(lines: string[], accent: string, icon?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4f2f1d';
  g.fillRect(0, 0, 512, 192);
  g.fillStyle = '#7a4a2e';
  g.fillRect(10, 10, 492, 172);
  g.strokeStyle = accent;
  g.lineWidth = 8;
  g.strokeRect(18, 18, 476, 156);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const x0 = icon ? 290 : 256;
  if (icon) {
    g.font = '84px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
    g.fillText(icon, 86, 98);
  }
  lines.forEach((l, i) => {
    g.font = `${i === 0 ? 900 : 700} ${i === 0 ? 54 : 32}px system-ui, sans-serif`;
    g.lineWidth = 9;
    g.strokeStyle = '#2a1509';
    const y = lines.length === 1 ? 96 : 72 + i * 56;
    g.strokeText(l, x0, y, icon ? 330 : 440);
    g.fillStyle = i === 0 ? '#fff4e0' : accent;
    g.fillText(l, x0, y, icon ? 330 : 440);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
