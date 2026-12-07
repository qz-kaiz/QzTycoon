/**
 * Load test: boots the real game server in-process (in-memory accounts and saves), connects N bot
 * clients that play like people (walk, mine, fight mobs, duel, chat, sit idle) from a separate
 * process, and measures the server.
 *
 *   npm run loadtest -w server                       # N = 1, 4, 8, 16, 60 s each
 *   npm run loadtest -w server -- --ns 8 --duration 20 --port 2611
 *
 * Options: --ns 1,4,8,16  --duration <seconds>  --port <first port, default 2610>  --cpuprof (writes
 * .cpuprofile files in the server folder, one per N). Never uses 2567/2568.
 *
 * Why three processes per run: the orchestrator (this file, no flags) starts one `--run N` process per N
 * (a fresh server each time, so plots are free); `--run` hosts the server and measures it; it forks
 * `--bots`, which holds the N SDK clients. Keeping the bots out of the server process means the CPU
 * numbers are the server's alone.
 */
import { fork, spawn, type ChildProcess } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@colyseus/sdk';
import {
  C2S, DINOS, ISLANDS, MELEE_RANGE, MINE_RANGE, MINE_SWING_MS, ATTACK_COOLDOWN_MS, ORES, REGIONS, ROOM, S2C,
  CLIENT_SEND_HZ, PLAYER_WALK_SPEED, plotLayout, rockLayout, ROCK_COUNT, UPGRADES,
  type RegionId, type TeleportMessage,
} from '@qztycoon/shared';

const SELF = fileURLToPath(import.meta.url);
const arg = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : dflt;
};
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

// -------------------------------------------------------------------------------------------------
// Roles
// -------------------------------------------------------------------------------------------------

type Role = 'surface' | 'idle' | 'mine' | 'duel' | 'jungle' | 'swamp' | 'jungle_mine' | 'swamp_mine';
/** Bot i gets ROLES[i % 16]. The first 8 cover every kind of activity. */
const ROLES: Role[] = [
  'surface', 'mine', 'idle', 'jungle', 'duel', 'swamp', 'idle', 'duel',
  'surface', 'mine', 'jungle_mine', 'swamp_mine', 'idle', 'surface', 'mine', 'jungle',
];
const ROLE_REGION: Record<Role, RegionId> = {
  surface: 'volcano', idle: 'volcano', mine: 'volcano_mine', duel: 'volcano_mine',
  jungle: 'jungle', swamp: 'swamp', jungle_mine: 'jungle_mine', swamp_mine: 'swamp_mine',
};
const CHAT_LINES = ['hello!', 'anyone want to party?', 'nice dino', 'gg', 'mining time', 'brb', 'lava soon?', 'wow'];

// -------------------------------------------------------------------------------------------------
// Bots process
// -------------------------------------------------------------------------------------------------

interface BotInit { port: number; roomId: string; tokens: string[]; names: string[] }

