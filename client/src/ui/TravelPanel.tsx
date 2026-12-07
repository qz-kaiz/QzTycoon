import { formatCash } from '@qztycoon/shared';
import type { TravelCard } from '../logic/world';
import styles from './Travel.module.css';

export interface TravelPanelProps {
  cards: TravelCard[];
  onSail(island: string): void;
  onClose(): void;
}

/** The dock's Travel panel: one card per island with its gate, ticket price and a Sail button. */
export function TravelPanel({ cards, onSail, onClose }: TravelPanelProps) {
  return (
    <div class={styles.panel} role="dialog" aria-label="Travel">
      <div class={styles.head}>
        <div>
          <div class={styles.title}>⛵ Where to?</div>
          <div class={styles.sub}>Each new island needs enough dino power and a one-time boat ticket.</div>
        </div>
        <button class={styles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={styles.cards}>
        {cards.map((c) => (
          <div key={c.id} class={`${styles.card} ${c.state === 'here' ? styles.here : c.locked ? styles.locked : styles.open}`}>
            <div class={styles.icon}>{c.icon}</div>
            <div class={styles.name}>{c.name}</div>
            {c.state === 'here' && <div class={`${styles.tag} ${styles.you}`}>You are here</div>}
            {c.locked && (
              <>
                <div class={styles.gate} title="Your total dino power against the power this island needs.">
                  <div class={styles.gateRow}>
                    <span>⚡ Power</span>
                    <span>
                      {Math.floor(c.power).toLocaleString('en-US')} / {c.powerGate.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div class={styles.track}>
                    <div class={`${styles.fill} ${c.powerFrac >= 1 ? styles.fillDone : ''}`} style={{ width: `${Math.round(c.powerFrac * 100)}%` }} />
                  </div>
                </div>
                <div class={`${styles.price} ${c.canAfford ? styles.ok : styles.bad}`}>🎫 Ticket {formatCash(c.ticket)}</div>
              </>
            )}
            {!c.locked && c.state !== 'here' && <div class={styles.tag}>Unlocked</div>}
            <button class={`${styles.go} ${c.state === 'buy_sail' ? styles.buy : ''}`} disabled={!c.enabled} onClick={() => onSail(c.id)}>
              {c.state === 'here' ? 'You are here' : c.label}
            </button>
          </div>
        ))}
      </div>
      <div class={styles.hint}>Esc to close</div>
    </div>
  );
}
