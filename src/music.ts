// The instruments and the scores. Everything takes an explicit time, so it also renders offline.
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

interface Shape { attack?: number; cutoff?: number; to?: number; detune?: number }

export class Band {
  readonly ctx: BaseAudioContext;
  private noise: AudioBuffer;

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  tone(out: AudioNode, type: OscillatorType, from: number, length: number, volume: number, t: number, { attack = 0, cutoff, to = from, detune = 0 }: Shape = {}) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    let last: AudioNode = osc;
    if (cutoff) {
      const f = this.ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, t);
      f.frequency.exponentialRampToValueAtTime(cutoff * 0.35, t + length);
      last = last.connect(f);
    }
    last.connect(this.envelope(volume, length, t, attack)).connect(out);
    osc.start(t);
    osc.stop(t + length);
  }

  hiss(out: AudioNode, length: number, cutoff: number, volume: number, t: number, attack = 0) {
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter();
    src.buffer = this.noise;
    src.loop = true;
    f.type = 'bandpass';
    f.frequency.value = cutoff;
    src.connect(f).connect(this.envelope(volume, length, t, attack)).connect(out);
    src.start(t);
    src.stop(t + length);
  }

  kick(out: AudioNode, volume: number, t: number) { this.tone(out, 'sine', 150, 0.16, volume, t, { to: 42 }); }
  snare(out: AudioNode, volume: number, t: number) { this.hiss(out, 0.13, 1900, volume, t); this.tone(out, 'triangle', 210, 0.08, volume * 0.6, t, { to: 120 }); }
  /** Two slightly detuned saws: the voice of the super ghosts. */
  brass(out: AudioNode, midi: number, length: number, volume: number, t: number) {
    for (const detune of [-7, 7]) this.tone(out, 'sawtooth', hz(midi), length, volume / 2, t, { detune, cutoff: 3200, attack: 0.012 });
  }
  chord(out: AudioNode, notes: number[], length: number, volume: number, t: number, attack = 0.01) {
    for (const n of notes) this.tone(out, 'sawtooth', hz(n), length, volume, t, { cutoff: 1500, attack });
  }

  private envelope(volume: number, length: number, t: number, attack: number) {
    const g = this.ctx.createGain();
    if (attack) { g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(volume, t + attack); } else g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    return g;
  }
}

/** A tune is played one sixteenth note at a time. */
export interface Tune { step: number; play(band: Band, out: AudioNode, step: number, t: number): void }

// ---- Levels 1 to 5: four cheerful bars in A minor (0 = rest) ----
const BASS = [[45, 45, 57, 45], [41, 41, 53, 41], [48, 48, 60, 48], [43, 43, 55, 47]];
const LEAD = [
  [69, 0, 72, 76, 0, 74, 72, 0, 69, 0, 72, 0, 76, 0, 79, 0],
  [77, 0, 76, 72, 0, 69, 72, 0, 77, 0, 81, 0, 79, 77, 76, 0],
  [76, 0, 72, 76, 0, 79, 76, 0, 84, 0, 83, 0, 79, 0, 76, 0],
  [74, 0, 71, 74, 0, 79, 78, 0, 79, 0, 83, 0, 80, 0, 76, 0],
];
export const CLASSIC: Tune = {
  step: 60 / 138 / 4,
  play(band, out, step, t) {
    const bar = Math.floor(step / 16) % 4, s = step % 16, note = LEAD[bar][s];
    if (s % 2 === 0) band.tone(out, 'triangle', hz(BASS[bar][(s / 2) % 4]), this.step * 1.8, 0.6, t);
    if (note) band.tone(out, 'square', hz(note), this.step * 1.6, 0.16, t);
    if (s % 4 === 2) band.hiss(out, 0.04, 7000, 0.35, t);
    if (s % 8 === 4) band.hiss(out, 0.1, 1800, 0.45, t);
  },
};

