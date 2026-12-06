import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CHAT_MAX_LENGTH } from '@qztycoon/shared';
import styles from './Chat.module.css';

export interface ChatLine {
  id: string;
  name: string;
  color: number;
  text: string;
  /** Joins, claims, command replies: shown in italics without a name. */
  system: boolean;
}

export interface ChatProps {
  lines: ChatLine[];
  open: boolean;
  /** Text to start the input with when opening (e.g. "/"). */
  initial: string;
  onSend(text: string): void;
  onClose(): void;
}

const VISIBLE = 9;

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export function Chat({ lines, open, initial, onSend, onClose }: ChatProps) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Focus synchronously when the box opens, so the first keystrokes after Enter aren't lost.
  useLayoutEffect(() => {
    if (open) {
      setText(initial);
      input.current?.focus();
    }
  }, [open, initial]);

  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines.length, open]);

  const shown = open ? lines.slice(-40) : lines.slice(-VISIBLE);

  return (
    <div class={`${styles.chat} ${open ? styles.open : ''}`}>
      <div class={styles.lines} ref={list}>
        {shown.map((l) => (
          <div key={l.id} class={`${styles.line} ${l.system ? styles.system : ''}`}>
            {!l.system && (
              <b class={styles.name} style={{ color: hex(l.color) }}>
                {l.name}:{' '}
              </b>
            )}
            <span>{l.text}</span>
          </div>
        ))}
      </div>
      {open ? (
        <form
          class={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            const t = text.trim();
            if (t) onSend(t);
            setText('');
            onClose();
          }}
        >
          <input
            ref={input}
            class={styles.input}
            value={text}
            maxLength={CHAT_MAX_LENGTH}
            placeholder="Say something… (/help for commands)"
            onInput={(e) => setText((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setText('');
                onClose();
              }
              e.stopPropagation();
            }}
            onBlur={() => onClose()}
          />
        </form>
      ) : (
        <div class={styles.hint}>Press Enter to chat</div>
      )}
    </div>
  );
}