async function botsMain(): Promise<void> {
  if (!process.env.LT_DEBUG) console.warn = () => undefined; // the SDK warns about unhandled message types
  const init = await new Promise<BotInit>((resolve) => process.once('message', (m) => resolve(m as BotInit)));
  const sdk = new Client(`ws://127.0.0.1:${init.port}`);
  const bots: Bot[] = [];
  for (let i = 0; i < init.tokens.length; i++) {
    sdk.auth.token = init.tokens[i]!;
    const room = await sdk.joinById(init.roomId);
    while (!room.state?.players?.get?.(room.sessionId)) await new Promise((r) => setTimeout(r, 50));
    bots.push(new Bot(i, ROLES[i % ROLES.length]!, room));
  }
  process.send!({ type: 'joined' });
  await new Promise<void>((resolve) => process.once('message', () => resolve())); // 'go'
  for (const b of bots) b.start();
  await new Promise<void>((resolve) => process.once('message', () => resolve())); // 'stop'
  for (const b of bots) b.stop();
  await Promise.all(bots.map((b) => b.room.leave().catch(() => undefined)));
  process.exit(0);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRoom = any;

class Bot {
  x = 0; z = 0; region: RegionId = 'volcano';
  private timer: NodeJS.Timeout | null = null;
  private target: { x: number; z: number } | null = null;
  private lastSwing = 0;
  private lastAttack = 0;
  private lastChat = 0;
  private chatEvery = 15000 + Math.random() * 20000;
  private rockIdx = -1;
  private wander: { x: number; z: number } | null = null;
  private stuck = 0;
  private y = 0;
  private rotY = 0;
  private seq = 0;
  private ignore = new Map<string, number>();
  private detourUntil = 0;
  private detour = { x: 0, z: 0 };
  private lastTargetId = '';

  constructor(readonly index: number, readonly role: Role, readonly room: AnyRoom) {
    room.onMessage(S2C.TELEPORT, (m: TeleportMessage) => {
      this.region = m.region; this.x = m.x; this.z = m.z; this.target = null; this.rockIdx = -1;
    });
    room.onMessage(S2C.CORRECT_POSITION, (m: { x: number; z: number }) => {
      if (process.env.LT_DEBUG) console.error(`correct ${this.role} ${this.region} from (${this.x.toFixed(1)},${this.z.toFixed(1)}) to (${m.x.toFixed(1)},${m.z.toFixed(1)}) target ${JSON.stringify(this.wander ?? this.rockIdx)}`);
      this.x = m.x; this.z = m.z; this.stuck++; this.target = null; this.wander = null; this.rockIdx = -1;
    });
    room.onMessage('*', () => undefined);
    const me = room.state.players.get(room.sessionId);
    if (me) { this.x = me.x; this.z = me.z; this.region = me.region as RegionId; }
  }

  start(): void {
    const me = this.room.state.players.get(this.room.sessionId);
    if (me) { this.x = me.x; this.z = me.z; this.region = me.region as RegionId; }
    this.timer = setInterval(() => this.step(), 1000 / CLIENT_SEND_HZ);
  }
  stop(): void { if (this.timer) clearInterval(this.timer); }

  private walkToward(tx: number, tz: number, speedFrac = 0.85): number {
    const dx = tx - this.x, dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.05) return d;
    const stepLen = Math.min(d, (PLAYER_WALK_SPEED * speedFrac) / CLIENT_SEND_HZ);
    this.x += (dx / d) * stepLen;
    this.z += (dz / d) * stepLen;
    this.rotY = Math.atan2(dx, dz);
    return d - stepLen;
  }

  private send(): void {
    this.room.send(C2S.MOVE, { x: this.x, y: this.y, z: this.z, rotY: this.rotY });
  }

  private step(): void {
    const now = Date.now();
    const me = this.room.state.players.get(this.room.sessionId);
    if (!me || me.ko) return;
    this.region = me.region as RegionId;
    if (now - this.lastChat > this.chatEvery) {
      this.lastChat = now;
      this.chatEvery = 15000 + Math.random() * 20000;
      this.room.send(C2S.CHAT, { text: CHAT_LINES[Math.floor(Math.random() * CHAT_LINES.length)] });
    }
    switch (this.role) {
      case 'idle': {
        // Sit on the plot: a tiny shuffle now and then, like a player with the window open.
        if (++this.seq % 40 === 0) { this.x += 0.1 * (Math.random() - 0.5); this.send(); }
        return;
      }
      case 'surface': case 'jungle': case 'swamp': return this.doRocks(now);
      case 'mine': case 'jungle_mine': case 'swamp_mine': return this.doFight(now, false);
      case 'duel': return this.doFight(now, true);
    }
  }

  private doRocks(now: number): void {
    const state = this.room.state;
    if (this.rockIdx < 0 || !state.rocks[this.rockIdx]?.alive) {
      let best = -1, bd = Infinity;
      for (let i = 0; i < ROCK_COUNT; i++) {
        const l = rockLayout(i);
        if (l.region !== this.region || !state.rocks[i]?.alive) continue;
        if (ORES[l.ore].pickaxeTier > 4) continue;
        const d = Math.hypot(l.x - this.x, l.z - this.z) + Math.random() * 8;
        if (d < bd) { bd = d; best = i; }
      }
      this.rockIdx = best;
    }
    if (this.rockIdx < 0) return this.roam();
    const l = rockLayout(this.rockIdx);
    const d = Math.hypot(l.x - this.x, l.z - this.z);
    if (d > MINE_RANGE * 0.7) {
      this.walkToward(l.x, l.z);
      this.send();
    } else if (now - this.lastSwing >= MINE_SWING_MS) {
      this.lastSwing = now;
      this.room.send(C2S.MINE, { rock: this.rockIdx });
    }
    if (this.stuck > 5) { this.stuck = 0; this.rockIdx = -1; }
  }

  private roam(): void {
    if (!this.wander || Math.hypot(this.wander.x - this.x, this.wander.z - this.z) < 1) {
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 10;
      this.wander = { x: this.x + Math.cos(a) * r, z: this.z + Math.sin(a) * r };
    }
    this.walkToward(this.wander.x, this.wander.z, 0.6);
    this.send();
  }

  private doFight(now: number, duel: boolean): void {
    const state = this.room.state;
    let tid = '', tx = 0, tz = 0, best = Infinity;
    if (duel) {
      state.players.forEach((p: AnyRoom) => {
        if (p.id === this.room.sessionId || p.ko || p.region !== this.region) return;
        const d = Math.hypot(p.x - this.x, p.z - this.z);
        if (d < best) { best = d; tid = p.id; tx = p.x; tz = p.z; }
      });
    }
    if (!tid) {
      state.mobs.forEach((m: AnyRoom) => {
        if (!m.alive || m.region !== this.region || (this.ignore.get(m.id) ?? 0) > now) return;
        const d = Math.hypot(m.x - this.x, m.z - this.z);
        if (d < best) { best = d; tid = m.id; tx = m.x; tz = m.z; }
      });
    }
    if (!tid) return this.roam();
    this.lastTargetId = tid;
    if (now < this.detourUntil) {
      // Walls are in the way: sidestep for a moment like a player steering around them.
      this.walkToward(this.x + this.detour.x, this.z + this.detour.z, 0.8);
      this.send();
      return;
    }
    if (best > MELEE_RANGE * 0.8) {
      this.walkToward(tx, tz);
      this.send();
    }
    if (best <= MELEE_RANGE * 0.95 && now - this.lastAttack >= ATTACK_COOLDOWN_MS) {
      this.lastAttack = now;
      this.room.send(C2S.ATTACK, { target: tid });
    }
    if (this.stuck > 3) {
      this.stuck = 0;
      if (this.detourUntil > 0 && now - this.detourUntil < 3000) this.ignore.set(this.lastTargetId, now + 20000);
      const a = Math.random() * Math.PI * 2;
      this.detour = { x: Math.cos(a) * 20, z: Math.sin(a) * 20 };
      this.detourUntil = now + 1200;
    }
  }
}