// ---- Levels 6 to 10: the super ghosts' electro battle theme, sixteen bars in E minor ----
type Phrase = [at: number, midi: number, length: number][];
interface Bar { root: number; third: 3 | 4; lead: Phrase }
const HUNT: Bar[] = [
  { root: 40, third: 3, lead: [[0, 76, 3], [3, 79, 3], [6, 83, 4], [10, 82, 2], [12, 83, 4]] },
  { root: 36, third: 4, lead: [[0, 84, 3], [3, 83, 3], [6, 79, 6], [12, 76, 4]] },
  { root: 45, third: 3, lead: [[0, 81, 3], [3, 84, 3], [6, 88, 4], [10, 87, 2], [12, 88, 4]] },
  { root: 35, third: 4, lead: [[0, 87, 6], [6, 83, 6], [12, 78, 2], [14, 75, 2]] },
];
const STALK: Bar[] = [
  { root: 40, third: 3, lead: [[0, 71, 12], [12, 69, 4]] },
  { root: 43, third: 4, lead: [[0, 67, 8], [8, 74, 8]] },
  { root: 41, third: 4, lead: [[0, 72, 12], [12, 69, 4]] },
  { root: 35, third: 4, lead: [[0, 71, 8], [8, 75, 4], [12, 78, 4]] },
];
const DRIVE = [0, null, 0, 0, 12, null, 0, 0, 0, null, 0, 0, 12, null, 7, 12];
export const BATTLE: Tune = {
  step: 60 / 132 / 4,
  play(band, out, step, t) {
    const at = step % 256, part = Math.floor(at / 64), s = at % 16, stalk = part >= 2;
    const { root, third, lead } = (stalk ? STALK : HUNT)[Math.floor(at / 16) % 4], drive = DRIVE[s];
    if (drive !== null) band.tone(out, 'sawtooth', hz(root + drive), this.step * 1.3, 0.42, t, { cutoff: 900 });
    for (const [when, midi, length] of lead) if (when === s) band.brass(out, midi, this.step * length * 1.25, 0.24, t);
    // The arpeggio joins in on the second part, then carries the quieter third and fourth
    if (part > 0) band.tone(out, 'square', hz(root + 24 + [0, third, 7, 12, 7, third][at % 6]), this.step * 1.1, stalk ? 0.085 : 0.05, t, { cutoff: 2600 });
    if (stalk && s === 0) band.chord(out, [root + 12, root + 12 + third, root + 19], this.step * 16, 0.07, t, 0.12);
    // Heavy half-time drums while stalking, four on the floor while hunting; a roll brings the loop round
    if (stalk ? s === 0 || s === 6 || s === 10 : s % 4 === 0) band.kick(out, 0.8, t);
    if (stalk ? s === 8 : s % 8 === 4) band.snare(out, 0.5, t);
    if (at >= 248) band.snare(out, 0.15 + (at - 248) * 0.05, t);
    if (s % 2 === 0) band.hiss(out, 0.035, 8000, s % 4 === 2 ? 0.34 : 0.14, t);
  },
};

// ---- The cutscenes: scored beat by beat, starting MOVIE_START seconds into the film ----
export const MOVIE_START = 0.1;
type Score = (band: Band, out: AudioNode, t: number) => void;
function sheet() {
  const steps = new Map<number, Score[]>();
  return {
    on(beat: number, play: Score) { const s = Math.round(beat * 4); steps.set(s, [...(steps.get(s) ?? []), play]); },
    play(band: Band, out: AudioNode, step: number, t: number) { for (const play of steps.get(step) ?? []) play(band, out, t); },
  };
}

