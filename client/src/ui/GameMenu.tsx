import { useState } from 'preact/hooks';
import { CAM_SENS_MAX, CAM_SENS_MIN, QUALITIES, type Quality, type Settings } from '../logic/settings';
import { SFX, SFX_IDS, type SfxId } from '../audio/sfx';
import { TRACK_IDS, TRACK_NAMES, type TrackId } from '../audio/tracks';
import { audio } from '../audio/engine';
import { renderTrackCheck } from '../audio/music';
import styles from './GameMenu.module.css';

export type MenuView = 'menu' | 'settings' | 'controls';

export interface GameMenuProps {
  view: MenuView;
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  onView(v: MenuView): void;
  onClose(): void;
  onLogout(): void;
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function Header({ title, onBack, onClose }: { title: string; onBack?: () => void; onClose: () => void }) {
  return (
    <div class={styles.head}>
      {onBack && (
        <button class={styles.x} style={{ background: '#5a4a52', boxShadow: '0 3px 0 #392d33' }} onClick={onBack} title="Back">
          ‹
        </button>
      )}
      <div class={styles.title}>{title}</div>
      <button class={styles.x} onClick={onClose} title="Close (Esc)">
        ✕
      </button>
    </div>
  );
}

function Slider({ label, value, min = 0, max = 1, step = 0.01, show, onInput }: { label: string; value: number; min?: number; max?: number; step?: number; show?: (v: number) => string; onInput(v: number): void }) {
  return (
    <label class={styles.row}>
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onInput={(e) => onInput(Number((e.target as HTMLInputElement).value))} />
      <span class={styles.val}>{(show ?? pct)(value)}</span>
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <label class={`${styles.row} ${styles.check}`}>
      <span style={{ flex: 1 }}>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange((e.target as HTMLInputElement).checked)} />
    </label>
  );
}

const QUALITY_LABEL: Record<Quality, string> = { low: 'Low', medium: 'Medium', high: 'High' };
const QUALITY_NOTE: Record<Quality, string> = {
  low: 'Low: sharpest pixel ratio 1, no shadows, light effects.',
  medium: 'Medium: pixel ratio up to 1.5, shadows, normal effects.',
  high: 'High: pixel ratio up to 2, bigger shadow map, full effects.',
};

export function SettingsView({ settings: s, onChange, onBack, onClose }: { settings: Settings; onChange(p: Partial<Settings>): void; onBack(): void; onClose(): void }) {
  return (
    <div class={styles.panel}>
      <Header title="Settings" onBack={onBack} onClose={onClose} />
      <div class={styles.scroll}>
        <div class={styles.group}>Sound</div>
        <Slider label="Master" value={s.master} onInput={(v) => onChange({ master: v })} />
        <Slider label="Music" value={s.music} onInput={(v) => onChange({ music: v })} />
        <Slider label="Effects" value={s.sfx} onInput={(v) => onChange({ sfx: v })} />
        <Check label="Mute all sound (N)" checked={s.muted} onChange={(v) => onChange({ muted: v })} />
        <div class={styles.group}>Graphics</div>
        <div class={styles.row}>
          <span>Quality</span>
          <div class={styles.seg}>
            {QUALITIES.map((q) => (
              <button key={q} aria-pressed={s.quality === q} onClick={() => onChange({ quality: q })}>
                {QUALITY_LABEL[q]}
              </button>
            ))}
          </div>
        </div>
        <p class={styles.note}>{QUALITY_NOTE[s.quality]}</p>
        <Check label="Show FPS" checked={s.showFps} onChange={(v) => onChange({ showFps: v })} />
        <div class={styles.group}>Controls and help</div>
        <Slider label="Camera speed" value={s.camSens} min={CAM_SENS_MIN} max={CAM_SENS_MAX} step={0.05} show={(v) => `${v.toFixed(2)}x`} onInput={(v) => onChange({ camSens: v })} />
        <Check label="Hide tips for new players" checked={s.hideTips} onChange={(v) => onChange({ hideTips: v })} />
      </div>
    </div>
  );
}

