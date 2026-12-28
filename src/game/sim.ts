// Game rules only: no rendering, sound or DOM, so it can be tested on its own.
import { LEVELS, rulesFor, type Level } from './levels.ts';

export type Power = 'laser' | 'invisible' | 'freeze';
export type Phase = 'ready' | 'play' | 'dying' | 'clear' | 'over';
export type Dir = readonly [number, number];
export type GameEvent =
  | { type: 'dot' | 'shoot' | 'powerEnd' | 'unfreeze' | 'death' | 'extraLife' | 'clear' | 'over' | 'reset' }
  | { type: 'power'; power: Power }
  | { type: 'fruit' | 'kill'; x: number; y: number; points: number; ghost?: number; eaten?: boolean }
  | { type: 'strip'; ghost: number; x: number; y: number }
  | { type: 'boltWall'; x: number; y: number };

export const POWERS: Power[] = ['laser', 'invisible', 'freeze'];
export const DIRS = { right: [1, 0], left: [-1, 0], up: [0, -1], down: [0, 1] } as const satisfies Record<string, Dir>;
const ALL: Dir[] = Object.values(DIRS);

export const TUNING = {
  pakSpeed: 5.6, ghostSpeed: 4.9, touch: 0.6,
  lives: 3, extraLifeAt: 10_000,
  dot: 10, power: 50, kill: 200,
  respawn: 5, stun: 2, slotRefill: 30, fruitStay: 9, fruitWait: [12, 22] as const,
  scatter: 6, chase: 20, grace: 0.6, ready: 2, dying: 1.6,
};

/** Something moving cell to cell: `t` is the progress from (c, r) towards its next cell. */
export interface Mover { c: number; r: number; dx: number; dy: number; t: number }
export interface Ghost extends Mover { id: number; base: number; state: 'home' | 'leaving' | 'out' | 'dead'; timer: number; hp: number; bitten: boolean; /** Seconds left dazed (still and harmless) after losing its suit. */ stun: number }
export interface Slot { c: number; r: number; power: Power; refill: number }
export interface Bolt { x: number; y: number; dx: number; dy: number }

export class Sim {
  readonly level: Level;
  readonly rules: ReturnType<typeof rulesFor>;
  readonly W: number;
  readonly H: number;
  readonly levelNumber: number;
  phase: Phase = 'ready';
  phaseTime = TUNING.ready;
  score: number;
  lives: number;
  power: Power | null = null;
  powerLeft = 0;
  powerTotal = 1;
  pak!: Mover;
  facing: Dir = DIRS.right;
  want: Dir = DIRS.right;
  ghosts: Ghost[] = [];
  bolt: Bolt | null = null;
  dots = new Set<number>();
  slots: Slot[];
  fruit: { c: number; r: number; left: number } | null = null;
  events: GameEvent[] = [];
  private fruitIn: number;
  private clock = 0;
  private grace = 0;
  /** Ghosts eaten during the current freeze: each one is worth more. */
  private meals = 0;
  private rng: () => number;

  constructor(levelNumber = 1, carry = { score: 0, lives: TUNING.lives }, rng: () => number = Math.random) {
    this.levelNumber = levelNumber;
    this.level = LEVELS[levelNumber - 1];
    this.rules = rulesFor(levelNumber);
    this.rng = rng;
    this.score = carry.score;
    this.lives = carry.lives;
    this.H = this.level.map.length;
    this.W = this.level.map[0].length;
    // Every power shows up at least once, in random places
    const bag: Power[] = this.level.slots.map((_, i) => POWERS[i] ?? this.pick(POWERS));
    this.slots = this.level.slots.map(([c, r]) => ({ c, r, power: bag.splice(Math.floor(rng() * bag.length), 1)[0], refill: 0 }));
    for (let r = 0; r < this.H; r++) for (let c = 0; c < this.W; c++) {
      const nearBase = this.level.bases.some(b => Math.abs(c - b) <= 3 && r >= 7 && r <= 11);
      if (this.at(c, r) === '.' && !nearBase && !this.slots.some(s => s.c === c && s.r === r)) this.dots.add(this.key(c, r));
    }
    this.fruitIn = this.between(TUNING.fruitWait);
    this.place();
  }

