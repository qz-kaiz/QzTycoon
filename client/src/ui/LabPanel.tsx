import { RARITY_INFO, formatCash } from '@qztycoon/shared';
import { labRows } from '../logic/dinos';
import { DinoThumb } from './DinoThumb';
import styles from './Dino.module.css';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface LabPanelProps {
  dinos: Record<string, number>;
  fossils: Record<string, number>;
  boneDust: number;
  onRevive(id: string): void;
  onCraft(id: string): void;
  onClose(): void;
}

/** Fossil Lab: pieces per species, Revive for full sets, Craft a missing piece with bone dust. */
export function LabPanel({ dinos, fossils, boneDust, onRevive, onCraft, onClose }: LabPanelProps) {
  const rows = labRows(dinos, fossils, boneDust);
  return (
    <div class={styles.panel} style={{ width: 'min(94vw, 640px)' }} role="dialog" aria-label="Fossil Lab">
      <div class={styles.head}>
        <div class={styles.title}>🦴 Fossil Lab</div>
        <div class={styles.dust} title="Every fossil you dig up also gives bone dust. Spend it to craft missing pieces.">
          Bone dust <b>{boneDust.toLocaleString('en-US')}</b>
        </div>
        <button class={styles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={styles.scroll}>
        {rows.length === 0 && <p class={styles.empty}>No fossils yet. Mine rocks by hand to dig some up! Each piece also gives bone dust.</p>}
        {rows.map((r) => {
          const info = RARITY_INFO[r.def.rarity];
          return (
            <div key={r.def.id} class={`${styles.row} ${r.canRevive ? styles.rowReady : ''}`}>
              <DinoThumb def={r.def} size={56} />
              <div class={styles.rowMain}>
                <div class={styles.rowName}>
                  {r.def.name}
                  <span class={styles.rar} style={{ background: hex(info.color) }}>
                    {info.name}
                  </span>
                  {r.copies > 0 && <span class={styles.lvl}>Lv {r.copies}</span>}
                </div>
                <div class={styles.pips} title={`${r.pieces} / ${r.need} pieces`}>
                  {Array.from({ length: r.need }, (_, i) => (
                    <span key={i} class={i < r.pieces ? styles.pipOn : styles.pip} style={i < r.pieces ? { background: hex(info.color) } : undefined} />
                  ))}
                  <span class={styles.pipText}>
                    {r.pieces}/{r.need}
                  </span>
                </div>
              </div>
              <div class={styles.rowBtns}>
                <button class={styles.btnGo} disabled={!r.canRevive} title={r.reviveBlock ?? 'Bring it to life!'} onClick={() => onRevive(r.def.id)}>
                  {r.canRevive ? (r.copies > 0 ? 'Level up!' : 'Revive!') : (r.reviveBlock ?? 'Revive')}
                </button>
                <button class={styles.btnCraft} disabled={!r.canCraft} title={r.craftBlock ?? `Craft one piece for ${r.price} bone dust`} onClick={() => onCraft(r.def.id)}>
                  {r.canCraft ? `Craft piece · ${formatDust(r.price)}🦴` : (r.craftBlock ?? 'Craft')}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function formatDust(n: number): string {
  return n.toLocaleString('en-US');
}