// ---- The ghosts suit up: 28 beats cut to the picture, seven for each of its four moments ----
/** Seconds: one ghost suits up on each beat, and the title falls on the 21st. */
export const MOVIE_BEAT = 2.5 / 7;
const movie = sheet(), { on } = movie;
const B = MOVIE_BEAT;
// 0: beaten ghosts, sulking on tiptoe
[40, 47, 40, 46, 40, 45, 42].forEach((n, i) => {
  on(i, (b, o, t) => b.tone(o, 'triangle', hz(n), B * 0.7, 0.9, t));
  on(i + 0.5, (b, o, t) => { for (const c of [64, 67]) b.tone(o, 'square', hz(c - (i === 6 ? 1 : 0)), B * 0.22, 0.07, t, { cutoff: 1800 }); });
});
([[3, 59, 1], [4, 58, 1], [5, 57, 2]] as const).forEach(([at, n, l]) => on(at, (b, o, t) => b.tone(o, 'sawtooth', hz(n), B * l, 0.3, t, { to: hz(n - 1), cutoff: 1100, attack: 0.03 })));
// 7: the newcomers walk in, to the first notes of the battle theme
for (let i = 0; i < 14; i++) on(7 + i / 2, (b, o, t) => {
  const root = i < 8 ? 40 : 36;
  b.tone(o, 'sawtooth', hz(root + (i % 2) * 12), B * 0.45, 0.4, t, { cutoff: 700 });
  b.hiss(o, 0.035, 8000, 0.12 + i * 0.015, t);
});
on(7, (b, o, t) => { b.kick(o, 0.8, t); b.chord(o, [52, 59, 64], B * 4, 0.09, t, 0.3); });
on(11, (b, o, t) => { b.kick(o, 0.8, t); b.chord(o, [48, 55, 64], B * 3, 0.1, t, 0.2); });
([[7, 64, 0.75], [7.75, 67, 0.75], [8.5, 71, 1], [9.5, 70, 0.5], [10, 71, 1], [11, 72, 1], [12, 76, 2]] as const).forEach(([at, n, l]) => on(at, (b, o, t) => b.brass(o, n, B * l * 1.2, 0.26, t)));
for (let i = 0; i < 8; i++) on(12 + i / 4, (b, o, t) => b.snare(o, 0.1 + i * 0.05, t));
// 14: SUIT UP! One stab per costume, climbing towards the title
for (let i = 0; i < 6; i++) {
  on(14 + i, (b, o, t) => { b.kick(o, 0.95, t); b.chord(o, [52, 58, 61, 64].map(n => n + i * 3 - 12 * Math.floor(i / 4)), B * 0.8, 0.11, t); });
  on(14.5 + i, (b, o, t) => b.snare(o, 0.35, t));
  for (let k = 0; k < 4; k++) on(14 + i + k / 4, (b, o, t) => b.tone(o, 'sawtooth', hz(40 + i), B * 0.24, 0.36, t, { cutoff: 700 + i * 250 }));
}
on(19, (b, o, t) => b.hiss(o, B * 2, 3500, 0.5, t, B * 1.95));
on(20, (b, o, t) => { b.chord(o, [47, 54, 57, 63], B * 0.9, 0.11, t); b.tone(o, 'sawtooth', hz(47), B, 0.2, t, { to: hz(59), attack: B * 0.8 }); });
// 21: SUPER GHOSTS, the battle theme in full
([[21, [40, 52, 59, 64, 67], 4], [25, [36, 48, 55, 64, 67], 1], [26, [35, 47, 54, 63, 66], 1], [27, [28, 40, 52, 59, 64, 67], 2.4]] as const).forEach(([at, notes, l]) =>
  on(at, (b, o, t) => { b.kick(o, 1, t); b.snare(o, 0.5, t); b.chord(o, [...notes], B * l, 0.13, t); }));
([[21, 76, 0.75], [21.75, 79, 0.75], [22.5, 83, 1], [23.5, 82, 0.5], [24, 83, 1], [25, 84, 1], [26, 87, 1], [27, 88, 2.4]] as const).forEach(([at, n, l]) => on(at, (b, o, t) => b.brass(o, n, B * l * 1.2, 0.3, t)));
for (const at of [22, 23, 24, 24.5]) on(at, (b, o, t) => (at % 2 === 0 ? b.kick(o, 0.9, t) : b.snare(o, 0.45, t)));

export const CINEMA: Tune = { step: MOVIE_BEAT / 4, play: movie.play };

