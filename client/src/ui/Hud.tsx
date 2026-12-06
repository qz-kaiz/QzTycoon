import type { ConnectionStatus } from '../net/NetClient';
import styles from './Hud.module.css';

export interface HudState {
  status: ConnectionStatus;
  playerCount: number;
  name: string;
}

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  waking: 'Waking the volcano… (the free server can take up to a minute)',
  connected: 'Connected',
  retrying: 'Disconnected – retrying',
};

export function Hud({ status, playerCount, name, onLogout }: HudState & { onLogout(): void }) {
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
      <div class={styles.hint}>WASD / arrows to move, Space to jump. Drag to look around, scroll to zoom.</div>
    </div>
  );
}
