import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { RARITIES, RARITY_INFO, dinoPower, type DinoDef, type Rarity } from '@qztycoon/shared';
import { ISLAND_IDS } from '@qztycoon/shared';
import { dexReward } from '../logic/endgame';
import endStyles from './Endgame.module.css';
import { filterDex, groupDex, type DexEntry } from '../logic/dinos';
import { DinoThumb } from './DinoThumb';
import { RideButton, type RideInfo } from './WeaponBar';
import styles from './Dino.module.css';

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export interface DexBookProps {
  dinos: Record<string, number>;
  fossils: Record<string, number>;
  /** Phase 6: species ever owned (reward progress; survives theft). */
  found?: string[];
  ride: RideInfo;
  onClose(): void;
}

/** The Dino-dex: every species by home island; unfound ones are silhouettes. */
export function DexBook({ dinos, fossils, found: everOwned = [], ride, onClose }: DexBookProps) {
  const [rarity, setRarity] = useState<Rarity | 'all'>('all');
  const [selected, setSelected] = useState<string | null>(null);
  const [foundOnly, setFoundOnly] = useState(false);
  const [query, setQuery] = useState('');
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [query, rarity, foundOnly]);
  const all = useMemo(() => groupDex(dinos, fossils, 'all', everOwned), [dinos, fossils, everOwned]);
  const found = all.reduce((s, g) => s + g.found, 0);
  const count = all.reduce((s, g) => s + g.entries.length, 0);
  const groups = useMemo(() => filterDex(all, rarity, foundOnly, query), [all, foundOnly, rarity, query]);
  const matches = groups.reduce((s, g) => s + g.entries.length, 0);
  const sel = useMemo(() => {
    const entries = groups.flatMap((g) => g.entries);
    return entries.find((e) => e.def.id === selected) ?? entries.find((e) => e.found) ?? entries[0];
  }, [groups, selected]);
  return (
    <div class={`${styles.panel} ${styles.book}`} role="dialog" aria-label="Dino-dex">
      <div class={styles.head}>
        <div class={styles.title}>📖 Dino-dex</div>
        <div class={styles.progress}>
          <b>
            {found} / {count}
          </b>{' '}
          found
          <div class={styles.progBar}>
            <div style={{ width: `${(found / Math.max(1, count)) * 100}%` }} />
          </div>
        </div>
        <button class={styles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={styles.search}>
        <input type="search" value={query} aria-label="Search discovered dinosaurs" placeholder="Search found names or meanings"
          onInput={e => setQuery(e.currentTarget.value)}
          onKeyDown={e => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            if (query) setQuery('');
            else onClose();
          }} />
        <span role="status">{matches} shown</span>
        {(query || foundOnly || rarity !== 'all') && (
          <button class={styles.chip} onClick={() => { setQuery(''); setFoundOnly(false); setRarity('all'); }}>Reset</button>
        )}
      </div>
      <div class={styles.filters} role="group" aria-label="Filter by rarity or discovery">
        <button aria-pressed={rarity === 'all'} class={rarity === 'all' ? styles.chipOn : styles.chip} onClick={() => setRarity('all')}>
          All
        </button>
        {RARITIES.map((r) => (
          <button
            key={r}
            aria-pressed={rarity === r}
            class={rarity === r ? styles.chipOn : styles.chip}
            style={rarity === r ? { background: hex(RARITY_INFO[r].color) } : { borderColor: hex(RARITY_INFO[r].color) }}
            onClick={() => setRarity(r)}
          >
            {RARITY_INFO[r].name}
          </button>
        ))}
        <button class={foundOnly ? styles.chipOn : styles.chip} aria-pressed={foundOnly} onClick={() => setFoundOnly(!foundOnly)}>
          {foundOnly ? '✓ ' : ''}Found only
        </button>
      </div>
      <div class={styles.bookBody}>
        <div ref={list} class={`${styles.scroll} ${styles.dexList}`}>
          {!sel && <p class={styles.empty}>No matches. {query ? 'Search only includes dinos you’ve found.' : 'Try a different filter.'}</p>}
          {groups.map(
            (g) =>
              g.entries.length > 0 && (
                <section key={g.island}>
                  <h3 class={styles.island}>
                    {g.name} <span>{g.found} found</span>
                  </h3>
                  <RewardLine island={g.island} found={everOwned} />
                  <div class={styles.grid}>
                    {g.entries.map((e) => (
                      <DexCell key={e.def.id} e={e} on={sel?.def.id === e.def.id} onSelect={() => setSelected(e.def.id)} />
                    ))}
                  </div>
                </section>
              ),
          )}
        </div>
        {sel && <Detail key={sel.def.id} entry={sel} ride={ride} />}
      </div>
    </div>
  );
}

