import { useEffect, useRef, useState } from 'preact/hooks';
import { ORES, ORE_IDS, formatCash } from '@qztycoon/shared';
import { carriedTotal, discoveryProgress, type OreCounts } from '../logic/econ';
import type { ConnectionStatus } from '../net/NetClient';
import styles from './Hud.module.css';

export interface Toast {
  id: number;
  text: string;
  error: boolean;
}

export interface HudState {
  status: ConnectionStatus;
  playerCount: number;
  name: string;
  /** Index of the local player's plot, or -1. */
  plot: number;
  toasts: Toast[];
  cash: number;
  carried: OreCounts;
  mined: OreCounts;
  capacity: number;
}

/** Cash number that eases toward its target instead of jumping. */
function CashCounter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const from = cur.current;
    if (from === value) return;
    if (value > from) setBump((b) => b + 1);
    const start = performance.now();
    const dur = Math.min(900, 250 + Math.abs(value - from) * 4);
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      cur.current = from + (value - from) * e;
      setShown(cur.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span key={bump} class={styles.cashNum}>
      {formatCash(shown)}
    </span>
  );
}

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  waking: 'Waking the volcano… (the free server can take up to a minute)',
  connected: 'Connected',
  retrying: 'Disconnected – retrying',
};

export function Hud({ status, playerCount, name, plot, toasts, cash, carried, mined, capacity, onLogout }: HudState & { onLogout(): void }) {
  return (
    <div class={styles.hud}>
      <div class={styles.panel}>
        <div class={`${styles.dot} ${styles[status]}`} />
        <span>{STATUS_TEXT[status]}</span>
      </div>
      <div class={styles.panel}>
        <span>{name}</span>
        <span class={styles.sep}>|</span>
        <span>{playerCount} online</span>
        <button class={styles.logout} onClick={onLogout} title="Log out">
          Log out
        </button>
      </div>
      <div class={styles.panel}>
        {plot >= 0 ? <span>🚩 Your plot: Plot {plot + 1}</span> : <span>🚩 Walk up to a free plot and claim it</span>}
      </div>
      <div class={styles.hint}>WASD move, Space jump, drag to look, scroll to zoom. Click and hold a rock to mine it.</div>
      <div class={styles.econ}>
        <div class={styles.cash} id="cash-counter">
          <span class={styles.coin}>$</span>
          <CashCounter value={cash} />
        </div>
        <div class={`${styles.pack} ${carriedTotal(carried) >= capacity ? styles.packFull : ''}`}>
          <span>🎒 {carriedTotal(carried)} / {capacity}</span>
          {ORE_IDS.filter((id) => (carried[id] ?? 0) > 0).map((id) => (
            <span key={id} class={styles.chip} style={{ background: hex(ORES[id].color) }}>
              {carried[id]} {ORES[id].name}
            </span>
          ))}
        </div>
        {discoveryProgress(mined).map((d) => (
          <div key={d.ore} class={styles.discover}>
            <span>{ORES[d.ore].name} {d.have}/25</span>
            <div class={styles.bar}>
              <div class={styles.barFill} style={{ width: `${(d.have / 25) * 100}%`, background: hex(ORES[d.ore].color) }} />
            </div>
          </div>
        ))}
      </div>
      <div class={styles.toasts}>
        {toasts.map((t) => (
          <div key={t.id} class={`${styles.toast} ${t.error ? styles.toastError : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
