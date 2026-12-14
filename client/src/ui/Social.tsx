import { useEffect, useState } from 'preact/hooks';
import {
  LEADERBOARD_INFO,
  PARTY_MAX,
  type LeaderboardId,
  type LeaderboardMessage,
  type LeaderboardPeriod,
} from '@qztycoon/shared';
import { hpColor } from '../logic/combat';
import {
  BOARD_TABS,
  boardKey,
  formatBoardValue,
  inviteFraction,
  inviteSecondsLeft,
  isMyRow,
  pinnedRow,
  weekLabel,
  type InviteAction,
} from '../logic/social';
import { Minimap, type MinimapFrame } from './Minimap';
import dinoStyles from './Dino.module.css';
import styles from './Social.module.css';

const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const shortPower = (n: number) => Math.round(n).toLocaleString('en-US');

export interface PartyRow {
  id: string;
  name: string;
  color: number;
  region: string;
  regionName: string;
  /** In another region than you. */
  away: boolean;
  hp: number;
  maxHp: number;
  ko: boolean;
  isSelf: boolean;
}

export interface EveryoneRow {
  id: string;
  name: string;
  regionName: string;
  power: number;
  party: boolean;
  action: InviteAction;
}

export interface InviteRow {
  from: string;
  name: string;
  expiresAt: number;
}

export interface PlayerCardData {
  id: string;
  name: string;
  power: number;
  badges: number[];
  /** Screen position of the click. */
  x: number;
  y: number;
  action: InviteAction;
}

/** Everything the social UI shows, pushed by main.ts a few times a second. */
export interface SocialHud {
  inParty: boolean;
  members: PartyRow[];
  elsewhere: string[];
  everyone: EveryoneRow[];
  invites: InviteRow[];
  /** True when accepting would leave your current party. */
  leavesParty: boolean;
  minimap: boolean;
  card: PlayerCardData | null;
  /** The pointer hint under a hovered name tag. */
  tagHint: { text: string; x: number; y: number } | null;
  boards: Record<string, LeaderboardMessage>;
  /** Keys ("board:period") being fetched. */
  boardsLoading: string[];
}

export function defaultSocial(): SocialHud {
  return { inParty: false, members: [], elsewhere: [], everyone: [], invites: [], leavesParty: false, minimap: false, card: null, tagHint: null, boards: {}, boardsLoading: [] };
}

export interface SocialActions {
  onInvite(id: string): void;
  onRespond(from: string, accept: boolean): void;
  onLeaveParty(): void;
  onToggleMap(): void;
  onCloseCard(): void;
  onBoard(board: LeaderboardId, period: LeaderboardPeriod, force: boolean): void;
  getMinimap(): MinimapFrame | null;
}

