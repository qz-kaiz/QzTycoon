import { HATS, type HatId } from '@qztycoon/shared';
import { emberBonusText, emberCards, hatCards } from '../logic/endgame';
import dinoStyles from './Dino.module.css';
import styles from './Endgame.module.css';

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface EmberPanelProps {
  embers: number;
  embersEarned: number;
  emberItems: string[];
  found: string[];
  hat: string;
  onBuy(id: string): void;
  onHat(id: string): void;
  onClose(): void;
}

/** The Ember shop (key H): forever-machines, perks and hats, plus the Hats wardrobe. */
export function EmberPanel({ embers, embersEarned, emberItems, found, hat, onBuy, onHat, onClose }: EmberPanelProps) {
  const cards = emberCards(embers, emberItems);
  const hats = hatCards(found, emberItems, hat);
  return (
    <div class={`${dinoStyles.panel} ${styles.emberPanel}`} role="dialog" aria-label="Ember shop">
      <div class={styles.emberHead}>
        <div class={dinoStyles.title}>🔥 Ember shop</div>
        <div class={styles.emberCount} title="Unspent Embers">{embers} Embers</div>
        <div class={styles.bonus} title="Each Ember ever earned adds income for good. Spending them never lowers it.">
          Earned <b>{embersEarned}</b> · <b>{emberBonusText(embersEarned)}</b>
        </div>
        <button class={dinoStyles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={dinoStyles.scroll}>
        <div class={styles.section}>Forever upgrades</div>
        <div class={styles.cards}>
          {cards.map((c) => (
            <div key={c.def.id} class={`${styles.card} ${c.state === 'buy' ? styles.cardBuy : c.state === 'owned' ? styles.cardOwned : ''}`}>
              <div class={styles.cardName}>
                {c.def.name}
                <span class={styles.tag}>{c.def.kind === 'machine' ? 'Machine' : c.def.kind === 'perk' ? 'Perk' : 'Hat'}</span>
              </div>
              <div class={styles.cardDesc}>{c.def.description}</div>
              <div class={styles.cardEffect}>{c.def.kind === 'hat' ? `Hat · ${c.def.price} Embers` : c.def.effect}</div>
              <button class={styles.buy} disabled={!c.canBuy} onClick={() => onBuy(c.def.id)}>
                {c.state === 'owned' ? '✓ Owned' : c.canBuy ? c.label : `🔥 ${c.def.price} · ${c.label}`}
              </button>
            </div>
          ))}
        </div>
        <div class={styles.section}>Hats</div>
        <div class={styles.cards}>
          {hats.map((h) => (
            <button
              key={h.id || 'plain'}
              class={`${styles.card} ${styles.hatBtn} ${h.state === 'worn' ? styles.hatWorn : h.state === 'unlocked' ? styles.hatCardOk : styles.hatLocked}`}
              disabled={h.state === 'locked'}
              onClick={() => h.state !== 'locked' && onHat(h.id)}
              title={h.state === 'locked' ? h.unlock : `Wear ${h.name}`}
            >
              <div class={styles.cardName}>
                <span class={styles.hatSwatch} style={{ background: css(h.color) }} />
                {h.name}
                <span class={styles.tag}>{h.state === 'worn' ? 'Wearing' : h.state === 'locked' ? '🔒 Locked' : 'Click to wear'}</span>
              </div>
              <div class={styles.cardDesc}>{h.state === 'locked' ? h.unlock : h.def ? `Unlocked: ${HATS[h.id as HatId].unlock.toLowerCase()}` : h.unlock}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
