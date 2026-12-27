import * as THREE from 'three';
import { GHOSTS, makeGhost, makePak, type GhostModel, type Mood } from './characters.ts';
import type { Track } from '../audio.ts';
import { DUEL, MOVIE_BEAT, MOVIE_START, VICTORY_BEAT } from '../music.ts';
import { disposeTree, haloMaterial } from './fx.ts';

export type Cue = 'grumble' | 'arrive' | 'suit' | 'finale' | 'zap' | 'chains';
/** `who` is a ghost index; a line without it is a big title. */
interface Line { from: number; to: number; text: string; who?: number; note?: string }

export abstract class Cutscene {
  readonly root = new THREE.Group();
  abstract readonly duration: number;
  abstract readonly music: Track;
  abstract readonly lines: Line[];
  protected abstract readonly cues: [number, Cue][];
  readonly background: string = '#0b0716';
  /** World size that must stay visible, and camera centre. */
  view = { w: 17.5, h: 9.5, x: 0, y: 0.3 };
  shake = 0;
  time = 0;

  /** Moves the scene on and returns the sound cues reached on the way. */
  advance(dt: number) {
    const before = this.time;
    this.time += dt;
    this.shake *= Math.exp(-dt * 7);
    this.pose(this.time, dt);
    return this.cues.filter(([t]) => t >= before && t < this.time).map(([, c]) => c);
  }
  get line() { return this.lines.find(l => this.time >= l.from && this.time < l.to); }
  dispose() { disposeTree(this.root); }
  protected abstract pose(t: number, dt: number): void;
}

const ease = (t: number, from: number, to: number) => THREE.MathUtils.smoothstep(t, from, to);
/** Overshoots a little before settling on 1. */
const pop = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2);
const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, emissive = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: emissive }));
  m.position.set(x, y, z);
  m.receiveShadow = true;
  return m;
};

/** Between levels 5 and 6: beaten, furious, the ghosts suit up. */
export class SuitUpScene extends Cutscene {
  readonly duration = 10;
  readonly music = 'suitUp';
  readonly lines: Line[] = [
    { from: 0.2, to: 2.7, who: 0, text: 'Five levels lost to a walking mouth?!' },
    { from: 2.7, to: 4.8, who: 4, text: 'Then let us fight power with power.' },
    { from: 4.8, to: 7.5, who: 0, text: 'SUIT UP!' },
    { from: 7.6, to: 10, text: 'SUPER GHOSTS', note: 'Two laser shots to take one down!' },
  ];
  protected readonly cues: [number, Cue][];
  // Left to right; Vex and Byte are the newcomers on the sides
  private order = [4, 1, 0, 2, 3, 5];
  private cast: { m: GhostModel; id: number; x: number; suitAt: number; door: THREE.Mesh; glow: THREE.Mesh; flash: THREE.Mesh }[];
  private steam: { o: THREE.Mesh; delay: number; side: number }[] = [];
  private lightning: THREE.Mesh;

