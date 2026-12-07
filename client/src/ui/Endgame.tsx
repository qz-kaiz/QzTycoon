import type { EruptionBanner, IncomeView } from '../logic/endgame';
import styles from './Endgame.module.css';

export interface EndgameHud {
  embers: number;
  embersEarned: number;
  emberItems: string[];
  found: string[];
  hat: string;
  hasForge: boolean;
  banner: EruptionBanner | null;
  /** "Eruption in 14:02" while calm. */
  chip: string | null;
  income: IncomeView;
  welcome: { title: string; body: string; note: string | null } | null;
  reforged: { id: number; title: string; sub: string } | null;
  /** Embers a Reforge would pay, while the confirm dialog is open. */
  confirm: number | null;
  /** A big toast (the crater sealed). */
  big: { id: number; text: string } | null;
}

export function defaultEndgame(): EndgameHud {
  return {
    embers: 0,
    embersEarned: 0,
    emberItems: [],
    found: [],
    hat: '',
    hasForge: false,
    banner: null,
    chip: null,
    income: { total: 1, text: 'Income x1.00', lines: [] },
    welcome: null,
    reforged: null,
    confirm: null,
    big: null,
  };
}

export interface EndgameActions {
  onReforgeConfirm(): void;
  onReforgeCancel(): void;
  onWelcomeClose(): void;
}

/** Top banner, big toast, Welcome back popup, Reforge confirm dialog and the Reforged overlay. */
export function EndgameLayer({ eg, onReforgeConfirm, onReforgeCancel, onWelcomeClose }: { eg: EndgameHud } & EndgameActions) {
  return (
    <>
      {eg.banner && <div class={`${styles.eruptBanner} ${eg.banner.tone === 'open' ? styles.eruptOpen : ''}`}>{eg.banner.text}</div>}
      {eg.big && (
        <div key={eg.big.id} class={styles.big}>
          {eg.big.text}
        </div>
      )}
      {eg.reforged && (
        <div key={eg.reforged.id} class={styles.reforged}>
          <div class={styles.reforgedCard}>
            <div class={styles.reforgedTitle}>{eg.reforged.title}</div>
            <div class={styles.reforgedSub}>{eg.reforged.sub}</div>
          </div>
        </div>
      )}
      {eg.welcome && (
        <div class={styles.modalBack}>
          <div class={styles.modal} role="dialog" aria-label="Welcome back">
            <div class={styles.modalTitle}>{eg.welcome.title}</div>
            <div class={styles.modalBody}>{eg.welcome.body}</div>
            {eg.welcome.note && <div class={styles.modalNote}>{eg.welcome.note}</div>}
            <div class={styles.modalBtns}>
              <button class={styles.btn} onClick={onWelcomeClose}>
                Nice!
              </button>
            </div>
          </div>
        </div>
      )}
      {eg.confirm !== null && (
        <div class={styles.modalBack}>
          <div class={styles.modal} role="dialog" aria-label="Reforge">
            <div class={styles.modalTitle}>{`Reforge for ${eg.confirm} Ember${eg.confirm === 1 ? '' : 's'}?`}</div>
            <div class={styles.modalBody}>Your cash, machines (except borders) and ore discoveries reset. Your dinos, Dino-dex, islands, borders and bombs stay.</div>
            <div class={styles.modalBtns}>
              <button class={`${styles.btn} ${styles.btnHot}`} onClick={onReforgeConfirm}>
                Reforge
              </button>
              <button class={`${styles.btn} ${styles.btnGhost}`} onClick={onReforgeCancel}>
                Not yet
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
