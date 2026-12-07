import { useEffect, useState } from 'preact/hooks';
import { DINO_BY_ID, RARITY_INFO, SQUAD_SIZE, dinoLevel } from '@qztycoon/shared';
import { cleanDraft, draftPower, draftStrength, sameList, squadOptions, toggleSquad } from '../logic/combat';
import { DinoThumb } from './DinoThumb';
import { RideButton, type RideInfo } from './WeaponBar';
import { shortNumber } from './Hud';
import styles from './Dino.module.css';
import combatStyles from './Combat.module.css';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface SquadPanelProps {
  dinos: Record<string, number>;
  /** The saved squad (from the server). */
  squad: string[];
  /** Squads can't change inside a mine. */
  inMine: boolean;
  ride: RideInfo;
  onSave(ids: string[]): void;
  onClose(): void;
}

/** Pick up to SQUAD_SIZE dinos to bring into the mine: strongest first, power and strength shown live. */
export function SquadPanel({ dinos, squad, inMine, ride, onSave, onClose }: SquadPanelProps) {
  const [draft, setDraft] = useState<string[]>(() => cleanDraft(squad, dinos));
  // Follow the saved squad when the server confirms a change.
  useEffect(() => setDraft(cleanDraft(squad, dinos)), [squad.join(','), Object.keys(dinos).length]);
  const options = squadOptions(dinos);
  const power = draftPower(draft, dinos);
  const str = draftStrength(draft, dinos);
  const dirty = !sameList(draft, cleanDraft(squad, dinos));
  return (
    <div class={styles.panel} style={{ width: 'min(94vw, 640px)' }} role="dialog" aria-label="Squad">
      <div class={styles.head}>
        <div class={styles.title}>🦖 Your squad</div>
        <button class={styles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={combatStyles.slots}>
        {Array.from({ length: SQUAD_SIZE }, (_, i) => {
          const id = draft[i];
          const def = id ? DINO_BY_ID.get(id) : undefined;
          return (
            <button key={i} class={`${combatStyles.slot} ${def ? combatStyles.slotFull : ''}`} disabled={!def} onClick={() => id && setDraft(toggleSquad(draft, id))} title={def ? `Remove ${def.name}` : 'Empty slot'}>
              {def ? <DinoThumb def={def} size={64} /> : <span class={combatStyles.slotEmpty}>+</span>}
            </button>
          );
        })}
      </div>
      <div class={combatStyles.stats}>
        <span>
          ⚡ Squad power <b>{shortNumber(power)}</b>
        </span>
        <span>
          💪 Strength <b>x{str.toFixed(2)}</b>
        </span>
        <span class={combatStyles.statNote}>Squad dinos fight beside you and set your damage and HP in the mine. They can be stolen if you are knocked out.</span>
      </div>
      {inMine && <div class={combatStyles.warn}>You can't change your squad inside a mine. Go back to the surface first.</div>}
      <div class={styles.scroll}>
        {options.length === 0 && <p class={styles.empty}>You don't own any dinos yet. Mine rocks for fossils and revive them at your Fossil Lab!</p>}
        {options.map((o) => {
          const def = DINO_BY_ID.get(o.id);
          if (!def) return null;
          const info = RARITY_INFO[def.rarity];
          const on = draft.includes(o.id);
          const full = !on && draft.length >= SQUAD_SIZE;
          return (
            <div key={o.id} role="button" tabIndex={full ? -1 : 0} aria-disabled={full} class={`${styles.row} ${combatStyles.pick} ${on ? styles.rowReady : ''} ${full ? combatStyles.pickOff : ''}`} onClick={() => !full && setDraft(toggleSquad(draft, o.id))}>
              <DinoThumb def={def} size={52} />
              <div class={styles.rowMain}>
                <div class={styles.rowName}>
                  {def.name}
                  <span class={styles.rar} style={{ background: hex(info.color) }}>
                    {info.name}
                  </span>
                  <span class={styles.lvl}>Lv {dinoLevel(o.copies)}</span>
                </div>
                <div class={combatStyles.powerLine}>⚡ {shortNumber(o.power)}</div>
              </div>
              <RideButton id={o.id} copies={o.copies} ride={ride} />
              <span class={combatStyles.tick}>{on ? '✓ In squad' : full ? 'Squad full' : 'Add'}</span>
            </div>
          );
        })}
      </div>
      <div class={combatStyles.saveRow}>
        <button class={styles.btnGo} disabled={!dirty || inMine} onClick={() => onSave(draft)}>
          {inMine ? 'Not in a mine' : dirty ? 'Save squad' : 'Saved'}
        </button>
      </div>
    </div>
  );
}
