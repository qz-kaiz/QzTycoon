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
}

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  waking: 'Waking the volcano… (the free server can take up to a minute)',
  connected: 'Connected',
  retrying: 'Disconnected – retrying',
};

export function Hud({ status, playerCount, name, plot, toasts, onLogout }: HudState & { onLogout(): void }) {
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
      <div class={styles.hint}>WASD / arrows to move, Space to jump. Drag to look around, scroll to zoom.</div>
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