  key(c: number, r: number) { return r * this.W + c; }
  at(c: number, r: number) { return this.level.map[r]?.[(c + this.W) % this.W] ?? '#'; }
  pos(m: Mover) { return { x: m.c + m.dx * m.t, y: m.r + m.dy * m.t }; }
  steer(d: Dir) { this.want = d; }

  /** One shot at a time: the next one is possible once the bolt has hit something. */
  shoot() {
    if (this.phase !== 'play' || this.power !== 'laser' || this.bolt) return false;
    this.bolt = { ...this.pos(this.pak), dx: this.facing[0], dy: this.facing[1] };
    this.events.push({ type: 'shoot' });
    return true;
  }

  /** A new power always replaces the current one. */
  givePower(power: Power) {
    this.endPower();
    this.power = power;
    this.meals = 0;
    this.ghosts.forEach(g => { g.bitten = false; });
    this.powerLeft = this.powerTotal = this.rules.duration[power];
    this.events.push({ type: 'power', power });
  }

  update(dt: number) {
    this.phaseTime -= dt;
    if (this.phase === 'ready') { if (this.phaseTime <= 0) this.phase = 'play'; return; }
    if (this.phase === 'dying') { if (this.phaseTime <= 0) this.afterDeath(); return; }
    if (this.phase !== 'play') return;

    this.clock += dt;
    this.grace = Math.max(0, this.grace - dt);
    if (this.power && (this.powerLeft -= dt) <= 0) this.endPower();
    this.movePak(dt);
    if (this.phase !== 'play') return;
    for (const g of this.ghosts) this.moveGhost(g, dt);
    this.moveBolt(dt);
    this.timers(dt);
    const touched = this.ghosts.filter(g => g.state !== 'dead' && this.distance(this.pos(g), this.pos(this.pak)) < TUNING.touch);
    if (this.power === 'freeze') touched.forEach(g => this.bite(g));
    else if (touched.some(g => g.stun <= 0) && this.canDie()) this.die();
  }

  private pick<T>(list: readonly T[]) { return list[Math.floor(this.rng() * list.length)]; }
  private between([a, b]: readonly [number, number]) { return a + this.rng() * (b - a); }
  private distance(a: { x: number; y: number }, b: { x: number; y: number }) {
    const dx = Math.abs(a.x - b.x);
    return Math.hypot(Math.min(dx, this.W - dx), a.y - b.y);
  }
  private canDie() { return this.grace <= 0 && this.power !== 'invisible'; }

  private place() {
    this.pak = { ...this.level.start, dx: 0, dy: 0, t: 0 };
    this.facing = this.want = DIRS.right;
    this.bolt = null;
    this.clock = 0;
    this.ghosts = Array.from({ length: this.level.ghosts }, (_, id) => {
      const base = this.level.bases[id % this.level.bases.length];
      return { id, base, c: base + [0, -1, 1][id % 3], r: 9, dx: 0, dy: 0, t: 0, state: 'home' as const, timer: 0.3 + id * 2.5, hp: this.rules.ghostHp, bitten: false, stun: 0 };
    });
  }

  private addScore(points: number) {
    const before = this.score;
    this.score += points;
    if (before < TUNING.extraLifeAt && this.score >= TUNING.extraLifeAt) { this.lives++; this.events.push({ type: 'extraLife' }); }
  }

  private endPower() {
    if (!this.power) return;
    // Pak may be standing on a ghost: leave a moment to step away
    if (this.power !== 'laser') this.grace = TUNING.grace;
    if (this.power === 'freeze') this.events.push({ type: 'unfreeze' });
    this.power = null;
    this.powerLeft = 0;
    this.events.push({ type: 'powerEnd' });
  }

  private die() {
    this.endPower();
    this.bolt = null;
    this.phase = 'dying';
    this.phaseTime = TUNING.dying;
    this.lives--;
    this.events.push({ type: 'death' });
  }

  private afterDeath() {
    if (this.lives <= 0) { this.phase = 'over'; this.events.push({ type: 'over' }); return; }
    this.fruit = null;
    this.place();
    this.phase = 'ready';
    this.phaseTime = TUNING.ready;
    this.events.push({ type: 'reset' });
  }

  private advance(m: Mover, dist: number, arrive: () => void) {
    if (!m.dx && !m.dy) return;
    m.t += dist;
    if (m.t < 1) return;
    m.t -= 1;
    m.c = (m.c + m.dx + this.W) % this.W;
    m.r += m.dy;
    arrive();
    if (!m.dx && !m.dy) m.t = 0;
  }

