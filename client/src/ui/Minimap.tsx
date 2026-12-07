import { useEffect, useRef } from 'preact/hooks';
import { REGIONS, type RegionId } from '@qztycoon/shared';
import { arrowAngle, clampToMap, mapGeometry, mapProjector, plotCorners, type MapGeometry } from '../logic/social';
import styles from './Social.module.css';

export const MINIMAP_SIZE = 180;
const REDRAW_MS = 100;

/** Everything the minimap draws (world coordinates). */
export interface MinimapFrame {
  region: RegionId;
  eruptionOpen: boolean;
  self: { x: number; z: number; rot: number };
  myPlot: number;
  members: { id: string; name: string; color: number; x: number; z: number }[];
}

const FILL: Record<string, string> = { volcano: '#4d3d36', jungle: '#2f5d34', swamp: '#35503f', crater: '#5a2a1a' };
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** North-up map on a 2D canvas, redrawn about 10 times a second. Shows only party members. */
export function Minimap({ getFrame, elsewhere }: { getFrame: () => MinimapFrame | null; elsewhere: string[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = MINIMAP_SIZE * dpr;
    canvas.height = MINIMAP_SIZE * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    let geo: MapGeometry | null = null;
    let geoKey = '';
    const draw = () => {
      const f = getFrame();
      ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);
      if (!f) return;
      const key = `${f.region}|${f.eruptionOpen}`;
      if (key !== geoKey) {
        geoKey = key;
        geo = mapGeometry(f.region, f.eruptionOpen);
      }
      drawMap(ctx, geo!, f);
    };
    draw();
    const t = setInterval(draw, REDRAW_MS);
    return () => clearInterval(t);
  }, [getFrame]);
  return (
    <div class={styles.map} aria-label="Minimap">
      <canvas ref={ref} />
      {elsewhere.length > 0 && (
        <div class={styles.elsewhere}>
          {elsewhere.map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function drawMap(ctx: CanvasRenderingContext2D, g: MapGeometry, f: MinimapFrame): void {
  const S = MINIMAP_SIZE;
  const p = mapProjector(g, S);
  const r = REGIONS[g.region];
  ctx.lineWidth = 2;
  ctx.fillStyle = r.kind === 'mine' && g.region !== 'crater' ? '#3a3238' : (FILL[g.region] ?? '#3a3238');
  ctx.strokeStyle = '#ffffffaa';
  ctx.beginPath();
  if (g.shape === 'circle') ctx.arc(p.x(g.cx), p.y(g.cz), g.halfW * p.scale, 0, Math.PI * 2);
  else ctx.rect(p.x(g.cx - g.halfW), p.y(g.cz - g.halfH), g.halfW * 2 * p.scale, g.halfH * 2 * p.scale);
  ctx.fill();
  ctx.stroke();
  // Mine layer lines.
  ctx.strokeStyle = '#ffffff55';
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  for (const z of g.layerZ) {
    ctx.beginPath();
    ctx.moveTo(p.x(g.cx - g.halfW), p.y(z));
    ctx.lineTo(p.x(g.cx + g.halfW), p.y(z));
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#00000044';
  for (const o of g.obstacles) {
    ctx.beginPath();
    ctx.arc(p.x(o.x), p.y(o.z), Math.max(1.5, o.r * p.scale), 0, Math.PI * 2);
    ctx.fill();
  }
  if (g.volcano) {
    ctx.fillStyle = '#c4501c';
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x(g.volcano.x), p.y(g.volcano.z), g.volcano.r * p.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  for (const plot of g.plots) {
    const c = plotCorners(plot);
    const mine = plot.index === f.myPlot;
    ctx.beginPath();
    c.forEach(([x, z], i) => (i === 0 ? ctx.moveTo(p.x(x), p.y(z)) : ctx.lineTo(p.x(x), p.y(z))));
    ctx.closePath();
    ctx.fillStyle = mine ? '#ffd23f55' : '#ffffff18';
    ctx.fill();
    ctx.strokeStyle = mine ? '#ffd23f' : '#ffffff55';
    ctx.lineWidth = mine ? 2.5 : 1;
    ctx.stroke();
  }
  for (const i of g.icons) {
    const x = p.x(i.x);
    const y = p.y(i.z);
    ctx.lineWidth = 2;
    if (i.kind === 'dock') {
      ctx.fillStyle = '#4aa3ff';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.strokeStyle = '#fff';
      ctx.strokeRect(x - 4, y - 4, 8, 8);
    } else {
      ctx.beginPath();
      ctx.arc(x, y, i.kind === 'cave' ? 5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = i.kind === 'cave' ? '#1c1418' : '#b072ff';
      ctx.fill();
      ctx.strokeStyle = i.kind === 'cave' ? '#ffb347' : '#fff';
      ctx.stroke();
    }
  }
  // Party members (initial in their colour), then you on top.
  ctx.font = '800 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const m of f.members) {
    const x = clampToMap(p.x(m.x), S);
    const y = clampToMap(p.y(m.z), S);
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = css(m.color);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#10161a';
    ctx.fillText(m.name.charAt(0).toUpperCase(), x, y + 0.5);
  }
  const sx = clampToMap(p.x(f.self.x), S);
  const sy = clampToMap(p.y(f.self.z), S);
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(arrowAngle(f.self.rot));
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#1d1417';
  ctx.stroke();
  ctx.restore();
}
