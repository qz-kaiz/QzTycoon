import { useState } from 'preact/hooks';
import { SFX, SFX_IDS, type SfxId } from '../audio/sfx';
import { TRACK_IDS, TRACK_NAMES, type TrackId } from '../audio/tracks';
import { audio } from '../audio/engine';
import { renderTrackCheck } from '../audio/music';
import styles from './GameMenu.module.css';

/** Sound board page `?preview=music` (dev and the live site; lazy-loaded): every track and every effect with a play button, plus an offline render check. */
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
      <a href={location.pathname} style={{ color: '#ffd23f', fontWeight: 800 }}>Back to the game</a>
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