  private movePak(dt: number) {
    const p = this.pak, open = (d: Dir) => this.at(p.c + d[0], p.r + d[1]) === '.';
    const go = (d: Dir) => { [p.dx, p.dy] = d; if (d[0] || d[1]) this.facing = d; };
    const [wx, wy] = this.want, moving = p.dx !== 0 || p.dy !== 0;
    if (!moving) { if (open(this.want)) go(this.want); }
    else if (wx === -p.dx && wy === -p.dy) { p.c = (p.c + p.dx + this.W) % this.W; p.r += p.dy; p.t = 1 - p.t; go(this.want); }
    else if (wx !== p.dx && p.t < 0.15 && open(this.want)) { p.t = 0; go(this.want); } // forgive a slightly late turn
    this.advance(p, TUNING.pakSpeed * this.rules.pace * dt, () => {
      this.eat();
      if (open(this.want)) go(this.want); else if (!open([p.dx, p.dy])) go([0, 0]);
    });
  }

  private eat() {
    const { c, r } = this.pak;
    if (this.dots.delete(this.key(c, r))) { this.addScore(TUNING.dot); this.events.push({ type: 'dot' }); }
    const slot = this.slots.find(s => s.c === c && s.r === r && s.refill <= 0);
    if (slot) { slot.refill = TUNING.slotRefill; this.addScore(TUNING.power); this.givePower(slot.power); }
    if (this.fruit && this.fruit.c === c && this.fruit.r === r) {
      const points = this.level.fruitPoints;
      this.addScore(points);
      this.events.push({ type: 'fruit', x: c, y: r, points });
      this.fruit = null;
    }
    if (!this.dots.size) { this.endPower(); this.bolt = null; this.phase = 'clear'; this.events.push({ type: 'clear' }); }
  }

  private timers(dt: number) {
    for (const s of this.slots) if (s.refill > 0 && (s.refill -= dt) <= 0) { s.refill = 0; s.power = this.pick(POWERS); }
    if (this.fruit) { if ((this.fruit.left -= dt) <= 0) this.fruit = null; return; }
    if ((this.fruitIn -= dt) > 0) return;
    this.fruitIn = this.between(TUNING.fruitWait);
    const p = this.pos(this.pak), free: [number, number][] = [];
    for (let r = 0; r < this.H; r++) for (let c = 1; c < this.W - 1; c++)
      if (this.at(c, r) === '.' && !this.slots.some(s => s.c === c && s.r === r) && this.distance({ x: c, y: r }, p) > 5) free.push([c, r]);
    const [c, r] = this.pick(free);
    this.fruit = { c, r, left: TUNING.fruitStay };
  }

  private moveGhost(g: Ghost, dt: number) {
    if (g.state === 'dead') {
      if ((g.timer -= dt) <= 0) Object.assign(g, { state: 'home', timer: 0.5, c: g.base, r: 9, dx: 0, dy: 0, t: 0, hp: this.rules.ghostHp });
      return;
    }
    if (this.power === 'freeze') return; // the daze only runs down once the chains are gone
    if (g.stun > 0) {
      if ((g.stun -= dt) > 0) return;
      g.stun = 0;
      // Pak may be standing on it: leave a moment to step away
      if (this.distance(this.pos(g), this.pos(this.pak)) < TUNING.touch) this.grace = TUNING.grace;
    }
    if (g.state === 'home') { if ((g.timer -= dt) > 0) return; g.state = 'leaving'; this.leave(g); }
    this.advance(g, TUNING.ghostSpeed * this.rules.pace * dt, () => {
      if (g.state === 'leaving' && g.r > 7) { this.leave(g); return; }
      g.state = 'out';
      [g.dx, g.dy] = this.choose(g);
    });
  }

  private leave(g: Ghost) { [g.dx, g.dy] = g.c !== g.base ? [Math.sign(g.base - g.c), 0] : DIRS.up; }

