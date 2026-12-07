import { useEffect, useRef, useState } from 'preact/hooks';
import {
  NAME_MAX,
  NAME_MIN,
  PASSWORD_MIN,
  checkAccountName,
  passwordStrength,
  type AccountInfo,
  type AuthErrorCode,
} from '@qztycoon/shared';
import { AuthApiError, authApi } from '../net/auth';
import styles from './Menu.module.css';

export type MenuScreen =
  | { kind: 'checking'; waking: boolean }
  | { kind: 'signedOut'; notice?: string }
  | { kind: 'welcome'; account: AccountInfo }
  | { kind: 'replaced'; account: AccountInfo }
  | { kind: 'hidden' };

export interface MenuProps {
  screen: MenuScreen;
  onSignedIn(token: string, account: AccountInfo): void;
  onPlay(): void;
  onLogout(): void;
}

const ERROR_TEXT: Record<AuthErrorCode, string> = {
  invalid_name: `Names are ${NAME_MIN}–${NAME_MAX} letters, numbers or underscores.`,
  name_taken: 'That name is taken.',
  weak_password: `Passwords need at least ${PASSWORD_MIN} characters.`,
  bad_credentials: 'Wrong name or password.',
  rate_limited: 'Too many tries. Wait a minute and try again.',
  unauthorized: 'Your session ended. Please log in again.',
  forbidden_origin: 'This page is not allowed to talk to the server.',
  bad_request: 'Something was off with that request.',
  server_error: 'The server hit a snag. Try again in a moment.',
};

function errorText(e: unknown): string {
  if (e instanceof AuthApiError) {
    if (e.code === 'rate_limited' && e.retryAfterMs) {
      return `Too many tries. Wait ${Math.ceil(e.retryAfterMs / 1000)} seconds and try again.`;
    }
    return ERROR_TEXT[e.code];
  }
  return "Can't reach the server. It may still be waking up; try again in a few seconds.";
}

const STRENGTH = [
  { label: 'Too short', color: '#ee4266' },
  { label: 'Weak', color: '#ff8c42' },
  { label: 'Okay', color: '#ffd23f' },
  { label: 'Good', color: '#8bd450' },
  { label: 'Strong', color: '#3bceac' },
];

type NameState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'unknown';

