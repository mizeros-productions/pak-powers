import './style.css';
import { LEVELS } from './game/levels.ts';
import { DIRS, POWERS, Sim, TUNING, type Dir, type GameEvent, type Power } from './game/sim.ts';
import { Sound } from './audio.ts';
import { recall, remember } from './storage.ts';
import { drawPowerIcon, GHOSTS, POWER_COLOR } from './render/characters.ts';
import { SuitUpScene, VictoryScene, type Cue, type Cutscene } from './render/cutscene.ts';
import { POWER_NAME, View } from './render/view.ts';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const POWER_HELP: Record<Power, string> = { laser: 'Zap a ghost', invisible: 'Slip through ghosts', freeze: 'Chain ghosts and eat them' };
const POWER_ICON = Object.fromEntries(POWERS.map(p => [p, drawPowerIcon(p).toDataURL()])) as Record<Power, string>;
const KEYS: Record<string, Dir> = {
  // Physical positions, so WASD is ZQSD on a French keyboard
  ArrowUp: DIRS.up, ArrowDown: DIRS.down, ArrowLeft: DIRS.left, ArrowRight: DIRS.right,
  KeyW: DIRS.up, KeyS: DIRS.down, KeyA: DIRS.left, KeyD: DIRS.right,
};
let touch = matchMedia('(pointer: coarse)').matches;
document.documentElement.classList.toggle('embedded', window.self !== window.top);

type Screen = 'title' | 'playing' | 'cutscene' | 'paused' | 'cleared' | 'over';
let screen: Screen = 'title';
// While developing, ?level=3 starts straight at level 3
const firstLevel = import.meta.env.DEV ? Math.min(LEVELS.length, Math.max(1, Number(new URLSearchParams(location.search).get('level')) || 1)) : 1;
let sim = new Sim(firstLevel);
let levelIntro = true;
let high = Number(recall('pak-high')) || 0;
let clearIn = 0;
let movie: Cutscene | null = null;
let afterMovie = () => {};
const sound = new Sound();
const view = new View($<HTMLCanvasElement>('#canvas'), $('#stage'), $('#labels'));
// Small screens and touch screens get the layout with separate areas for the maze and the controls
function layout() { document.documentElement.classList.toggle('compact', (view.tight = touch || innerWidth < 600 || innerHeight < 500)); }
layout();
addEventListener('resize', layout);
view.load(sim);

// ---- Screens ----
const fmt = (n: number) => n.toLocaleString('en-US');
function show(next: Screen) {
  screen = next;
  $('#game').classList.toggle('film', !!movie);
  $('#game').style.background = movie ? '' : sim.level.theme.bg;
  $('#overlay').hidden = next === 'playing' || next === 'cutscene';
  $('#hud').hidden = next === 'title' || next === 'cutscene';
  $('#skip').hidden = next !== 'cutscene';
  $('#skip').textContent = touch ? 'SKIP' : 'PRESS ENTER TO SKIP';
  $('#caption').hidden = true;
  const title = next === 'title';
  $('h1').hidden = $('#guide').hidden = !title;
  $('h2').hidden = title;
  $('h2').textContent = { title: '', playing: '', cutscene: '', paused: 'PAUSED', cleared: 'YOU WIN!', over: 'GAME OVER' }[next];
  const best = sim.score > 0 && sim.score >= high ? '\nNew high score!' : '';
  $('#message').textContent = next === 'cleared' || next === 'over' ? `Score ${fmt(sim.score)}${best}` : '';
  const action = { title: 'START', playing: '', cutscene: '', paused: 'RESUME', cleared: 'PLAY AGAIN', over: 'PLAY AGAIN' }[next];
  $('#start').textContent = touch ? action : `PRESS ENTER TO ${action}`;
  $('#keys').textContent = !title && next !== 'paused' ? '' : touch ? 'Swipe to move. Tap FIRE to shoot the laser.' : 'Arrows or WASD to move. Space to fire. P to pause. M to mute.';
}