  constructor() {
    super();
    this.root.add(box(40, 80, 0.2, '#251546', 0, 2, -2.4), box(40, 40, 1, '#120a26', 0, -22.4, -1.2), box(40, 0.1, 1.1, '#ff4a86', 0, -2.4, -1.15, 1));
    this.cast = this.order.map((id, i) => {
      const x = (i - 2.5) * 2.75, { color } = GHOSTS[id], m = makeGhost(id, true);
      m.root.scale.setScalar(1.75);
      m.suit.visible = false;
      // One locker each: neon frame, lit interior, sliding door
      const inside = box(1.9, 3.7, 0.1, color, x, -0.5, -2.2, 0.55), door = box(1.92, 3.72, 0.16, '#3a2766', x, -0.5, -1.95);
      const slot = box(0.9, 0.08, 0.2, color, 0, 1.3, 0, 1), handle = box(0.1, 0.5, 0.24, '#c9b8ff', 0.7, 0, 0);
      door.add(slot, handle);
      for (const s of [-1, 1]) this.root.add(box(0.1, 3.9, 0.5, '#6a48b8', x + s * 1.02, -0.5, -2));
      const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 6.4), haloMaterial(color, 0)), flash = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), haloMaterial('#ffffff', 0));
      glow.position.set(x, -0.5, -1.5);
      flash.position.set(x, -0.5, 1.6);
      this.root.add(inside, door, glow, flash, m.root);
      return { m, id, x, suitAt: 5.1 + i * MOVIE_BEAT, door, glow, flash };
    });
    // Rage's crown of steam
    for (let i = 0; i < 10; i++) {
      const o = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffd9e2', transparent: true, depthWrite: false }));
      this.root.add(o);
      this.steam.push({ o, delay: i * 0.13, side: i % 2 ? 1 : -1 });
    }
    this.lightning = new THREE.Mesh(new THREE.PlaneGeometry(40, 80), new THREE.MeshBasicMaterial({ color: '#ffb6d2', transparent: true, opacity: 0, depthWrite: false }));
    this.lightning.position.z = -1.3;
    this.root.add(this.lightning);
    this.cues = [[0.3, 'grumble'], [1.4, 'grumble'], [2.8, 'arrive'], ...this.cast.map(c => [c.suitAt, 'suit'] as [number, Cue]), [7.6, 'finale']];
    this.pose(0, 0);
  }

  protected pose(t: number, dt: number) {
    const hero = ease(t, 7.5, 7.9);
    for (const c of this.cast) {
      const { m, id, x } = c, newcomer = id >= 4, enter = newcomer ? pop((t - 2.7) / 0.7) : 1, since = t - c.suitAt, suited = since >= 0;
      const anger = id === 0 ? ease(t, 0.2, 1) * (1 - ease(t, 2.6, 3)) + ease(t, 4.7, 4.9) * (1 - ease(t, 5.2, 5.5)) : 0;
      const jump = suited ? Math.max(0, Math.sin(Math.min(1, since / 0.45) * Math.PI)) * 0.9 : 0;
      // Beaten ghosts sag until they get their suit
      const sag = newcomer || suited ? 0 : 0.35 * (1 - ease(t, 4.6, 5));
      m.root.position.set(x + (1 - enter) * Math.sign(x) * 7, -0.75 - sag + jump + (id === 0 ? hero * 0.35 : 0), 0.4 + (id === 0 ? hero * 0.8 : 0));
      m.root.scale.setScalar(1.75 * (id === 0 ? 1 + hero * 0.22 + anger * 0.08 : 1));
      m.root.rotation.z = suited || newcomer ? 0 : Math.sin(t * 1.6 + id * 2) * 0.1;
      m.root.rotation.y = suited ? Math.PI * 2 * ease(since, 0, 0.45) : 0;
      m.suit.visible = suited;
      m.suit.scale.setScalar(Math.max(0.01, pop(since / 0.3)));
      m.look(t < 2.7 && id !== 0 ? Math.sign(-x) * 0.9 : t < 4.8 && t > 2.7 ? (id === 4 ? 0.9 : -0.9) : 0, sag ? -0.7 : 0);
      m.animate(t + id * 2, anger);
      c.door.position.y = -0.5 + 3.75 * ease(t, c.suitAt - 0.35, c.suitAt - 0.05);
      (c.glow.material as THREE.MeshBasicMaterial).opacity = suited ? 0.55 : 0;
      (c.flash.material as THREE.MeshBasicMaterial).opacity = suited ? Math.max(0, 1 - since / 0.4) : 0;
      if (suited && since < dt) this.shake = 0.25;
    }
    const fuming = ease(t, 0.3, 0.8) * (1 - ease(t, 2.5, 2.9)), rage = this.cast[2];
    for (const { o, delay, side } of this.steam) {
      const k = (t * 0.9 + delay * 7) % 1;
      o.position.set(rage.x + side * (0.55 + k * 1.1), 0.1 + k * 1.3, 1);
      o.scale.setScalar(0.4 + k * 1.2);
      (o.material as THREE.MeshBasicMaterial).opacity = fuming * (1 - k) * 0.75;
    }
    if (t >= 7.6 && t - dt < 7.6) this.shake = 0.5;
    const flicker = Math.max(0, 1 - Math.abs(t - 7.65) * 6) + Math.max(0, 1 - Math.abs(t - 8.1) * 8) * 0.6;
    (this.lightning.material as THREE.MeshBasicMaterial).opacity = Math.min(0.8, flicker);
    // Close on Rage, wide for the newcomers, then a slow push on the line-up
    const close = 1 - ease(t, 2.4, 3.1);
    this.view = { w: 17.5 - close * 5.5 - ease(t, 7.6, 10) * 0.9, h: 9.5 - close * 2.4, x: -1.375 * close, y: 0.3 - close * 0.3 };
  }
}