// ---- The victory: a last duel, then the battle theme turned major and cheerful, which loops behind the score ----
export const VICTORY_BEAT = 0.375;
/** Beats: first shot (one per ghost), plea, chains, party. */
export const DUEL = { shots: 6, plea: 12, chains: 17, party: 18 };
const duel = sheet(), V = VICTORY_BEAT;
for (let i = 0; i < 12; i++) duel.on(i / 2, (b, o, t) => b.tone(o, 'sawtooth', hz(i % 4 === 3 ? 41 : 40), V * 0.42, 0.4, t, { cutoff: 600 + i * 60 }));
for (const at of [0, 2, 4, 5]) duel.on(at, (b, o, t) => b.kick(o, 0.9, t));
duel.on(0, (b, o, t) => b.chord(o, [52, 58, 64], V * 6, 0.08, t, 0.4));
([[0, 76, 1.5], [1.5, 75, 0.5], [2, 71, 2], [4, 77, 1], [5, 75, 1]] as const).forEach(([at, n, l]) => duel.on(at, (b, o, t) => b.brass(o, n - 12, V * l * 1.2, 0.26, t)));
// One shot, one chord, a step higher each time
for (let i = 0; i < 6; i++) {
  const at = DUEL.shots + i;
  duel.on(at, (b, o, t) => { b.kick(o, 1, t); b.chord(o, [52, 56, 59, 64].map(n => n + i), V * 0.8, 0.12, t); });
  duel.on(at + 0.5, (b, o, t) => b.snare(o, 0.4, t));
  for (let k = 0; k < 4; k++) duel.on(at + k / 4, (b, o, t) => b.tone(o, 'sawtooth', hz(40 + i), V * 0.24, 0.36, t, { cutoff: 900 + i * 200 }));
}
// Silence, tiptoes: Rage has second thoughts
[40, 47, 40, 46, 45].forEach((n, i) => {
  duel.on(DUEL.plea + i, (b, o, t) => b.tone(o, 'triangle', hz(n), V * 0.6, 0.9, t));
  duel.on(DUEL.plea + i + 0.5, (b, o, t) => { for (const c of [64, 67]) b.tone(o, 'square', hz(c), V * 0.2, 0.07, t, { cutoff: 1800 }); });
});
for (let i = 0; i < 4; i++) duel.on(DUEL.chains + i / 4, (b, o, t) => { b.snare(o, 0.25 + i * 0.1, t); b.tone(o, 'square', hz([71, 75, 78, 83][i]), V * 0.24, 0.16, t); });

const PARTY: { root: number; third: 3 | 4; lead: Phrase }[] = [
  { root: 40, third: 4, lead: [[0, 76, 3], [3, 80, 3], [6, 83, 4], [10, 85, 2], [12, 83, 4]] },
  { root: 45, third: 4, lead: [[0, 85, 3], [3, 83, 3], [6, 81, 6], [12, 76, 4]] },
  { root: 47, third: 4, lead: [[0, 78, 3], [3, 83, 3], [6, 87, 4], [10, 85, 2], [12, 87, 4]] },
  { root: 40, third: 4, lead: [[0, 88, 6], [6, 83, 6], [12, 80, 2], [14, 83, 2]] },
  { root: 37, third: 3, lead: [[0, 85, 3], [3, 88, 3], [6, 85, 4], [10, 83, 2], [12, 85, 4]] },
  { root: 45, third: 4, lead: [[0, 81, 3], [3, 85, 3], [6, 88, 6], [12, 85, 4]] },
  { root: 47, third: 4, lead: [[0, 87, 3], [3, 85, 3], [6, 83, 4], [10, 81, 2], [12, 78, 4]] },
  { root: 40, third: 4, lead: [[0, 80, 3], [3, 83, 3], [6, 88, 6], [12, 83, 2], [14, 80, 2]] },
];
export const TRIUMPH: Tune = {
  step: VICTORY_BEAT / 4,
  play(band, out, step, t) {
    const since = step - DUEL.party * 4;
    if (since < 0) { duel.play(band, out, step, t); return; }
    const { root, third, lead } = PARTY[Math.floor(since / 16) % PARTY.length], s = since % 16;
    if (since === 0) { band.hiss(out, 0.9, 5000, 0.6, t); band.chord(out, [40, 52, 59, 64, 68], this.step * 8, 0.12, t); }
    if (s % 2 === 0) band.tone(out, 'triangle', hz(root + (s % 4 ? 12 : 0)), this.step * 1.7, 0.7, t);
    if (s % 4 === 2) for (const n of [0, third, 7]) band.tone(out, 'square', hz(root + 24 + n), this.step * 0.9, 0.05, t, { cutoff: 2600 });
    for (const [when, midi, length] of lead) if (when === s) { band.tone(out, 'square', hz(midi), this.step * length * 1.1, 0.13, t); band.brass(out, midi - 12, this.step * length * 1.1, 0.16, t); }
    if (s % 4 === 0) band.kick(out, 0.8, t);
    if (s % 8 === 4) band.snare(out, 0.5, t);
    if (s % 2 === 0) band.hiss(out, 0.035, 8000, s % 4 === 2 ? 0.32 : 0.14, t);
  },
};