  private choose(g: Ghost): Dir {
    const open = ALL.filter(d => this.at(g.c + d[0], g.r + d[1]) === '.');
    const ahead = open.filter(d => d[0] !== -g.dx || d[1] !== -g.dy);
    const options = ahead.length ? ahead : open;
    const goal = this.rng() < this.rules.blunder ? null : this.target(g);
    if (!goal) return this.pick(options);
    const away = (d: Dir) => Math.hypot(g.c + d[0] - goal[0], g.r + d[1] - goal[1]);
    return options.reduce((best, d) => (away(d) < away(best) ? d : best));
  }

  /** Where a ghost is heading; null means it wanders. */
  private target(g: Ghost): [number, number] | null {
    if (this.power === 'invisible') return null;
    const { pak } = this;
    // Resting spots: the four corners, then the middle of the top and bottom rows
    const corner: [number, number] = g.id < 4 ? [g.id % 2 ? 1 : this.W - 2, g.id < 2 ? 1 : this.H - 2] : [Math.floor(this.W / 2), g.id === 4 ? 1 : this.H - 2];
    if (this.clock % (TUNING.scatter + TUNING.chase) < TUNING.scatter) return corner;
    if (!this.hunting(g)) return null;
    switch (g.id) {
      case 0: return [pak.c, pak.r]; // Rage: straight at Pak
      case 1: return [pak.c + this.facing[0] * 4, pak.r + this.facing[1] * 4]; // Sly: cuts Pak off
      case 2: return this.rng() < 0.5 ? null : [pak.c, pak.r]; // Jinx: unpredictable
      case 4: { // Vex: pincer, comes from the side opposite to Rage
        const rage = this.ghosts[0];
        return [2 * pak.c - rage.c, 2 * pak.r - rage.r];
      }
      case 5: { // Byte: guards the power-up closest to Pak
        const far = (s: Slot) => Math.hypot(s.c - pak.c, s.r - pak.r), ready = this.slots.filter(s => s.refill <= 0);
        const s = ready.length ? ready.reduce((a, b) => (far(b) < far(a) ? b : a)) : pak;
        return Math.hypot(g.c - pak.c, g.r - pak.r) < 6 ? [pak.c, pak.r] : [s.c, s.r];
      }
      default: return Math.hypot(g.c - pak.c, g.r - pak.r) > 6 ? [pak.c, pak.r] : corner; // Coy: backs away up close
    }
  }

  /** Only the ghosts closest to Pak are after him. */
  private hunting(g: Ghost) {
    const pak = this.pos(this.pak), far = (o: Ghost) => this.distance(this.pos(o), pak), mine = far(g);
    return this.ghosts.filter(o => o !== g && o.state === 'out' && far(o) < mine).length < this.rules.hunters;
  }

  private moveBolt(dt: number) {
    // Small sub-steps so a fast bolt never jumps over a ghost or a wall
    const steps = Math.ceil(this.rules.boltSpeed * dt / 0.2), step = this.rules.boltSpeed * dt / steps;
    for (let i = 0; i < steps && this.bolt; i++) {
      const b = this.bolt;
      b.x += b.dx * step;
      b.y += b.dy * step;
      const g = this.ghosts.find(g => g.state !== 'dead' && this.at(g.c, g.r) === '.' && Math.hypot(this.pos(g).x - b.x, this.pos(g).y - b.y) < 0.65);
      if (g) { this.bolt = null; this.hit(g); return; }
      const c = Math.round(b.x + b.dx * 0.3), r = Math.round(b.y + b.dy * 0.3);
      if (c < 0 || c >= this.W || this.at(c, r) !== '.') { this.bolt = null; this.events.push({ type: 'boltWall', x: b.x, y: b.y }); }
    }
  }

  /** One bite per freeze: a suited ghost only loses its suit, and can be finished off later. */
  private bite(g: Ghost) {
    if (g.bitten) return;
    g.bitten = true;
    this.hit(g, true);
  }

  private hit(g: Ghost, eaten = false) {
    if (--g.hp > 0) { g.stun = TUNING.stun; this.events.push({ type: 'strip', ghost: g.id, ...this.pos(g) }); return; }
    g.state = 'dead';
    g.stun = 0;
    g.timer = TUNING.respawn;
    // 200, 400, 800 then 1600 within one freeze; always 200 with the laser
    const points = eaten ? TUNING.kill * 2 ** Math.min(this.meals++, 3) : TUNING.kill;
    this.addScore(points);
    this.events.push({ type: 'kill', ghost: g.id, eaten, points, ...this.pos(g) });
  }
}
