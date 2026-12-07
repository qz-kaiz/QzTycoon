import { BOMB_MAX } from '@qztycoon/shared';
import { RIDE_HINT, bombSlot, rideButtonState, weaponSlots } from '../logic/weapons';
import styles from './Weapons.module.css';

export interface WeaponHud {
  /** Owned weapon ids (the pickaxe is always owned). */
  owned: string[];
  equipped: string;
  bombs: number;
  /** The bomb reticle is showing. */
  aiming: boolean;
}

export function defaultWeaponHud(): WeaponHud {
  return { owned: ['pickaxe'], equipped: 'pickaxe', bombs: 0, aiming: false };
}

export interface RideInfo {
  saddles: boolean;
  onSurface: boolean;
  /** Dino id being ridden, or ''. */
  mount: string;
  onRide(id: string): void;
}

export interface WeaponBarProps {
  weapons: WeaponHud;
  onEquip(id: string): void;
  onBomb(): void;
}

/** Bottom-centre bar: slots 1 Pickaxe, 2 War Hammer, 3 Crossbow and G for lava bombs. */
export function WeaponBar({ weapons, onEquip, onBomb }: WeaponBarProps) {
  const slots = weaponSlots(weapons.owned, weapons.equipped);
  const bomb = bombSlot(weapons.bombs, weapons.owned.includes('hammer'));
  return (
    <div class={styles.bar} aria-label="Weapons">
      {slots.map((s) => (
        <button
          key={s.id}
          class={`${styles.slot} ${s.state === 'equipped' ? styles.on : ''} ${s.state === 'locked' ? styles.locked : ''}`}
          title={s.hint}
          aria-pressed={s.state === 'equipped'}
          onClick={() => onEquip(s.id)}
        >
          <kbd class={styles.key}>{s.key}</kbd>
          <span class={styles.icon}>{s.icon}</span>
          <span class={styles.name}>{s.name}</span>
          {s.state === 'locked' && <span class={styles.lock}>🔒</span>}
          {s.state === 'locked' && <span class={styles.tip}>Buy at your weapon rack</span>}
        </button>
      ))}
      <div class={styles.gap} />
      <button class={`${styles.slot} ${styles.bomb} ${weapons.aiming ? styles.on : ''} ${bomb.usable ? '' : styles.locked}`} title={bomb.hint} aria-pressed={weapons.aiming} onClick={onBomb}>
        <kbd class={styles.key}>G</kbd>
        <span class={styles.icon}>💣</span>
        <span class={styles.name}>Lava Bomb</span>
        <span class={styles.count}>
          {bomb.count}
          <small>/{BOMB_MAX}</small>
        </span>
        {!bomb.usable && <span class={styles.tip}>{bomb.hint}</span>}
      </button>
      {weapons.aiming && <div class={styles.aimHint}>Click to throw · Esc or right-click to cancel</div>}
    </div>
  );
}

/** "Ride" button for one dino row (Squad panel, Dino-dex). Renders nothing for dinos you can't ride. */
export function RideButton({ id, copies, ride, class: cls }: { id: string; copies: number; ride: RideInfo; class?: string }) {
  const state = rideButtonState(id, copies, ride.saddles, ride.onSurface, ride.mount);
  if (state === 'none') return null;
  if (state === 'hint') return <span class={styles.rideHint}>🐴 {RIDE_HINT}</span>;
  const riding = state === 'riding';
  return (
    <button
      class={`${styles.ride} ${riding ? styles.riding : ''} ${cls ?? ''}`}
      disabled={state === 'blocked'}
      title={state === 'blocked' ? 'You can only ride on an island surface' : riding ? 'Get off (R)' : 'Ride this dino (R)'}
      onClick={(e) => {
        e.stopPropagation();
        ride.onRide(riding ? '' : id);
      }}
    >
      {riding ? '🐴 Get off' : '🐴 Ride'}
    </button>
  );
}
