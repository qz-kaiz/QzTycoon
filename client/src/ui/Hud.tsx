import { render } from 'preact';
import type { ConnectionStatus } from '../net/NetClient';
import styles from './Hud.module.css';

export interface HudState {
  status: ConnectionStatus;
  playerCount: number;
  name: string;
}

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connecting: 'Connecting\u2026',
  waking: 'Waking the volcano\u2026 (the free server can take up to a minute)',
  connected: 'Connected',
  retrying: 'Disconnected \u2013 retrying',
};

function Hud({ status, playerCount, name }: HudState) {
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
      </div>
      <div class={styles.hint}>WASD / arrows to move. Drag or Q/E to turn the camera.</div>
    </div>
  );
}

export function mountHud(root: HTMLElement, initial: HudState): (s: HudState) => void {
  const update = (s: HudState) => render(<Hud {...s} />, root);
  update(initial);
  return update;
}
