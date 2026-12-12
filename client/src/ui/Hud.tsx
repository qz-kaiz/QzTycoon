import { useEffect, useRef, useState } from 'preact/hooks';
import { DISCOVER_COUNT, ISLANDS, ORES, ORE_IDS, formatCash, powerIncomeMultiplier } from '@qztycoon/shared';
import { carriedTotal, discoveryProgress, type OreCounts } from '../logic/econ';
import type { ConnectionStatus } from '../net/NetClient';
import { DexBook } from './DexBook';
import { SquadPanel } from './SquadPanel';
import { hpColor, type PvpStatus } from '../logic/combat';
import combatStyles from './Combat.module.css';
import { LabPanel } from './LabPanel';
import { TravelPanel } from './TravelPanel';
import { EmberPanel } from './EmberPanel';
import { EndgameLayer, defaultEndgame, type EndgameHud } from './Endgame';
import { showEmberButton } from '../logic/endgame';
import endStyles from './Endgame.module.css';
import { InvitePopups, LeaderboardPanel, PartyPanel, PlayerCard, SocialColumn, defaultSocial, type SocialActions, type SocialHud } from './Social';
import socialStyles from './Social.module.css';
import { WeaponBar, type RideInfo, type WeaponHud } from './WeaponBar';
import type { GoalLine, TravelCard } from '../logic/world';
import { HudButtons, TipLine } from './GameMenu';
import dinoStyles from './Dino.module.css';
import styles from './Hud.module.css';

export interface Toast {
  id: number;
  text: string;
  error: boolean;
}

/** Combat-related HUD state (Phase 4). */
export interface CombatHud {
  hp: number;
  maxHp: number;
  squadPower: number;
  strength: number;
  /** The saved squad (dino ids). */
  squad: string[];
  inMine: boolean;
  pvp: PvpStatus;
  /** 0..1 strength of the red low-HP vignette. */
  vignette: number;
  boss: { name: string; hp: number; maxHp: number } | null;
  /** Knocked out: who did it and when the respawn happens (performance.now ms). */
  ko: { by: string; until: number } | null;
}

export function defaultCombat(): CombatHud {
  return { hp: 100, maxHp: 100, squadPower: 0, strength: 1, squad: [], inMine: false, pvp: 'safe', vignette: 0, boss: null, ko: null };
}

export type PanelId = 'none' | 'lab' | 'dex' | 'squad' | 'travel' | 'embers' | 'party' | 'leaderboard';

export interface HudState {
  status: ConnectionStatus;
  playerCount: number;
  name: string;
  /** Index of the local player's plot, or -1. */
  plot: number;
  toasts: Toast[];
  cash: number;
  carried: OreCounts;
  mined: OreCounts;
  capacity: number;
  /** Phase 3: dinos. */
  power: number;
  boneDust: number;
  dinos: Record<string, number>;
  fossils: Record<string, number>;
  panel: PanelId;
  combat: CombatHud;
  banner: { id: number; text: string; color: number } | null;
  /** Phase 5: which island and region you are in, the next island to unlock, and the Travel panel's cards. */
  place: { title: string; sub: string | null; mine: boolean };
  goal: GoalLine | null;
  travel: TravelCard[];
  /** Phase 5 wave 2: the weapon bar and riding. */
  weapons: WeaponHud;
  ride: { saddles: boolean; onSurface: boolean; mount: string };
  /** Phase 6: eruption banner, Embers, income, popups. Optional so older HUD literals keep working. */
  eg?: EndgameHud;
  /** Phase 6 wave 2: parties, minimap, leaderboards. */
  social?: SocialHud;
  /** Phase 7: the tutorial tip shown in place of the goal line, and the mute state for the speaker button. */
  tip?: { text: string; step: number; total: number; frac: number | null } | null;
  muted?: boolean;
}