/** The right-hand column: Party / Map / Boards buttons, the minimap and the party list. */
export function SocialColumn({ social, panel, actions, onPanel }: { social: SocialHud; panel: string; actions: SocialActions; onPanel(p: 'party' | 'leaderboard' | 'none'): void }) {
  return (
    <div class={styles.right} data-hud-zone>
      <div class={styles.btns}>
        <button aria-expanded={panel === 'party'} class={`${styles.btn} ${panel === 'party' ? styles.btnOn : ''}`} onClick={() => onPanel(panel === 'party' ? 'none' : 'party')} title="Party (P)">
          👥 Party <kbd>P</kbd>
        </button>
        <button aria-pressed={social.minimap} class={`${styles.btn} ${social.minimap ? styles.btnOn : ''}`} onClick={actions.onToggleMap} title="Minimap (M)">
          🗺 Map <kbd>M</kbd>
        </button>
        <button class={`${styles.btn} ${panel === 'leaderboard' ? styles.btnOn : ''}`} onClick={() => onPanel(panel === 'leaderboard' ? 'none' : 'leaderboard')} title="Leaderboards (L)">
          🏆 Boards <kbd>L</kbd>
        </button>
      </div>
      {social.minimap && <Minimap getFrame={actions.getMinimap} elsewhere={social.elsewhere} />}
      {social.inParty && (
        <div class={styles.plist}>
          {social.members
            .filter((m) => !m.isSelf)
            .map((m) => (
              <div key={m.id} class={`${styles.pm} ${m.ko ? styles.ko : ''}`}>
                <div class={styles.pmTop}>
                  <span class={styles.swatch} style={{ background: css(m.color) }} />
                  <span class={styles.pmName}>{m.name}</span>
                  {m.ko && <span title="Knocked out">💀</span>}
                  {m.away && <span class={styles.chip}>{m.regionName}</span>}
                </div>
                <div class={styles.hpTrack}>
                  <div class={styles.hpFill} style={{ width: `${m.ko ? 0 : Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100))}%`, background: css(hpColor(m.hp / Math.max(1, m.maxHp))) }} />
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

/** Popups for incoming invites, newest on top. They never take keyboard focus. */
export function InvitePopups({ invites, leavesParty, onRespond }: { invites: InviteRow[]; leavesParty: boolean; onRespond(from: string, accept: boolean): void }) {
  const [now, setNow] = useState(performance.now());
  useEffect(() => {
    if (!invites.length) return;
    const t = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(t);
  }, [invites.length]);
  const live = invites.filter((i) => i.expiresAt > now);
  if (!live.length) return null;
  return (
    <div class={styles.invites}>
      {live.map((i) => (
        <div key={i.from} class={styles.inv} role="alertdialog" aria-label={`${i.name} invited you to a party`}>
          <div class={styles.invText}>
            <b>{i.name}</b> invited you to a party
          </div>
          {leavesParty && <div class={styles.invWarn}>You'll leave your current party</div>}
          <div class={styles.invRow}>
            <button class={styles.act} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => onRespond(i.from, true)}>
              Accept
            </button>
            <button class={`${styles.act} ${styles.decline}`} tabIndex={-1} onMouseDown={(e) => e.preventDefault()} onClick={() => onRespond(i.from, false)}>
              Decline
            </button>
            <span style={{ marginLeft: 'auto', opacity: 0.8, fontSize: '13px' }}>{inviteSecondsLeft(i.expiresAt, now)}s</span>
          </div>
          <div class={styles.invBar}>
            <div class={styles.invFill} style={{ width: `${inviteFraction(i.expiresAt, now) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** The small card that opens when you click a name tag. */
export function PlayerCard({ card, onInvite, onClose }: { card: PlayerCardData; onInvite(id: string): void; onClose(): void }) {
  const left = Math.max(8, Math.min(window.innerWidth - 226, card.x + 14));
  const top = Math.max(8, Math.min(window.innerHeight - 190, card.y - 20));
  return (
    <div class={styles.card} style={{ left: `${left}px`, top: `${top}px` }} role="dialog" aria-label={`${card.name}`} onPointerDown={(e) => e.stopPropagation()}>
      <div class={styles.cardName}>{card.name}</div>
      <div class={styles.cardRow}>⚡ Power <b>{shortPower(card.power)}</b></div>
      <div class={styles.badges}>
        {card.badges.length ? card.badges.map((c, i) => <span key={i} class={styles.shield} style={{ background: css(c) }} title="Completed a Dino-dex island" />) : <span style={{ opacity: 0.7 }}>No Dino-dex badges yet</span>}
      </div>
      <button class={styles.act} disabled={card.action.disabled} title={card.action.reason} onClick={() => onInvite(card.id)}>
        {card.action.label}
      </button>
      <button class={dinoStyles.close} style={{ position: 'absolute', right: '-10px', top: '-12px', width: '26px', height: '26px' }} onClick={onClose} aria-label="Close">
        ✕
      </button>
    </div>
  );
}

export function PartyPanel({ social, onInvite, onLeave, onClose }: { social: SocialHud; onInvite(id: string): void; onLeave(): void; onClose(): void }) {
  const others = social.everyone.filter(p => !p.party);
  const available = others.filter(p => !p.action.disabled);
  const waiting = others.filter(p => p.action.disabled);
  return (
    <div class={`${dinoStyles.panel} ${styles.pp}`} role="dialog" aria-label="Party">
      <div class={dinoStyles.head}>
        <div class={dinoStyles.title}>👥 Party</div>
        <span class={styles.count}>{social.inParty ? `${social.members.length} / ${PARTY_MAX} members` : `Up to ${PARTY_MAX} players`}</span>
        <button class={dinoStyles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={dinoStyles.scroll}>
        <div class={styles.sec}>Your party</div>
        {social.inParty ? (
          <>
            {social.members.map((m) => (
              <div key={m.id} class={`${styles.row} ${m.ko ? styles.ko : ''}`}>
                <span class={styles.swatch} style={{ background: css(m.color) }} />
                <div class={styles.grow}>
                  <div class={styles.member}>
                    <span class={styles.rowName}>{m.name}{m.isSelf && ' (you)'}</span>
                    <small>{m.ko ? '💀 KO' : `${Math.ceil(m.hp)} / ${m.maxHp} HP`}</small>
                  </div>
                  <div class={styles.hpTrack}>
                    <div class={styles.hpFill} style={{ width: `${m.ko ? 0 : Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100))}%`, background: css(hpColor(m.hp / Math.max(1, m.maxHp))) }} />
                  </div>
                </div>
                <span class={styles.chip}>{m.regionName}</span>
              </div>
            ))}
            <button class={`${styles.act} ${styles.decline}`} style={{ marginTop: '4px' }} onClick={onLeave}>
              Leave party
            </button>
          </>
        ) : (
          <div class={styles.empty}>Invite a dwarf below or click their name tag in the world.</div>
        )}
        <div class={styles.sec}>Available players · {available.length}</div>
        {others.length === 0 && <div class={styles.empty}>{social.inParty ? 'Everyone online is in your party.' : 'Nobody else is online right now.'}</div>}
        {available.map(p => <InviteTarget key={p.id} player={p} onInvite={onInvite} />)}
        {waiting.length > 0 && <div class={styles.sec}>Other players · {waiting.length}</div>}
        {waiting.map(p => <InviteTarget key={p.id} player={p} onInvite={onInvite} />)}
      </div>
    </div>
  );
}

function InviteTarget({ player: p, onInvite }: { player: EveryoneRow; onInvite(id: string): void }) {
  return (
    <div class={styles.row}>
      <div class={styles.grow}>
        <div class={styles.rowName}>{p.name}</div>
        <div class={styles.region}>{p.regionName} · ⚡ {shortPower(p.power)}</div>
      </div>
      <button class={`${styles.act} ${styles.small}`} disabled={p.action.disabled} title={p.action.reason} onClick={() => onInvite(p.id)}>
        {p.action.label}
      </button>
    </div>
  );
}

export function LeaderboardPanel({ social, onBoard, onClose }: { social: SocialHud; onBoard: SocialActions['onBoard']; onClose(): void }) {
  const [board, setBoard] = useState<LeaderboardId>('power');
  const [period, setPeriod] = useState<LeaderboardPeriod>('all');
  useEffect(() => onBoard(board, period, false), [board, period]);
  const key = boardKey(board, period);
  const data = social.boards[key] ?? null;
  const loading = social.boardsLoading.includes(key);
  const info = LEADERBOARD_INFO[board];
  const pin = data ? pinnedRow(data.me, board, period) : null;
  return (
    <div class={`${dinoStyles.panel} ${styles.lb}`} role="dialog" aria-label="Leaderboards">
      <div class={dinoStyles.head}>
        <div class={dinoStyles.title}>🏆 Leaderboards</div>
        <button class={dinoStyles.close} onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>
      <div class={styles.tabs}>
        {BOARD_TABS.map((t) => (
          <button key={t.id} class={`${styles.tab} ${board === t.id ? styles.tabOn : ''}`} onClick={() => setBoard(t.id)}>
            {t.icon} {LEADERBOARD_INFO[t.id].name}
          </button>
        ))}
      </div>
      <div class={styles.periods}>
        <button class={`${styles.period} ${period === 'all' ? styles.periodOn : ''}`} onClick={() => setPeriod('all')}>
          All time
        </button>
        <button class={`${styles.period} ${period === 'week' ? styles.periodOn : ''}`} onClick={() => setPeriod('week')}>
          This week{data && period === 'week' ? ` · ${weekLabel(data.week)}` : ''}
        </button>
        <button class={`${styles.act} ${styles.small} ${styles.refresh}`} disabled={loading} onClick={() => onBoard(board, period, true)} title="Ask the server again">
          {loading ? 'Loading…' : '↻ Refresh'}
        </button>
      </div>
      <div class={styles.desc}>{info[period]}</div>
      <div class={styles.list} aria-busy={loading}>
        {!data && <div class={styles.loading}>Loading…</div>}
        {data && data.entries.length === 0 && <div class={styles.loading}>Nobody is on this board yet.</div>}
        {data?.entries.map((e) => (
          <div key={`${e.rank}-${e.name}`} class={`${styles.lrow} ${isMyRow(e, data.me) ? styles.mine : ''}`}>
            <span class={styles.lrank}>#{e.rank}</span>
            <span class={styles.rowName}>{e.name}</span>
            <span class={styles.lval}>{formatBoardValue(board, period, e.value)}</span>
          </div>
        ))}
      </div>
      {data &&
        (pin && data.me ? (
          <div class={`${styles.pinned} ${styles.lrow}`} style={{ gridTemplateColumns: '78px 1fr auto' }}>
            <span class={styles.lrank}>You {pin.rank}</span>
            <span class={styles.rowName}>{data.me.name}</span>
            <span class={styles.lval}>{pin.value}</span>
          </div>
        ) : (
          <div class={styles.pinnedEmpty}>No score yet: play to get on this board</div>
        ))}
    </div>
  );
}