const KEYS: [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Walk (arrow keys work too)'],
  [['Space'], 'Jump'],
  [['Drag'], 'Turn the camera (hold the mouse button on empty ground)'],
  [['Scroll'], 'Zoom in and out'],
  [['Click + hold'], 'Mine a rock, or fight a monster, within reach'],
  [['E'], 'Press the button you are hovering (or click it)'],
  [['1', '2', '3'], 'Pickaxe, hammer, crossbow'],
  [['G'], 'Aim and throw a lava bomb (click to throw)'],
  [['R'], 'Ride or get off a saddled dino'],
  [['K'], 'Squad: pick the dinos that fight for you'],
  [['B'], 'Dino-dex'],
  [['H'], 'Ember shop (after your first Reforge)'],
  [['P'], 'Party'],
  [['M'], 'Minimap (party members)'],
  [['L'], 'Leaderboards'],
  [['N'], 'Mute or unmute sound'],
  [['Enter'], 'Chat (or press /)'],
  [['Esc'], 'Close whatever is open, or open this menu'],
];

export function ControlsView({ onBack, onClose }: { onBack(): void; onClose(): void }) {
  return (
    <div class={`${styles.panel} ${styles.wide}`}>
      <Header title="Controls" onBack={onBack} onClose={onClose} />
      <div class={styles.scroll}>
        <dl class={styles.keys}>
          {KEYS.map(([keys, what]) => (
            <>
              <dt>
                {keys.map((k) => (
                  <span key={k} class={styles.kbd}>
                    {k}
                  </span>
                ))}
              </dt>
              <dd>{what}</dd>
            </>
          ))}
        </dl>
      </div>
    </div>
  );
}

export function GameMenu({ view, settings, onChange, onView, onClose, onLogout }: GameMenuProps) {
  // Esc inside a slider or checkbox would otherwise be swallowed (the game ignores keys typed into inputs).
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !(e.target instanceof HTMLInputElement)) return;
    e.preventDefault();
    e.stopPropagation();
    if (view === 'menu') onClose();
    else onView('menu');
  };
  return (
    <div class={styles.back} onKeyDown={onKey} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      {view === 'menu' && (
        <div class={styles.panel}>
          <Header title="Dwarfland" onClose={onClose} />
          <button class={styles.btn} onClick={onClose} autoFocus>
            Resume
          </button>
          <button class={`${styles.btn} ${styles.btnGrey}`} onClick={() => onView('settings')}>
            Settings
          </button>
          <button class={`${styles.btn} ${styles.btnGrey}`} onClick={() => onView('controls')}>
            Controls
          </button>
          <button class={`${styles.btn} ${styles.btnRed}`} onClick={onLogout}>
            Log out
          </button>
          <p class={styles.note}>The world keeps running while this is open. Other dwarves can still find you.</p>
        </div>
      )}
      {view === 'settings' && <SettingsView settings={settings} onChange={onChange} onBack={() => onView('menu')} onClose={onClose} />}
      {view === 'controls' && <ControlsView onBack={() => onView('menu')} onClose={onClose} />}
    </div>
  );
}

export interface LoadingProps {
  frac: number;
  text: string;
  waking: boolean;
}

export function LoadingCard({ frac, text, waking }: LoadingProps) {
  return (
    <div class={styles.loading}>
      <div class={styles.loadCard}>
        <div class={styles.forge}>🔥</div>
        <div class={styles.loadTitle}>Stoking the forge…</div>
        <div class={styles.loadSub}>{waking ? 'Waking the server, this can take a minute' : text}</div>
        <div class={styles.loadBar}>
          <div class={styles.loadFill} style={{ width: `${Math.round(Math.max(0.04, Math.min(1, frac)) * 100)}%` }} />
        </div>
      </div>
    </div>
  );
}