export interface HudActions {
  onMenu?(): void;
  onMute?(): void;
  onHideTips?(): void;
  socialActions?: SocialActions;
  onBuyEmber(id: string): void;
  onSetHat(id: string): void;
  onReforgeConfirm(): void;
  onReforgeCancel(): void;
  onWelcomeClose(): void;
  onLogout(): void;
  onPanel(panel: PanelId): void;
  onSaveSquad(ids: string[]): void;
  onRevive(id: string): void;
  onCraft(id: string): void;
  onSail(island: string): void;
  onEquip(id: string): void;
  onBomb(): void;
  onRide(id: string): void;
}

/** Short number without the dollar sign (power, dust). */
export function shortNumber(n: number): string {
  return formatCash(n).replace('$', '');
}

/** Cash number that eases toward its target instead of jumping. */
function CashCounter({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const cur = useRef(value);
  const [bump, setBump] = useState(0);
  useEffect(() => {
    const from = cur.current;
    if (from === value) return;
    if (value > from) setBump((b) => b + 1);
    const start = performance.now();
    const dur = Math.min(900, 250 + Math.abs(value - from) * 4);
    let raf = 0;
    const tick = () => {
      const k = Math.min(1, (performance.now() - start) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      cur.current = from + (value - from) * e;
      setShown(cur.current);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span key={bump} class={styles.cashNum}>
      {formatCash(shown)}
    </span>
  );
}

const STATUS_TEXT: Record<ConnectionStatus, string> = {
  connecting: 'Connecting…',
  waking: 'Waking the volcano… (the free server can take up to a minute)',
  connected: 'Connected',
  retrying: 'Disconnected – retrying',
};

export function Hud({ status, playerCount, name, plot, toasts, cash, carried, mined, capacity, power, boneDust, dinos, fossils, panel, combat, banner, place, goal, travel, weapons, ride, eg: egIn, social: socialIn, tip, muted, onMenu, onMute, onHideTips, socialActions, onBuyEmber, onSetHat, onReforgeConfirm, onReforgeCancel, onWelcomeClose, onLogout, onPanel, onSaveSquad, onRevive, onCraft, onSail, onEquip, onBomb, onRide }: HudState & HudActions) {
  const eg = egIn ?? defaultEndgame();
  const social = socialIn ?? defaultSocial();
  const rideInfo: RideInfo = { ...ride, onRide };
  const hp = Math.max(0, Math.min(1, combat.hp / Math.max(1, combat.maxHp)));
  const discoveries = discoveryProgress(mined);
  const packed = carriedTotal(carried);
  const bonus = Math.round((powerIncomeMultiplier(power) - 1) * 100);
  return (
    <div class={styles.hud}>
      <div class={styles.left} data-hud-zone>
        <div class={styles.profile}>
          <div class={styles.identity}>
            <span class={`${styles.dot} ${styles[status]}`} title={STATUS_TEXT[status]} />
            <strong>{name}</strong>
            <span class={styles.online}>{playerCount} online</span>
            <button class={styles.logout} onClick={onLogout} title="Log out" aria-label="Log out">↪</button>
          </div>
          {status !== 'connected' && <div class={styles.connection} role="status">{STATUS_TEXT[status]}</div>}
          <div class={combatStyles.hpBox}>
            <div class={combatStyles.hpRow}>
              <span aria-hidden="true">❤️</span>
              <div class={combatStyles.hpTrack} role="meter" aria-label="Health" aria-valuemin={0} aria-valuemax={combat.maxHp} aria-valuenow={combat.hp}>
                <div class={combatStyles.hpFill} style={{ width: `${hp * 100}%`, backgroundColor: hex(hpColor(hp)) }} />
                <span class={combatStyles.hpNums}>{Math.ceil(combat.hp)} / {combat.maxHp}</span>
              </div>
              <span class={`${combatStyles.badge} ${combat.pvp === 'pvp' ? combatStyles.pvp : combatStyles.safe}`}>{combat.pvp === 'pvp' ? '⚔ PvP' : '🛡 Safe'}</span>
            </div>
            <div class={combatStyles.hpSub}>
              <span>🦖 Squad {combat.squad.length}</span>
              <span>⚡ {shortNumber(combat.squadPower)}</span>
              <span>💪 ×{combat.strength.toFixed(2)}</span>
            </div>
          </div>
        </div>
        <div class={styles.place}>
          <span>{place.mine ? '⛏️' : '🏝️'} {place.sub || place.title}</span>
          {plot >= 0 && <b>🚩 Plot {plot + 1}</b>}
        </div>
        {!tip && plot < 0 && !place.mine && place.title === ISLANDS.volcano.name && <div class={styles.claim}>🚩 Claim a free plot</div>}
        {eg.chip && !eg.banner && <div class={endStyles.chip} title="The volcano erupts every 20 minutes. The Crater Depths open for 3 minutes.">🌋 {eg.chip}</div>}
        {tip && <TipLine text={tip.text} step={tip.step} total={tip.total} frac={tip.frac} onHide={() => onHideTips?.()} />}
        {!tip && goal && (
          <div class={styles.goal} title="Reach this much dino power, then buy a boat ticket at the dock.">
            <span>⛵ {goal.text}</span>
            <div class={styles.goalBar}>
              <div class={styles.goalFill} style={{ width: `${Math.round(goal.frac * 100)}%` }} />
            </div>
          </div>
        )}
        <div class={styles.nav}>
          <button class={styles.dexBtn} onClick={() => onPanel(panel === 'dex' ? 'none' : 'dex')} title="Dino-dex (B)">
            📖 Dino-dex <kbd>B</kbd>
          </button>
          <button onClick={() => onPanel(panel === 'squad' ? 'none' : 'squad')} title="Squad (K)">
            🦖 Squad <kbd>K</kbd>
          </button>
          {showEmberButton(eg.embersEarned, eg.hasForge) && (
            <button class={endStyles.emberBtn} onClick={() => onPanel(panel === 'embers' ? 'none' : 'embers')} title="Ember shop (H)">
              🔥 Embers <b>{eg.embers}</b> <kbd>H</kbd>
            </button>
          )}
        </div>
      </div>
      {onMenu && onMute && <HudButtons muted={!!muted} onMenu={onMenu} onMute={onMute} />}
      <div class={styles.econ} data-hud-zone>
        <div class={styles.wallet}>
          <div class={styles.cash} id="cash-counter">
            <span class={styles.coin}>$</span>
            <CashCounter value={cash} />
          </div>
          <div class={styles.dinoRow}>
            <div class={styles.power} title={`Dino power: +${bonus}% income. Revive and buy dinos to grow it.`}>
              <span>⚡</span> <b>{shortNumber(power)}</b>
              <small>+{bonus}%</small>
            </div>
            {eg.income.lines.length > 0 && (
              <div class={endStyles.income} tabIndex={0}>
                {eg.income.text}
                <div class={endStyles.tip}>
                  {eg.income.lines.map((l) => (
                    <div key={l.label}>
                      <span>{l.label}</span>
                      <b>{l.text}</b>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div class={styles.dust} title="Bone dust: craft missing fossil pieces at your Fossil Lab.">
              🦴 <b>{shortNumber(boneDust)}</b>
            </div>
          </div>
        </div>
        <div class={`${styles.pack} ${packed >= capacity ? styles.packFull : ''}`}>
          <strong>🎒 {packed} / {capacity}</strong>
          {ORE_IDS.filter((id) => (carried[id] ?? 0) > 0).map((id) => (
            <span key={id} class={styles.chip}>
              <i style={{ background: hex(ORES[id].color) }} />
              {carried[id]} {ORES[id].name}
            </span>
          ))}
        </div>
        {discoveries.length > 0 && (
          <div class={styles.progress}>
            {discoveries.map((d) => (
              <div key={d.ore} class={styles.discover}>
                <span>{ORES[d.ore].name} {d.have}/{DISCOVER_COUNT}</span>
                <div class={styles.bar}>
                  <div class={styles.barFill} style={{ width: `${(d.have / DISCOVER_COUNT) * 100}%`, background: hex(ORES[d.ore].color) }} />
                </div>
              </div>
            ))}
          </div>
        )}
        {eg.banner && (
          <div class={`${endStyles.eruptBanner} ${eg.banner.tone === 'open' ? endStyles.eruptOpen : ''}`}>{eg.banner.text}</div>
        )}
        {combat.boss && (
          <div class={combatStyles.boss}>
            <div class={combatStyles.bossName}>☠ {combat.boss.name}</div>
            <div class={combatStyles.bossTrack}>
              <div class={combatStyles.bossFill} style={{ width: `${Math.max(0, Math.min(100, (combat.boss.hp / Math.max(1, combat.boss.maxHp)) * 100))}%` }} />
            </div>
          </div>
        )}
      </div>
      {banner && (
        <div key={banner.id} class={dinoStyles.banner} style={{ '--rar': `#${banner.color.toString(16).padStart(6, '0')}` }}>
          {banner.text}
        </div>
      )}
      {panel !== 'none' && <div class={styles.shade} onClick={() => onPanel('none')} />}
      {panel === 'lab' && <LabPanel dinos={dinos} fossils={fossils} boneDust={boneDust} onRevive={onRevive} onCraft={onCraft} onClose={() => onPanel('none')} />}
      {panel === 'squad' && <SquadPanel dinos={dinos} squad={combat.squad} inMine={combat.inMine} ride={rideInfo} onSave={onSaveSquad} onClose={() => onPanel('none')} />}
      {panel === 'travel' && <TravelPanel cards={travel} onSail={onSail} onClose={() => onPanel('none')} />}
      {panel === 'dex' && <DexBook dinos={dinos} fossils={fossils} found={eg.found} ride={rideInfo} onClose={() => onPanel('none')} />}
      {panel === 'embers' && <EmberPanel embers={eg.embers} embersEarned={eg.embersEarned} emberItems={eg.emberItems} found={eg.found} hat={eg.hat} onBuy={onBuyEmber} onHat={onSetHat} onClose={() => onPanel('none')} />}
      {socialActions && <SocialColumn social={social} panel={panel} actions={socialActions} onPanel={onPanel} />}
      {socialActions && <InvitePopups invites={social.invites} leavesParty={social.leavesParty} onRespond={socialActions.onRespond} />}
      {socialActions && social.card && <PlayerCard card={social.card} onInvite={socialActions.onInvite} onClose={socialActions.onCloseCard} />}
      {social.tagHint && !social.card && (
        <div class={socialStyles.hover} style={{ left: `${social.tagHint.x}px`, top: `${social.tagHint.y}px` }}>
          {social.tagHint.text}
        </div>
      )}
      {socialActions && panel === 'party' && <PartyPanel social={social} onInvite={socialActions.onInvite} onLeave={socialActions.onLeaveParty} onClose={() => onPanel('none')} />}
      {socialActions && panel === 'leaderboard' && <LeaderboardPanel social={social} onBoard={socialActions.onBoard} onClose={() => onPanel('none')} />}
      <EndgameLayer eg={eg} onReforgeConfirm={onReforgeConfirm} onReforgeCancel={onReforgeCancel} onWelcomeClose={onWelcomeClose} />
      <WeaponBar weapons={weapons} onEquip={onEquip} onBomb={onBomb} />
      {combat.pvp === 'pvp' && <div class={combatStyles.edge} />}
      {combat.vignette > 0.01 && <div class={combatStyles.vignette} style={{ opacity: combat.vignette }} />}
      {combat.ko && <KoOverlay by={combat.ko.by} until={combat.ko.until} />}
      <div class={styles.toasts} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} class={`${styles.toast} ${t.error ? styles.toastError : ''}`}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Knocked out by Bob" with a countdown to the respawn. */
function KoOverlay({ by, until }: { by: string; until: number }) {
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    const t = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  return (
    <div class={combatStyles.ko}>
      <div class={combatStyles.koCard}>
        <div class={combatStyles.koTitle}>Knocked out!</div>
        <div class={combatStyles.koBy}>by {by}</div>
        <div class={combatStyles.koCount}>{left > 0 ? left : '…'}</div>
      </div>
    </div>
  );
}

function hex(c: number): string {
  return `#${c.toString(16).padStart(6, '0')}`;
}