function AuthPanel({ notice, onSignedIn }: { notice?: string; onSignedIn: MenuProps['onSignedIn'] }) {
  const [tab, setTab] = useState<'create' | 'login'>('create');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(notice);
  const [nameState, setNameState] = useState<NameState>('idle');
  const nameReq = useRef(0);

  // Live "name available" check while typing on the Create tab (debounced).
  useEffect(() => {
    if (tab !== 'create' || name.length === 0) {
      setNameState('idle');
      return;
    }
    if (checkAccountName(name) !== 'ok') {
      setNameState('invalid');
      return;
    }
    setNameState('checking');
    const id = ++nameReq.current;
    const timer = setTimeout(() => {
      authApi.nameAvailable(name).then(
        (r) => id === nameReq.current && setNameState(r.available ? 'available' : r.reason === 'name_taken' ? 'taken' : 'invalid'),
        () => id === nameReq.current && setNameState('unknown'),
      );
    }, 350);
    return () => clearTimeout(timer);
  }, [name, tab]);

  const strength = passwordStrength(password);
  const mismatch = tab === 'create' && password2.length > 0 && password !== password2;
  const canSubmit =
    !busy &&
    name.length > 0 &&
    password.length > 0 &&
    (tab === 'login' ||
      (nameState !== 'invalid' && nameState !== 'taken' && password.length >= PASSWORD_MIN && password === password2));

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(undefined);
    try {
      const res = tab === 'create' ? await authApi.register(name, password) : await authApi.login(name, password);
      onSignedIn(res.token, res.account);
    } catch (err) {
      setError(errorText(err));
      if (err instanceof AuthApiError && err.code === 'name_taken') setNameState('taken');
    } finally {
      setBusy(false);
    }
  };

  const switchTab = (t: 'create' | 'login') => {
    setTab(t);
    setError(undefined);
    setPassword('');
    setPassword2('');
  };

  const nameHint: Record<NameState, string> = {
    idle: `${NAME_MIN}–${NAME_MAX} letters, numbers or _`,
    checking: 'Checking…',
    available: '✓ Available',
    taken: '✗ Taken',
    invalid: `✗ ${NAME_MIN}–${NAME_MAX} letters, numbers or _ (no rude words)`,
    unknown: "Couldn't check yet",
  };

  return (
    <form class={styles.card} onSubmit={submit}>
      <div class={styles.tabs} role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'create'} class={tab === 'create' ? styles.tabOn : styles.tab} onClick={() => switchTab('create')}>
          Create account
        </button>
        <button type="button" role="tab" aria-selected={tab === 'login'} class={tab === 'login' ? styles.tabOn : styles.tab} onClick={() => switchTab('login')}>
          Log in
        </button>
      </div>

      <label class={styles.field}>
        <span>Name</span>
        <input
          value={name}
          maxLength={NAME_MAX}
          autoComplete="username"
          autoCapitalize="off"
          spellcheck={false}
          onInput={(e) => setName((e.target as HTMLInputElement).value)}
        />
        {tab === 'create' && <small class={styles[`name_${nameState}`]}>{nameHint[nameState]}</small>}
      </label>

      <label class={styles.field}>
        <span>Password</span>
        <input
          type="password"
          value={password}
          maxLength={128}
          autoComplete={tab === 'create' ? 'new-password' : 'current-password'}
          onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
        />
        {tab === 'create' && password.length > 0 && (
          <div class={styles.strength}>
            <div class={styles.strengthBar}>
              <div style={{ width: `${Math.max(1, strength) * 25}%`, background: STRENGTH[strength]!.color }} />
            </div>
            <small>{STRENGTH[strength]!.label}</small>
          </div>
        )}
      </label>

      {tab === 'create' && (
        <label class={styles.field}>
          <span>Password again</span>
          <input
            type="password"
            value={password2}
            maxLength={128}
            autoComplete="new-password"
            onInput={(e) => setPassword2((e.target as HTMLInputElement).value)}
          />
          {mismatch && <small class={styles.name_taken}>Passwords don't match</small>}
        </label>
      )}

      {error && <div class={styles.error}>{error}</div>}

      <button class={styles.primary} type="submit" disabled={!canSubmit}>
        {busy ? '…' : tab === 'create' ? 'Create & play' : 'Log in'}
      </button>

      {tab === 'create' && (
        <p class={styles.note}>
          No email needed. There's no password reset, so pick one you'll remember. You'll stay signed in on this device.
        </p>
      )}
    </form>
  );
}

export function Menu({ screen, onSignedIn, onPlay, onLogout }: MenuProps) {
  if (screen.kind === 'hidden') return null;
  return (
    <div class={styles.overlay}>
      <div class={styles.column}>
        <h1 class={styles.title}>
          Dwarf<span>land</span>
        </h1>
        <p class={styles.tagline}>Mine, forge and hatch your own dino army.</p>
        {screen.kind === 'checking' && (
          <div class={styles.card}>
            <p class={styles.centered}>
              {screen.waking ? 'Waking the volcano… (the free server can take up to a minute)' : 'Signing you in…'}
            </p>
          </div>
        )}
        {screen.kind === 'signedOut' && <AuthPanel notice={screen.notice} onSignedIn={onSignedIn} />}
        {(screen.kind === 'welcome' || screen.kind === 'replaced') && (
          <div class={styles.card}>
            <p class={styles.welcome}>
              {screen.kind === 'welcome' ? 'Welcome back,' : "You're playing in another tab or device,"}{' '}
              <b>{screen.account.name}</b>
            </p>
            <button class={styles.primary} onClick={onPlay} autoFocus>
              {screen.kind === 'welcome' ? 'Play' : 'Play here instead'}
            </button>
            <button class={styles.link} onClick={onLogout}>
              Log out
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