export interface HudButtonsProps {
  muted: boolean;
  onMenu(): void;
  onMute(): void;
}

export function HudButtons({ muted, onMenu, onMute }: HudButtonsProps) {
  return (
    <div class={styles.gear}>
      <button onClick={onMenu} title="Menu (Esc)" aria-label="Menu">
        ⚙️
      </button>
      <button onClick={onMute} title={muted ? 'Unmute (N)' : 'Mute (N)'} aria-label="Mute">
        {muted ? '🔇' : '🔊'}
      </button>
    </div>
  );
}

export function TipLine({ text, step, total, frac, onHide }: { text: string; step: number; total: number; frac: number | null; onHide(): void }) {
  return (
    <div class={styles.tip} key={step}>
      <div class={styles.tipHead}>
        <span class={styles.tipStep}>
          TIP {step + 1}/{total}
        </span>
        <span>{text}</span>
        <button class={styles.tipX} onClick={onHide} title="Turn tips off (you can turn them on again in Settings)">
          Hide tips
        </button>
      </div>
      {frac !== null && (
        <div class={styles.loadBar} style={{ height: 8, marginTop: 0, borderWidth: 2 }}>
          <div class={styles.loadFill} style={{ width: `${Math.round(frac * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

/** Dev page `?preview=music`: every track and every effect with a play button, plus an offline render check. */
export function SoundBoard({ initialTrack }: { initialTrack: string }) {
  const [on, setOn] = useState(audio.started);
  const [track, setTrack] = useState<string>('');
  const [log, setLog] = useState('');
  const start = () => {
    audio.start();
    audio.setVolumes({ master: 1, music: 0.7, sfx: 0.8, muted: false });
    setOn(true);
    if (initialTrack && (TRACK_IDS as readonly string[]).includes(initialTrack)) {
      audio.setTrack(initialTrack as TrackId);
      setTrack(initialTrack);
    }
  };
  const playTrack = (id: TrackId | '') => {
    audio.setTrack(id);
    setTrack(id);
  };
  const check = async () => {
    setLog('Rendering…');
    const rows: string[] = [];
    for (const id of TRACK_IDS) {
      const r = await renderTrackCheck(id, 24);
      rows.push(`${id.padEnd(13)} peak ${r.peak.toFixed(2)}  rms ${r.rms.toFixed(3)}  clipped ${r.clipped}`);
      setLog(rows.join('\n'));
    }
  };
  return (
    <div class={styles.board}>
      <h2 style={{ margin: '0 0 6px' }}>Dwarfland sound board</h2>
      {!on ? (
        <button class={styles.btn} onClick={start}>
          Start audio
        </button>
      ) : (
        <div class={styles.mono}>audio running. Now playing: {track || 'nothing'}</div>
      )}
      <h3>Music</h3>
      <div class={styles.boardGrid}>
        {TRACK_IDS.map((id) => (
          <button key={id} class={`${styles.boardBtn} ${track === id ? styles.boardOn : ''}`} disabled={!on} onClick={() => playTrack(id)}>
            ▶ {TRACK_NAMES[id]}
          </button>
        ))}
        <button class={styles.boardBtn} disabled={!on} onClick={() => playTrack('')}>
          ■ Stop music
        </button>
      </div>
      <h3>Effects</h3>
      <div class={styles.boardGrid}>
        {SFX_IDS.map((id: SfxId) => (
          <button key={id} class={styles.boardBtn} disabled={!on} onClick={() => audio.play(id)}>
            ▶ {SFX[id].label}
          </button>
        ))}
      </div>
      <h3>Offline render check</h3>
      <button class={`${styles.btn} ${styles.btnGrey}`} onClick={check}>
        Render every track (24 s each) and measure
      </button>
      <div class={styles.mono} id="board-log" style={{ marginTop: 8 }}>
        {log}
      </div>
    </div>
  );
}