// The victory is cut to its music
const beat = (n: number) => MOVIE_START + n * VICTORY_BEAT;
const SHOTS = Array.from({ length: 6 }, (_, i) => beat(DUEL.shots + i));
const PARTY_AT = beat(DUEL.party);
const FLIGHT = 0.16; // seconds a bolt takes to reach its ghost

/** After level 10: a last duel, the suits fly off, and Pak celebrates among the chained ghosts. */
export class VictoryScene extends Cutscene {
  readonly duration = 10.5;
  readonly music = 'victory';
  readonly lines: Line[] = [
    { from: 0.2, to: 2.2, who: 0, text: 'Six super ghosts. One tiny mouth. Ha!' },
    { from: beat(DUEL.plea) + 0.1, to: beat(DUEL.chains), who: 0, text: 'Wait... can we talk about this?' },
    { from: PARTY_AT + 0.1, to: 10.5, text: 'YOU WIN!', note: 'The super ghosts are out of power.' },
  ];
  protected readonly cues: [number, Cue][] = [[0.3, 'grumble'], ...SHOTS.map(t => [t, 'zap'] as [number, Cue]), [beat(DUEL.chains), 'chains']];
  readonly background = '#0b1230';
  private pak = makePak();
  // From the first in the line of fire to Rage, at the back
  private cast = [2, 3, 1, 5, 4, 0].map((id, i) => {
    const boss = id === 0, m = makeGhost(id, true), size = boss ? 1.75 : 1.35, flash = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), haloMaterial('#ffffff', 0));
    m.root.scale.setScalar(size);
    this.root.add(m.root, flash);
    return { id, m, size, flash, x: boss ? 6.9 : -2.3 + i * 1.7, y: boss ? -1 : -1.3, hitAt: SHOTS[i], mood: 'normal' as Mood };
  });
  private sparks: { o: THREE.Mesh; ghost: number; angle: number; speed: number }[] = [];
  private bolt = new THREE.Group();
  private arena = new THREE.Group();
  private stage = new THREE.Group();
  private flash = new THREE.Mesh(new THREE.PlaneGeometry(60, 80), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0, depthWrite: false }));
  private confetti: { o: THREE.Mesh; x: number; speed: number; phase: number }[] = [];

  constructor() {
    super();
    this.arena.add(box(60, 80, 0.2, '#3a0f33', 0, 2, -2.4), box(60, 40, 1, '#16081f', 0, -22.4, -1.2), box(60, 0.1, 1.1, '#ff3b4e', 0, -2.4, -1.15, 1));
    for (let i = 0; i < 7; i++) this.arena.add(box(0.5, 12, 0.3, '#571a49', (i - 3) * 3.2, 2, -2.2));
    this.stage.add(box(60, 80, 0.2, '#1a2a6b', 0, 2, -2.4), box(60, 40, 1, '#0c1438', 0, -22.4, -1.2), box(60, 0.1, 1.1, '#ffc93c', 0, -2.4, -1.15, 1));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), haloMaterial('#ffb84d', 0.6)), beam = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.6), haloMaterial('#ff2038', 0.9));
    glow.position.set(0, -0.3, -1.6);
    this.stage.add(glow);
    this.bolt.add(box(1.5, 0.14, 0.14, '#ff8a94', 0, 0, 0, 1), beam);
    this.flash.position.z = 5;
    this.root.add(this.arena, this.stage, this.pak.root, this.bolt, this.flash);
    const dot = new THREE.SphereGeometry(0.1, 6, 5);
    this.cast.forEach(({ id }, ghost) => {
      const mats = [GHOSTS[id].color, '#ffe27a'].map(color => new THREE.MeshBasicMaterial({ color }));
      for (let k = 0; k < 10; k++) {
        const o = new THREE.Mesh(dot, mats[k % 2]);
        this.sparks.push({ o, ghost, angle: k * 0.628 + ghost, speed: 3 + (k * 1.7) % 3 });
        this.root.add(o);
      }
    });
    const shape = new THREE.PlaneGeometry(0.22, 0.13);
    for (let i = 0; i < 90; i++) {
      const o = new THREE.Mesh(shape, new THREE.MeshBasicMaterial({ color: ['#ffc93c', '#ff4f6d', '#1fc7c1', '#a879ff'][i % 4], side: THREE.DoubleSide }));
      this.confetti.push({ o, x: ((i * 0.618034) % 1) * 22 - 11, speed: 1.6 + (i * 0.37) % 1.4, phase: (i * 4.973) % 12 });
      this.stage.add(o);
    }
    this.pak.power('laser');
    this.pose(0, 0);
  }

  protected pose(t: number, dt: number) {
    const party = t >= PARTY_AT, reached = (at: number) => t >= at && t - dt < at;
    this.arena.visible = !party;
    this.stage.visible = party;
    if (reached(PARTY_AT)) { this.pak.power(null); this.shake = 0.4; }
    if (reached(beat(DUEL.chains))) this.shake = 0.35;
    if (SHOTS.some(reached)) this.shake = 0.22;
    (this.flash.material as THREE.MeshBasicMaterial).opacity = party ? Math.max(0, 1 - (t - PARTY_AT) / 0.5) : 0;
    if (party) this.celebrate(t); else this.fight(t);
    this.cast.forEach((c, i) => this.dress(c, i, t));
    for (const { o, ghost, angle, speed } of this.sparks) {
      const c = this.cast[ghost], a = t - c.hitAt;
      o.visible = !party && a > 0 && a < 0.6;
      o.position.set(c.x + Math.cos(angle) * speed * a, c.y + 0.2 + Math.sin(angle) * speed * a + a * 2 - a * a * 6, 1.8);
      o.scale.setScalar(Math.max(0.01, 1 - a / 0.6));
    }
  }

  /** Suit, chains and flash of one ghost, wherever it stands. */
  private dress(c: VictoryScene['cast'][number], i: number, t: number) {
    const { m, flash } = c, a = t - c.hitAt, mood: Mood = t >= beat(DUEL.chains) ? 'frozen' : a >= 0 ? 'dazed' : 'normal';
    if (mood !== c.mood) { c.mood = mood; m.mood(mood); }
    if (mood === 'dazed') m.spinStars(t + i);
    m.suit.visible = a < 0.9 && t < PARTY_AT;
    const k = Math.max(0, a);
    m.suit.position.set(k * 1.6, k * 5 - k * k * 5.5, k ? 1 : 0);
    m.suit.rotation.set(k * 5, 0, -k * 7);
    m.suit.scale.setScalar((1 + Math.min(k, 0.2) * 2) * Math.min(1, Math.max(0.01, (0.9 - k) / 0.3)));
    flash.position.set(c.x, c.y + 0.2, 1.7);
    (flash.material as THREE.MeshBasicMaterial).opacity = a >= 0 && a < 0.3 ? 1 - a / 0.3 : 0;
  }

  private fight(t: number) {
    const pulse = Math.abs(Math.sin((t - MOVIE_START) / VICTORY_BEAT * Math.PI)), next = SHOTS.findIndex(at => t < at), last = SHOTS.findLast(at => t >= at - FLIGHT);
    const recoil = last === undefined ? 0 : Math.max(0, 1 - (t - last + FLIGHT) / 0.2);
    // Pak rolls in, then stands his ground
    const arrive = ease(t, 0, 0.9), px = -10 + arrive * 4 - recoil * 0.35;
    this.pak.root.position.set(px, -1.25, 1);
    this.pak.root.scale.setScalar(2.1);
    this.pak.face(1, 0);
    this.pak.animate(t, arrive < 1 ? t * 12 : 0.25 + recoil * 1.2);
    for (const { id, m, x, y, hitAt } of this.cast) {
      const hit = t >= hitAt, a = Math.max(0, t - hitAt), chained = t >= beat(DUEL.chains);
      // The suited ones bounce to the beat; the others are knocked back, then tremble
      m.root.position.set(x + (hit ? Math.sin(Math.min(1, a / 0.35) * Math.PI) * 0.35 : 0), y + (hit ? 0 : pulse * 0.22), 0.4);
      m.root.rotation.z = hit ? -Math.sin(Math.min(1, a / 0.35) * Math.PI) * 0.35 : 0;
      m.look(id === 0 && t > beat(DUEL.plea + 2) && t < beat(DUEL.plea + 3.5) ? 0.9 : -0.9, 0);
      m.animate(chained ? id : t + id * 2, hit && !chained && t > beat(DUEL.plea) ? 0.7 : 0);
    }
    const at = SHOTS[next], k = next < 0 ? 0 : (t - at + FLIGHT) / FLIGHT;
    this.bolt.visible = k > 0;
    if (k > 0) this.bolt.position.set(THREE.MathUtils.lerp(-4.6, this.cast[next].x - 0.6, k), -1.1, 1.4);
    // Wide for the shoot-out, close on Rage for his plea
    const close = ease(t, beat(DUEL.plea) - 0.1, beat(DUEL.plea) + 0.4);
    this.view = { w: 17.8 - close * 8, h: 9.5 - close * 3.2, x: close * 4.6, y: 0.3 - close * 0.4 };
  }

  private celebrate(t: number) {
    const beats = (t - PARTY_AT) / VICTORY_BEAT, hop = Math.abs(Math.sin(beats * Math.PI));
    this.bolt.visible = false;
    this.pak.root.position.set(0, -1.2 + hop * 1.1, 1);
    this.pak.root.scale.set(2.6 * (1.06 - hop * 0.06), 2.6 * (0.92 + hop * 0.08), 2.6);
    this.pak.face(Math.floor(beats / 4) % 2 ? -1 : 1, 0);
    this.pak.animate(t, beats * Math.PI);
    // Even in chains, the ghosts cannot help bobbing along
    this.cast.forEach(({ m, id }, i) => {
      const side = i < 3 ? -1 : 1;
      m.root.scale.setScalar(1.35);
      m.root.position.set(side * (3 + (i % 3) * 2.1), -1.3 + Math.abs(Math.sin(beats * Math.PI / 2 + i)) * 0.18, 0.2);
      m.root.rotation.z = Math.sin(beats * Math.PI / 2 + i) * 0.12;
      m.look(-side * 0.9, 0.5);
      m.animate(t + i * 2, id === 0 ? 0.8 : 0);
    });
    for (const { o, x, speed, phase } of this.confetti) {
      o.position.set(x + Math.sin(t * 2 + phase) * 0.4, 6.5 - ((t * speed + phase) % 12), 1.8);
      o.rotation.set(t * 4 + phase, t * 3 + phase, phase);
    }
    this.view = { w: 17.5, h: 9.5, x: 0, y: 0.3 };
  }
}