// -------------------------------------------------------------------------------------------------
// Server process (one run for one N)
// -------------------------------------------------------------------------------------------------

interface RunResult {
  n: number; seconds: number; ticks: number;
  tickMeanMs: number; tickP95Ms: number; tickMaxMs: number; tickCpuMeanMs: number; tickOver15: number;
  patchMeanMs: number;
  sent: Record<string, number>;
  cpuPct: number; rssMb: number; heapMb: number; bytesPerClientSec: number;
}

const pct = (sorted: number[], p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0;

async function runMain(n: number, seconds: number, port: number): Promise<void> {
  const { matchMaker } = await import('colyseus');
  const { createGameServer } = await import('../src/app.js');
  const { AuthService } = await import('../src/auth/service.js');
  const { MemoryStore } = await import('../src/auth/store.js');
  const { powerOf } = await import('../src/systems/dinos.js');

  const auth = new AuthService(new MemoryStore());
  const server = createGameServer({ auth, allowedOrigins: ['http://localhost:5173'] });
  await server.listen(port);
  const created = await matchMaker.createRoom(ROOM.ISLAND, {});
  const room: AnyRoom = matchMaker.getLocalRoomById(created.roomId);
  room.maxClients = Math.max(room.maxClients, n + 2); // the real cap is 8; the load test also asks about 16
  room.autoDispose = false;

  const names = Array.from({ length: n }, (_, i) => `Bot${i}`);
  const tokens: string[] = [];
  for (const name of names) tokens.push((await auth.register(name, 'correcthorse', `ip-${name}`)).token);

  // Measurement hooks: tick wall time and CPU, patch time, bytes written to each socket.
  const tickMs: number[] = [];
  let tickCpuUs = 0;
  let patchMs = 0, patchCount = 0;
  let measuring = false;
  const origTick = room.tick.bind(room);
  room.tick = (now: number) => {
    if (!measuring) return origTick(now);
    const c0 = process.cpuUsage();
    const t0 = process.hrtime.bigint();
    origTick(now);
    tickMs.push(Number(process.hrtime.bigint() - t0) / 1e6);
    const c1 = process.cpuUsage(c0);
    tickCpuUs += c1.user + c1.system;
  };
  const origPatch = room.broadcastPatch.bind(room);
  room.broadcastPatch = () => {
    if (!measuring) return origPatch();
    const t0 = process.hrtime.bigint();
    const r = origPatch();
    patchMs += Number(process.hrtime.bigint() - t0) / 1e6;
    patchCount++;
    return r;
  };
  let bytes = 0;
  const sentByType: Record<string, number> = {};
  const wrapped = new WeakSet<object>();
  const wrapSockets = () => {
    for (const c of room.clients) {
      const ws = c.ref;
      if (wrapped.has(ws)) continue;
      wrapped.add(ws);
      const csend = c.send.bind(c);
      c.send = (type: string | number, ...rest: unknown[]) => {
        if (measuring) sentByType[String(type)] = (sentByType[String(type)] ?? 0) + 1;
        return (csend as (...a: unknown[]) => void)(type, ...rest);
      };
      const send = ws.send.bind(ws);
      ws.send = (data: Uint8Array | Buffer, ...rest: unknown[]) => {
        if (measuring) bytes += data.byteLength;
        return (send as (...a: unknown[]) => void)(data, ...rest);
      };
    }
  };

  const bots: ChildProcess = fork(SELF, ['--bots'], { execArgv: process.execArgv });
  const waitMsg = (type: string) => new Promise<void>((resolve) => {
    const on = (m: { type?: string }) => { if (m?.type === type) { bots.off('message', on); resolve(); } };
    bots.on('message', on);
  });
  const joined = waitMsg('joined');
  bots.send({ port, roomId: created.roomId, tokens, names } satisfies BotInit);
  await joined;
  wrapSockets();

  // Setup: claim a plot (the first 8), grant a mid-game kit, then send each bot to its region.
  const dinoIds = DINOS.slice(0, 15).map((d) => d.id);
  const buildOwned = UPGRADES.filter((u) => !u.requiresIsland && !u.requiresDiscovered || /^dropper_(stone|copper|iron|gold)$/.test(u.id))
    .filter((u) => u.kind === 'machine' || u.kind === 'tool').map((u) => u.id);
  for (let i = 0; i < n; i++) {
    const player = [...room.state.players.values()].find((p: AnyRoom) => p.name === names[i]);
    if (!player) throw new Error(`bot ${names[i]} missing`);
    const client = room.clients.getById(player.id);
    if (i < 8) {
      const layout = plotLayout(i);
      room.placePlayer(player.id, 'volcano', layout.spawnX, layout.spawnZ);
      room.handleClaim(client, { plot: i });
    }
    player.cash = 5_000_000;
    for (const id of dinoIds) player.dinos.set(id, 2);
    for (const isl of ['jungle', 'swamp']) if (!player.islands.includes(isl)) player.islands.push(isl);
    if (player.plot >= 0) {
      const plot = room.state.plots[player.plot];
      for (const id of buildOwned) if (!plot.owned.includes(id)) plot.owned.push(id);
      plot.vault = 1000;
    }
    player.power = powerOf(player.dinos);
    player.squad.clear();
    for (const id of dinoIds.slice(0, 5)) player.squad.push(id);
    room.refreshSquad(player);
    const role = ROLES[i % ROLES.length]!;
    const region = ROLE_REGION[role];
    if (region !== 'volcano') {
      const def = REGIONS[region];
      const to = def.kind === 'mine' ? def.spawn : ISLANDS[def.island].arrive;
      room.placePlayer(player.id, region, to.x, to.z, 'portal');
    } else if (player.plot >= 0) {
      const layout = plotLayout(player.plot);
      room.placePlayer(player.id, 'volcano', layout.spawnX, layout.spawnZ);
    }
  }
  await new Promise((r) => setTimeout(r, 500));
  bots.send({ type: 'go' });

  // Warm up 3 s, then measure.
  await new Promise((r) => setTimeout(r, 3000));
  const cpu0 = process.cpuUsage();
  const wall0 = process.hrtime.bigint();
  measuring = true;
  const eruptionSteps: [number, 'warning' | 'open' | 'calm'][] = [[0.25, 'warning'], [0.4, 'open'], [0.65, 'calm']];
  const timers = eruptionSteps.map(([f, phase]) => setTimeout(() => room.forceEruption(phase), f * seconds * 1000));
  await new Promise((r) => setTimeout(r, seconds * 1000));
  measuring = false;
  const cpu = process.cpuUsage(cpu0);
  const wallS = Number(process.hrtime.bigint() - wall0) / 1e9;
  timers.forEach(clearTimeout);

  const sorted = [...tickMs].sort((a, b) => a - b);
  const mem = process.memoryUsage();
  const result: RunResult = {
    n, seconds: Math.round(wallS), ticks: tickMs.length,
    tickMeanMs: tickMs.reduce((a, b) => a + b, 0) / Math.max(1, tickMs.length),
    tickP95Ms: pct(sorted, 0.95), tickMaxMs: sorted.at(-1) ?? 0,
    tickCpuMeanMs: tickCpuUs / 1000 / Math.max(1, tickMs.length),
    tickOver15: tickMs.filter((t) => t > 15).length,
    patchMeanMs: patchMs / Math.max(1, patchCount),
    sent: sentByType,
    cpuPct: ((cpu.user + cpu.system) / 1e6 / wallS) * 100,
    rssMb: mem.rss / 1048576, heapMb: mem.heapUsed / 1048576,
    bytesPerClientSec: bytes / n / wallS,
  };
  bots.send({ type: 'stop' });
  await new Promise((r) => setTimeout(r, 500));
  console.log(`RESULT ${JSON.stringify(result)}`);
  process.exit(0);
}

// -------------------------------------------------------------------------------------------------
// Orchestrator
// -------------------------------------------------------------------------------------------------

async function orchestrate(): Promise<void> {
  const ns = arg('ns', '1,4,8,16').split(',').map(Number);
  const seconds = Number(arg('duration', '60'));
  const port0 = Number(arg('port', '2610'));
  const rows: RunResult[] = [];
  for (const [i, n] of ns.entries()) {
    const execArgv = flag('cpuprof') ? [...process.execArgv, '--cpu-prof', '--cpu-prof-interval', '100', `--cpu-prof-name=loadtest-n${n}.cpuprofile`] : process.execArgv;
    const child = spawn(process.execPath, [...execArgv, SELF, '--run', String(n), '--duration', String(seconds), '--port', String(port0 + i)], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => { out += d.toString(); });
    await new Promise<void>((resolve) => child.on('exit', () => resolve()));
    const line = out.split('\n').find((l) => l.startsWith('RESULT '));
    if (!line) { console.error(`N=${n}: no result\n${out}`); continue; }
    rows.push(JSON.parse(line.slice(7)) as RunResult);
    const r = rows.at(-1)!;
    const top = Object.entries(r.sent).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k}:${v}`).join(' ');
    console.error(`  N=${n} messages sent by type (per-client sends): ${top}`);
    console.error(`done N=${n}`);
  }
  const f = (v: number, d = 2) => v.toFixed(d);
  console.log('\n  N | ticks | tick mean ms | tick cpu ms | p95 ms | max ms | >15ms | patch ms | CPU % of 1 core | RSS MB | heap MB | KB/client/s');
  console.log(' ---|-------|--------------|-------------|--------|--------|-------|----------|-----------------|--------|---------|------------');
  for (const r of rows) {
    console.log(
      ` ${String(r.n).padStart(2)} | ${String(r.ticks).padStart(5)} | ${f(r.tickMeanMs, 3).padStart(12)} | ${f(r.tickCpuMeanMs, 3).padStart(11)} | ${f(r.tickP95Ms).padStart(6)} | ${f(r.tickMaxMs).padStart(6)} | ${String(r.tickOver15).padStart(5)} | ${f(r.patchMeanMs, 3).padStart(8)} | ${f(r.cpuPct, 1).padStart(15)} | ${f(r.rssMb, 0).padStart(6)} | ${f(r.heapMb, 0).padStart(7)} | ${f(r.bytesPerClientSec / 1024, 1).padStart(11)}`,
    );
  }
}

if (flag('bots')) await botsMain();
else if (flag('run')) await runMain(Number(arg('run', '1')), Number(arg('duration', '60')), Number(arg('port', '2610')));
else await orchestrate();
