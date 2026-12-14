import { HATS, type HatId } from '@qztycoon/shared';
import { useState } from 'preact/hooks';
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
  const [wardrobe, setWardrobe] = useState(false);
  const [affordable, setAffordable] = useState(false);
  const ready = cards.filter(c => c.canBuy);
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
      <div class={styles.shopNav} role="group" aria-label="Shop sections">
        <button aria-pressed={!wardrobe} onClick={() => setWardrobe(false)}>Upgrades</button>
        <button aria-pressed={wardrobe} onClick={() => setWardrobe(true)}>Wardrobe</button>
        {!wardrobe && <button aria-pressed={affordable} onClick={() => setAffordable(!affordable)}>Can buy · {ready.length}</button>}
      </div>
      {!wardrobe ? <div key="store" class={dinoStyles.scroll}>
        <div class={styles.section}>Forever upgrades · {cards.filter(c => c.state === 'owned').length} / {cards.length} owned</div>
        {affordable && !ready.length && <p class={styles.emptyShop}>No upgrades to buy with your current balance. Turn off “Can buy” to see all prices.</p>}
        <div class={styles.cards}>
          {(affordable ? ready : cards).map((c) => (
            <div key={c.def.id} class={`${styles.card} ${c.state === 'buy' ? styles.cardBuy : c.state === 'owned' ? styles.cardOwned : ''}`}>
              <div class={styles.cardName}>
                {c.def.name}
                <span class={styles.tag}>{c.def.kind === 'machine' ? 'Machine' : c.def.kind === 'perk' ? 'Perk' : 'Hat'}</span>
              </div>
              <div class={styles.cardDesc}>{c.def.description}</div>
              <div class={styles.cardEffect}>{c.def.kind === 'hat' ? 'Wear in the wardrobe' : c.def.effect}</div>
              <button class={styles.buy} disabled={!c.canBuy} onClick={() => onBuy(c.def.id)} aria-label={`${c.def.name} · ${c.label}`}>
                {c.state === 'owned' ? '✓ Owned' : c.canBuy ? `Buy · 🔥 ${c.def.price}` : `🔥 ${c.def.price} · ${c.label}`}
              </button>
            </div>
          ))}
        </div>
      </div> : <div key="wardrobe" class={dinoStyles.scroll}>
        <div class={styles.section}>Hats · {hats.filter(h => h.state !== 'locked').length} / {hats.length} unlocked</div>
        <div class={styles.cards}>
          {hats.map((h) => (
            <button
              key={h.id || 'plain'}
              class={`${styles.card} ${styles.hatBtn} ${h.state === 'worn' ? styles.hatWorn : h.state === 'unlocked' ? styles.hatCardOk : styles.hatLocked}`}
              disabled={h.state === 'locked'} aria-pressed={h.state === 'worn'}
              onClick={() => h.state !== 'locked' && onHat(h.id)}
              title={h.state === 'locked' ? h.unlock : `Wear ${h.name}`}
            >
              <div class={styles.cardName}>
                <span class={styles.hatSwatch} style={{ background: css(h.color) }} />
                {h.name}
                <span class={styles.tag}>{h.state === 'worn' ? 'Wearing' : h.state === 'locked' ? '🔒 Locked' : 'Wear'}</span>
              </div>
              <div class={styles.cardDesc}>{h.state === 'locked' ? h.unlock : h.def ? `Unlocked: ${HATS[h.id as HatId].unlock.toLowerCase()}` : h.unlock}</div>
            </button>
          ))}
        </div>
      </div>}
    </div>
  );
}
