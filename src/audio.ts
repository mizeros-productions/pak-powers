// Original sounds, synthesised on the fly: no audio files. The music is in music.ts.
import { BATTLE, Band, CINEMA, CLASSIC, MOVIE_START, TRIUMPH, type Tune } from './music.ts';
import { recall, remember } from './storage.ts';

type Wave = OscillatorType;
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export type Track = 'classic' | 'battle' | 'suitUp' | 'victory';
const TUNES: Record<Track, Tune> = { classic: CLASSIC, battle: BATTLE, suitUp: CINEMA, victory: TRIUMPH };

export class Sound {
  muted = recall('pak-muted') === '1';
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private band!: Band;
  private track: Track | null = null;
  private film = false;
  private bus: GainNode | null = null;
  private step = 0;
  /** When the first note of the tune is, or was, due. */
  private origin = 0;
  private waka = false;

  /** Browsers only allow sound after a key press or a tap. */
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(ctx.destination);
    this.band = new Band(ctx);
    setInterval(() => { if (!this.film) this.schedule(); }, 40);
  }

  toggleMute() {
    this.muted = !this.muted;
    remember('pak-muted', this.muted ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
  }

  /** Called on every frame. `movieTime` keeps a cutscene's score in step with the picture. */
  setMusic(track: Track | null, movieTime?: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (track !== this.track) {
      this.bus?.gain.setTargetAtTime(0, now, 0.04); // long notes must not hang over what follows
      this.bus = null;
      this.track = track;
      this.film = movieTime !== undefined;
      this.step = 0;
      this.origin = now + 0.05;
      if (track) { this.bus = this.ctx.createGain(); this.bus.gain.value = this.film ? 0.42 : 0.32; this.bus.connect(this.master); }
    }
    if (!track || movieTime === undefined) return;
    const origin = now - movieTime + MOVIE_START;
    if (!this.step || Math.abs(origin - this.origin) > 0.05) this.origin = origin;
    this.schedule();
  }

  dot() { this.waka = !this.waka; this.tone('triangle', this.waka ? 380 : 520, this.waka ? 560 : 340, 0.07, 0.3); }
  shoot() { this.tone('sawtooth', 1500, 180, 0.2, 0.22); this.tone('square', 2200, 300, 0.12, 0.08); }
  boltWall() { this.hiss(0.09, 2600, 0.2); }
  kill() { this.hiss(0.25, 1200, 0.35); [76, 81, 88].forEach((n, i) => this.tone('square', hz(n), hz(n), 0.09, 0.16, i * 0.06)); }
  eat() { this.tone('square', 240, 90, 0.08, 0.25); this.tone('square', 420, 1300, 0.2, 0.18, 0.08); [2600, 3300].forEach((f, i) => this.tone('triangle', f, f * 0.96, 0.1, 0.14, i * 0.04)); }
  strip() { this.hiss(0.18, 3400, 0.3); this.tone('square', 320, 120, 0.16, 0.18); }
  fruit() { [72, 76, 79, 84].forEach((n, i) => this.tone('triangle', hz(n), hz(n), 0.09, 0.35, i * 0.055)); }
  power() { [57, 64, 69, 76].forEach((n, i) => this.tone('sawtooth', hz(n), hz(n + 1), 0.12, 0.16, i * 0.045)); }
  powerEnd() { this.tone('triangle', 520, 220, 0.22, 0.25); }
  chainBreak() { [2100, 2900, 1700, 3400, 2500].forEach((f, i) => this.tone('triangle', f, f * 0.96, 0.13, 0.17, i * 0.035)); this.hiss(0.2, 4200, 0.3); }
  extraLife() { [76, 79, 88, 84, 86, 91].forEach((n, i) => this.tone('square', hz(n), hz(n), 0.1, 0.15, i * 0.08)); }
  ready() { [57, 60, 64, 69, 64, 69, 76].forEach((n, i) => this.tone('square', hz(n), hz(n), 0.13, 0.15, i * 0.13)); }
  death() { for (let i = 0; i < 8; i++) this.tone('sawtooth', 620 - i * 62, 420 - i * 45, 0.13, 0.2, i * 0.12); }
  clear() { [69, 72, 76, 81, 76, 81, 84, 88].forEach((n, i) => this.tone('square', hz(n), hz(n), 0.15, 0.16, i * 0.11)); }

  grumble() { for (let i = 0; i < 5; i++) this.tone('sawtooth', 95 + (i % 2) * 22, 70, 0.13, 0.3, i * 0.12); }
  arrive() { this.tone('triangle', 180, 720, 0.45, 0.35); this.hiss(0.4, 900, 0.25); }
  suit(n: number) { this.hiss(0.16, 3000, 0.35); this.tone('square', hz(52 + n * 3), hz(52 + n * 3), 0.16, 0.2); this.tone('sawtooth', hz(64 + n * 3), hz(64 + n * 3), 0.2, 0.14, 0.04); }
  finale() { this.hiss(0.5, 500, 0.6); for (const n of [40, 52, 59, 64, 67, 71]) this.tone('sawtooth', hz(n), hz(n), 1.5, 0.13); }
  zap() { this.shoot(); this.strip(); }
  chains() { this.chainBreak(); this.tone('square', 140, 60, 0.25, 0.3); }

  private tone(type: Wave, from: number, to: number, length: number, volume: number, delay = 0) {
    if (this.ctx) this.band.tone(this.master, type, from, length, volume, this.ctx.currentTime + delay, { to });
  }

  private hiss(length: number, cutoff: number, volume: number) {
    if (this.ctx) this.band.hiss(this.master, length, cutoff, volume, this.ctx.currentTime);
  }

  private schedule() {
    if (!this.ctx || !this.track || !this.bus) return;
    const tune = TUNES[this.track], now = this.ctx.currentTime;
    // The tab was asleep: carry on from here rather than catching up all at once
    if (!this.film && this.origin + this.step * tune.step < now - 0.02) this.origin = now + 0.02 - this.step * tune.step;
    for (let t; (t = this.origin + this.step * tune.step) < now + 0.14; this.step++) if (t > now - 0.05) tune.play(this.band, this.bus, this.step, Math.max(t, now));
  }
}