function confirm() {
  sound.unlock();
  if (screen === 'playing') return;
  if (screen === 'cutscene') { endMovie(); return; }
  // While developing, ?level=5&cutscene and ?level=10&cutscene go straight to the film
  if (import.meta.env.DEV && screen === 'title' && new URLSearchParams(location.search).has('cutscene')) { nextLevel(); return; }
  if (screen !== 'paused') { movie = null; sim = new Sim(firstLevel); view.load(sim); levelIntro = true; clearIn = 0; sound.ready(); }
  show('playing');
}
const pause = () => { if (screen === 'playing') show('paused'); };

// ---- Game events ----
function handle(e: GameEvent) {
  view.handle(e);
  switch (e.type) {
    case 'dot': sound.dot(); break;
    case 'shoot': sound.shoot(); break;
    case 'boltWall': sound.boltWall(); break;
    case 'kill': if (e.eaten) sound.eat(); else sound.kill(); break;
    case 'strip': sound.strip(); break;
    case 'fruit': sound.fruit(); break;
    case 'power': sound.power(); break;
    case 'powerEnd': sound.powerEnd(); break;
    case 'unfreeze': sound.chainBreak(); break;
    case 'extraLife': sound.extraLife(); break;
    case 'reset': levelIntro = false; sound.ready(); break;
    case 'death': sound.death(); break;
    case 'clear': sound.clear(); clearIn = 1.8; break;
    case 'over': finish('over'); break;
  }
}

function finish(result: 'over' | 'cleared') {
  show(result);
  if (sim.score > high) { high = sim.score; remember('pak-high', String(high)); }
}

function playMovie(next: Cutscene, then: () => void) {
  movie = next;
  afterMovie = then;
  view.play(next);
  show('cutscene');
}
function endMovie() { if (screen === 'cutscene') afterMovie(); }
let suitNote = 0;
function playCue(cue: Cue) {
  if (cue === 'suit') sound.suit(suitNote++ % 6); else sound[cue]();
}
let captionShown: unknown;
function caption() {
  const line = screen === 'cutscene' ? movie?.line : undefined;
  if (line === captionShown) return;
  captionShown = line;
  const el = $('#caption');
  el.hidden = !line;
  if (!line) return;
  const speaker = line.who === undefined ? null : GHOSTS[line.who];
  el.classList.toggle('big', !speaker);
  if (speaker) el.style.setProperty('--who', speaker.color);
  el.querySelector('b')!.textContent = speaker ? speaker.name : line.text;
  el.querySelector('p')!.textContent = speaker ? line.text : line.note ?? '';
}

function nextLevel() {
  if (sim.levelNumber === 5) playMovie(new SuitUpScene(), startNext);
  else if (sim.levelNumber < LEVELS.length) startNext();
  else playMovie(new VictoryScene(), () => finish('cleared')); // the party goes on behind the final score
}

function startNext() {
  movie = null;
  sim = new Sim(sim.levelNumber + 1, { score: sim.score, lives: sim.lives });
  show('playing');
  view.load(sim);
  levelIntro = true;
  sound.ready();
}

// ---- HUD ----
let livesShown = -1;
function hud() {
  $('#score').textContent = fmt(sim.score);
  $('#high').textContent = fmt(Math.max(high, sim.score));
  $('#level').textContent = String(sim.levelNumber);
  if (sim.lives !== livesShown) {
    livesShown = sim.lives;
    $('#lives').replaceChildren(...Array.from({ length: sim.lives }, () => document.createElement('i')));
    $('#lives').setAttribute('aria-label', `Lives: ${sim.lives}`);
  }
  const el = $('#power');
  el.classList.toggle('on', !!sim.power);
  if (sim.power) {
    el.style.setProperty('--p', POWER_COLOR[sim.power]);
    el.querySelector('b')!.textContent = POWER_NAME[sim.power];
    const icon = el.querySelector('img')!;
    if (icon.src !== POWER_ICON[sim.power]) icon.src = POWER_ICON[sim.power];
    el.querySelector('u')!.style.transform = `scaleX(${sim.powerLeft / sim.powerTotal})`;
  }
  $('#fire').hidden = !(touch && screen === 'playing' && sim.power === 'laser');
  const banner = screen === 'playing' && sim.phase === 'ready' ? (levelIntro ? `LEVEL ${sim.levelNumber}` : 'READY!') : '';
  if ($('#banner').textContent !== banner) $('#banner').textContent = banner;
}
function muteLabel() { $('#mute').textContent = sound.muted ? 'SOUND OFF' : 'SOUND ON'; }