function RewardLine({ island, found }: { island: (typeof ISLAND_IDS)[number]; found: string[] }) {
  const r = dexReward(island, found);
  return (
    <div class={`${endStyles.dexReward} ${r.complete ? endStyles.dexRewardDone : ''}`}>
      <span>{r.text}</span>
      {r.complete ? <span class={endStyles.ribbon}>Complete!</span> : (
        <div class={endStyles.rewardBar}>
          <div style={{ width: `${Math.round(r.frac * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function DexCell({ e, on, onSelect }: { e: DexEntry; on: boolean; onSelect(): void }) {
  const info = RARITY_INFO[e.def.rarity];
  return (
    <button aria-pressed={on} class={`${styles.cell} ${on ? styles.cellOn : ''} ${e.found ? '' : styles.cellDark}`} onClick={onSelect} style={e.found ? { borderColor: hex(info.color) } : undefined}>
      <DinoThumb def={e.def} silhouette={!e.found} size={64} />
      <span class={styles.cellName}>{e.found ? e.def.name : '???'}</span>
      {e.found && e.copies > 0 && <span class={styles.cellLvl}>Lv {e.copies}</span>}
    </button>
  );
}

function Detail({ entry, ride }: { entry: DexEntry; ride: RideInfo }) {
  const d: DinoDef = entry.def;
  if (!entry.found) {
    return (
      <div class={styles.detail}>
        <DinoThumb def={d} silhouette size={150} />
        <div class={styles.dName}>???</div>
        <p class={styles.dText}>Not found yet. Dig up fossils to discover it!</p>
        <p class={styles.dText}>Lives on {d.home === 'volcano' ? 'Volcano' : d.home === 'jungle' ? 'Jungle' : 'Swamp'} Island.</p>
      </div>
    );
  }
  const info = RARITY_INFO[d.rarity];
  const level = Math.max(1, entry.copies);
  return (
    <div class={styles.detail}>
      <DinoThumb def={d} size={150} />
      <div class={styles.dName}>{d.name}</div>
      <div class={styles.dSub}>"{d.meaning}"</div>
      <div class={styles.dTags}>
        <span class={styles.rar} style={{ background: hex(info.color) }}>
          {info.name}
        </span>
        {d.notDinosaur && <span class={styles.badge}>Not technically a dinosaur</span>}
        {entry.copies > 0 && <span class={styles.lvl}>Level {entry.copies}</span>}
      </div>
      {entry.copies > 0 && (
        <div class={styles.dTags}>
          <RideButton id={d.id} copies={entry.copies} ride={ride} />
        </div>
      )}
      <dl class={styles.facts}>
        <dt>Period</dt>
        <dd>{d.period}</dd>
        <dt>Length</dt>
        <dd>{d.lengthM} m</dd>
        <dt>Diet</dt>
        <dd>{d.diet}</dd>
        <dt>Power</dt>
        <dd>
          ⚡ {dinoPower(d.id, level).toLocaleString('en-US')}
          {entry.copies === 0 ? ' (level 1)' : ` (level ${level})`}
        </dd>
        {entry.copies === 0 && (
          <>
            <dt>Pieces</dt>
            <dd>
              {entry.pieces} / {info.pieces}
            </dd>
          </>
        )}
      </dl>
      <p class={styles.dText}>{d.funFact}</p>
    </div>
  );
}
