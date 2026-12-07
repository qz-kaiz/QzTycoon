import { useEffect, useRef, useState } from 'preact/hooks';
import type { DinoDef } from '@qztycoon/shared';
import { cachedThumb, requestThumb } from '../entities/dino/thumbnail';
import styles from './Dino.module.css';

/** Renders (once, lazily, when scrolled into view) a thumbnail of a species or a black body-type silhouette. */
export function DinoThumb({ def, silhouette = false, size = 72 }: { def: DinoDef; silhouette?: boolean; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(() => cachedThumb(def, silhouette));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSrc(cachedThumb(def, silhouette));
    const el = ref.current;
    let cancel: (() => void) | null = null;
    const go = () => {
      cancel = requestThumb(def, silhouette, (url) => (url ? setSrc(url) : setFailed(true)));
    };
    if (!el || typeof IntersectionObserver === 'undefined' || cachedThumb(def, silhouette)) {
      go();
      return () => cancel?.();
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        io.disconnect();
        go();
      }
    });
    io.observe(el);
    return () => {
      io.disconnect();
      cancel?.();
    };
  }, [def.id, silhouette]);
  return (
    <div ref={ref} class={styles.thumb} style={{ width: `${size}px`, height: `${size}px` }}>
      {src ? <img src={src} width={size} height={size} alt={silhouette ? 'Unknown dino' : def.name} draggable={false} /> : <span class={styles.thumbFallback}>{failed ? (silhouette ? '❔' : '🦖') : ''}</span>}
    </div>
  );
}