// ---- Input ----
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const dir = KEYS[e.code];
  if (dir) { e.preventDefault(); sim.steer(dir); return; }
  if (e.code === 'Space' && screen === 'cutscene') { e.preventDefault(); if (!e.repeat) endMovie(); return; }
  if (e.code === 'Space' && screen === 'playing') { e.preventDefault(); if (!e.repeat) sim.shoot(); return; }
  if (e.repeat) return;
  if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) confirm();
  if (e.code === 'KeyP' || e.code === 'Escape') { if (screen === 'paused') confirm(); else pause(); }
  if (e.key.toLowerCase() === 'm') { sound.toggleMute(); muteLabel(); }
});
// Some phones and hybrid laptops do not announce their touch screen: believe the first finger
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touch) { touch = true; layout(); show(screen); } }, true);
let from: { id: number; x: number; y: number } | null = null;
$('#game').addEventListener('pointerdown', e => { if (!(e.target as HTMLElement).closest('button')) from = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', e => {
  if (!from || e.pointerId !== from.id) return;
  const dx = e.clientX - from.x, dy = e.clientY - from.y;
  if (Math.hypot(dx, dy) < 22) return;
  sim.steer(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? DIRS.right : DIRS.left) : dy > 0 ? DIRS.down : DIRS.up);
  from = { id: e.pointerId, x: e.clientX, y: e.clientY }; // keep steering without lifting the finger
});
for (const type of ['pointerup', 'pointercancel'] as const) addEventListener(type, e => { if (from?.id === e.pointerId) from = null; });
$('#fire').addEventListener('pointerdown', e => { e.preventDefault(); sim.shoot(); });
$('#start').addEventListener('click', confirm);
$('#skip').addEventListener('click', e => { (e.currentTarget as HTMLElement).blur(); endMovie(); });
// Buttons give the focus back so that Space and Enter keep driving the game
$('#pause').addEventListener('click', e => { (e.currentTarget as HTMLElement).blur(); pause(); });
$('#mute').addEventListener('click', e => { (e.currentTarget as HTMLElement).blur(); sound.unlock(); sound.toggleMute(); muteLabel(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
// Focus may flicker when a host page hands it over: only pause if it is really gone
addEventListener('blur', () => setTimeout(() => { if (!document.hasFocus()) pause(); }, 150));

$('#guide').append(...POWERS.map(p => {
  const li = document.createElement('li'), img = document.createElement('img'), text = document.createElement('div'), name = document.createElement('b');
  img.src = POWER_ICON[p];
  img.alt = '';
  name.textContent = POWER_NAME[p];
  name.style.color = POWER_COLOR[p];
  text.append(name, document.createElement('br'), POWER_HELP[p]);
  li.append(img, text);
  return li;
}));

// ---- Main loop: fixed steps keep the game identical at any frame rate ----
const STEP = 1 / 120;
let last = performance.now(), behind = 0, time = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (screen === 'playing') {
    behind += dt;
    while (behind >= STEP) { sim.update(STEP); behind -= STEP; }
    for (const e of sim.events.splice(0)) handle(e);
    if (clearIn > 0 && (clearIn -= dt) <= 0) nextLevel();
  }
  if (movie) {
    movie.advance(dt).forEach(playCue);
    if (screen === 'cutscene' && movie.time >= movie.duration) endMovie();
  }
  caption();
  if (movie && (screen === 'cutscene' || screen === 'cleared')) sound.setMusic(movie.music, movie.time);
  else sound.setMusic(screen !== 'playing' || sim.phase !== 'play' ? null : sim.rules.suited ? 'battle' : 'classic');
  const visual = screen === 'paused' ? 0 : dt;
  time += visual;
  hud();
  view.render(visual, time);
  requestAnimationFrame(frame);
}
muteLabel();
show('title');
requestAnimationFrame(frame);

if (import.meta.env.DEV) Object.assign(window, { pak: { get sim() { return sim; }, get movie() { return movie; }, get screen() { return screen; }, view, TUNING, nextLevel } });
