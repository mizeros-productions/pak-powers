import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { POWERS, type GameEvent, type Power, type Sim } from '../game/sim.ts';
import { GHOSTS, POWER_COLOR, makeFruit, makeGhost, makePak, makePickup, type GhostModel, type Mood } from './characters.ts';
import type { Cutscene } from './cutscene.ts';
import { disposeTree, haloMaterial } from './fx.ts';
import { buildMaze } from './maze.ts';

const TILT = 0.44; // camera angle: enough to see the wall sides while staying a 2D game
const PAK_SCALE = 1.12;
export const POWER_NAME: Record<Power, string> = { laser: 'LASER', invisible: 'INVISIBILITY', freeze: 'FREEZE' };
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** A costume flying off its ghost, with the shock wave it leaves behind. */
interface Shell { suit: THREE.Object3D; ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; flash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; from: THREE.Vector3; side: number; age: number }
interface Particle { o: THREE.Mesh; v: THREE.Vector3; life: number; max: number }

export class View {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private sun = new THREE.DirectionalLight('#fff4e0', 1.9);
  private box: HTMLElement;
  private labels: HTMLElement;
  private stage: Stage | null = null;
  private scenery: Cutscene | null = null;
  private focus = { x: 0, y: 0 };
  /** The HUD has its own space on small screens: the maze can fill the whole canvas. */
  tight = false;
  private snap = true;
  private shake = 0;
  private tuning = { time: 0, frames: 0, before: 0, done: false };

  constructor(canvas: HTMLCanvasElement, box: HTMLElement, labels: HTMLElement) {
    this.box = box;
    this.labels = labels;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.scene.environment = new THREE.PMREMGenerator(this.renderer).fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.set(2048, 2048);
    Object.assign(shadow.camera, { left: -19, right: 19, top: 14, bottom: -14, near: 1, far: 60 });
    shadow.bias = -0.0006;
    shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);
    new ResizeObserver(() => this.resize()).observe(box);
    this.resize();
  }

  /** Build the scene for a new game or level. */
  load(sim: Sim) {
    this.clear();
    this.stage = new Stage(sim);
    this.scene.add(this.stage.root);
    this.scene.background = new THREE.Color(sim.level.theme.bg);
    this.snap = true;
  }

  /** Show a cutscene instead of the maze; the caller moves it forward. */
  play(scenery: Cutscene) {
    this.clear();
    this.scenery = scenery;
    this.scene.add(scenery.root);
    this.scene.background = new THREE.Color(scenery.background);
  }

  private clear() {
    for (const s of [this.stage, this.scenery]) if (s) { this.scene.remove(s.root); s.dispose(); }
    this.stage = this.scenery = null;
    this.labels.replaceChildren();
  }

  handle(e: GameEvent) {
    this.stage?.handle(e);
    if (e.type === 'power') { const p = this.stage!.sim.pos(this.stage!.sim.pak); this.popup(p.x, p.y, `${POWER_NAME[e.power]}!`, POWER_COLOR[e.power]); }
    if (e.type === 'kill' || e.type === 'fruit') this.popup(e.x, e.y, `${e.points}`);
    if (e.type === 'strip') this.popup(e.x, e.y, 'SUIT OFF!');
    if (e.type === 'kill' || e.type === 'strip') this.shake = 0.16;
    if (e.type === 'death') this.shake = 0.3;
  }

  render(dt: number, t: number) {
    const { stage, scenery } = this;
    if (stage) { stage.update(dt, t); this.moveCamera(stage, dt); }
    else if (scenery) {
      const { w, h, x, y } = scenery.view, aspect = this.box.clientWidth / this.box.clientHeight, s = calm.matches ? 0 : scenery.shake;
      this.frameCamera(Math.max(w, h * aspect), x + (Math.random() - 0.5) * s, y + (Math.random() - 0.5) * s, 0.1, x, y);
    } else return;
    if (dt > 0) this.tuneResolution(dt);
    this.renderer.render(this.scene, this.cam);
  }

  /** On slow graphics chips, trade a little sharpness for fluidity; undo it if it does not help. */
  private tuneResolution(dt: number) {
    const q = this.tuning;
    if (q.done) return;
    q.time += dt;
    if (++q.frames < 90) return;
    const mean = q.time / q.frames, ratio = this.renderer.getPixelRatio();
    q.time = q.frames = 0;
    if (q.before && mean > q.before * 0.9) { this.renderer.setPixelRatio(ratio / 0.8); q.done = true; return; }
    if (mean < 1 / 50 || ratio * 0.8 < (devicePixelRatio >= 1.5 ? 1 : 0.7)) { q.before = 0; return; }
    q.before = mean;
    this.renderer.setPixelRatio(ratio * 0.8);
  }

  private popup(c: number, r: number, text: string, color = '') {
    const el = document.createElement('span'), v = this.stage!.at(c, r, 0.6).project(this.cam);
    el.textContent = text;
    el.style.color = color;
    el.style.top = `${(1 - v.y) * 50}%`;
    el.addEventListener('animationend', () => el.remove());
    this.labels.append(el);
    // Keep the whole word on screen
    const w = this.box.clientWidth, half = el.offsetWidth / 2 + 4;
    el.style.left = `${THREE.MathUtils.clamp((v.x + 1) * w / 2, Math.min(half, w / 2), Math.max(w - half, w / 2))}px`;
  }

  private moveCamera(stage: Stage, dt: number) {
    const { sim, pak } = stage;
    const w = this.box.clientWidth, h = this.box.clientHeight, aspect = w / h;
    // Always fit the full height and up to 21 columns, so that every nearby power-up can be seen; wide mazes scroll sideways
    const fitW = Math.min(sim.W, 21) + (this.tight ? 0.6 : 1.4), fitH = sim.H + (this.tight ? -0.2 : 2.6), vw = Math.max(fitW, fitH * aspect);
    const lx = Math.max(0, (sim.W + 0.8 - vw) / 2), x = THREE.MathUtils.clamp(pak.root.position.x, -lx, lx);
    const k = this.snap ? 1 : 1 - Math.exp(-dt * 6);
    this.snap = false;
    this.focus.x += (x - this.focus.x) * k;
    this.shake *= Math.exp(-dt * 9);
    const s = calm.matches ? 0 : this.shake, fx = this.focus.x + (Math.random() - 0.5) * s, fy = this.focus.y + (Math.random() - 0.5) * s;
    stage.zoom = THREE.MathUtils.clamp(28 * vw / w, 1, 1.6); // power-ups and fruit stay readable when cells are tiny
    this.frameCamera(vw, fx, fy, TILT, this.focus.x, this.focus.y);
  }

  /** Point the camera at (x, y) with `vw` world units across; the light follows (lx, ly). */
  private frameCamera(vw: number, x: number, y: number, tilt: number, lx: number, ly: number) {
    const { cam, sun } = this, vh = vw * this.box.clientHeight / this.box.clientWidth;
    cam.left = -vw / 2; cam.right = vw / 2; cam.top = vh / 2; cam.bottom = -vh / 2;
    cam.updateProjectionMatrix();
    cam.position.set(x, y - Math.sin(tilt) * 60, Math.cos(tilt) * 60);
    cam.lookAt(x, y, 0);
    cam.updateMatrixWorld();
    sun.position.set(lx - 9, ly + 10, 22);
    sun.target.position.set(lx, ly, 0);
  }

  private resize() {
    const w = this.box.clientWidth, h = this.box.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.snap = true;
  }
}

/** Everything drawn for one level, kept in step with the simulation. */
class Stage {
  readonly root = new THREE.Group();
  readonly pak = makePak();
  readonly sim: Sim;
  zoom = 1;
  private ghosts: GhostModel[];
  private dots: THREE.InstancedMesh;
  private halos: THREE.InstancedMesh;
  private dotIndex = new Map<number, number>();
  private dotCount = -1;
  private slots: Record<Power, THREE.Group>[];
  private fruit: THREE.Group;
  private bolt = new THREE.Group();
  private parts: Particle[] = [];
  private spark = new THREE.SphereGeometry(0.07, 6, 5);
  private link = new THREE.TorusGeometry(0.11, 0.037, 6, 12);
  private chew = 0.8;
  private moods: Mood[] = [];
  private shells: Shell[] = [];
  private ring = new THREE.RingGeometry(0.82, 1, 40);
  private plane = new THREE.PlaneGeometry(1, 1);

  constructor(sim: Sim) {
    this.sim = sim;
    this.fruit = makeFruit(sim.level.fruit);
    this.root.add(buildMaze(sim.level), this.pak.root, this.fruit, this.bolt);
    this.ghosts = sim.ghosts.map(g => {
      const m = makeGhost(g.id, sim.rules.suited);
      m.root.scale.setScalar(1.08);
      this.root.add(m.root);
      return m;
    });
    this.slots = sim.slots.map(s => {
      const tokens = Object.fromEntries(POWERS.map(p => [p, makePickup(p)])) as Record<Power, THREE.Group>;
      for (const p of POWERS) { tokens[p].position.copy(this.at(s.c, s.r, 0.4)); this.root.add(tokens[p]); }
      return tokens;
    });
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 10, 7), new THREE.MeshLambertMaterial({ color: '#ffe9b8', emissive: '#ffcf70', emissiveIntensity: 0.7 }), sim.dots.size);
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), haloMaterial('#ffc060', 0.5), sim.dots.size);
    this.dots.frustumCulled = this.halos.frustumCulled = false;
    [...sim.dots].forEach((k, i) => this.dotIndex.set(k, i));
    this.root.add(this.dots, this.halos);

    const tube = (r: number, m: THREE.MeshBasicMaterialParameters) => new THREE.Mesh(new THREE.CapsuleGeometry(r, 1.15, 6, 12), new THREE.MeshBasicMaterial(m));
    this.bolt.add(tube(0.045, { color: new THREE.Color(1.25, 0.8, 0.8) }), tube(0.13, { color: new THREE.Color(1.9, 0.03, 0.1), transparent: true, opacity: 0.8, depthWrite: false }), new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8), haloMaterial('#ff2038', 0.85)));
  }

  at(c: number, r: number, z = 0) { return new THREE.Vector3(c - (this.sim.W - 1) / 2, (this.sim.H - 1) / 2 - r, z); }

  handle(e: GameEvent) {
    switch (e.type) {
      case 'power': this.pak.power(e.power); this.pak.fade(e.power === 'invisible' ? 0.3 : 1); break;
      case 'powerEnd': this.pak.power(null); this.pak.fade(1); break;
      case 'unfreeze': this.ghosts.forEach((m, i) => { if (this.sim.ghosts[i].state !== 'dead') this.burst(m.root.position, '#d5ecff', 14, true); }); break;
      case 'kill': this.burst(this.at(e.x, e.y, 0.6), GHOSTS[e.ghost!].color, 26); if (e.eaten) this.burst(this.at(e.x, e.y, 0.6), '#d5ecff', 12, true); break;
      case 'strip': this.throwSuit(e.ghost, this.at(e.x, e.y, 0.6)); break;
      case 'boltWall': this.burst(this.at(e.x, e.y, 0.5), '#ff8a94', 8); break;
      case 'death': this.burst(this.pak.root.position, '#ffae14', 22); break;
    }
  }

  update(dt: number, t: number) {
    const { sim } = this, moving = sim.phase === 'play' || sim.phase === 'ready';
    this.updatePak(dt, t);
    const freeze = sim.power === 'freeze';
    sim.ghosts.forEach((g, i) => {
      const m = this.ghosts[i], p = sim.pos(g), ending = freeze && sim.powerLeft < 1;
      const mood: Mood = freeze ? 'frozen' : g.stun > 0 ? 'dazed' : 'normal', waking = mood === 'dazed' && g.stun < 0.6;
      if (mood !== this.moods[i]) { this.moods[i] = mood; m.mood(mood); }
      if (mood === 'dazed') m.spinStars(t);
      m.root.visible = g.state !== 'dead' && (moving || sim.phase === 'over');
      m.suit.visible = sim.rules.suited && g.hp > 1;
      m.root.position.copy(this.at(p.x, p.y, 0.6));
      m.look(g.dx, -g.dy);
      m.animate(freeze && !ending ? i : t + i * 2, ending || waking ? 1 : 0);
    });
    sim.slots.forEach((s, i) => { for (const p of POWERS) {
      const o = this.slots[i][p];
      o.visible = s.refill <= 0 && s.power === p;
      o.position.z = 0.42 + (this.zoom - 1) * 1.2 + Math.sin(t * 3 + i) * 0.08;
      o.scale.setScalar(this.zoom);
      o.rotation.y = Math.sin(t * 2 + i) * 0.35;
    } });
    this.fruit.visible = !!sim.fruit && (sim.fruit.left > 2 || Math.sin(t * 16) > -0.2);
    if (sim.fruit) { this.fruit.position.copy(this.at(sim.fruit.c, sim.fruit.r, 0.45 + (this.zoom - 1) * 1.2)); this.fruit.scale.setScalar(this.zoom); this.fruit.rotation.y = Math.sin(t * 2) * 0.5; }
    if (sim.dots.size !== this.dotCount) this.updateDots();
    this.bolt.visible = !!sim.bolt;
    if (sim.bolt) {
      this.bolt.position.copy(this.at(sim.bolt.x, sim.bolt.y, 0.5));
      this.bolt.rotation.z = sim.bolt.dx ? Math.PI / 2 : 0;
    }
    this.updateParticles(dt);
    this.updateShells(dt);
  }

  dispose() { disposeTree(this.root); }

  private updatePak(dt: number, t: number) {
    const { sim, pak } = this, p = sim.pos(sim.pak);
    pak.root.position.copy(this.at(p.x, p.y, 0.55));
    if (sim.phase === 'dying' || sim.phase === 'over') {
      const k = sim.phase === 'over' ? 0 : THREE.MathUtils.clamp((sim.phaseTime - 0.5) / 1.1, 0, 1);
      pak.root.scale.setScalar(Math.max(0.001, PAK_SCALE * k));
      pak.body.rotation.z += dt * 11;
      return;
    }
    pak.root.scale.setScalar(PAK_SCALE);
    pak.face(sim.facing[0], -sim.facing[1]);
    if (sim.phase === 'play' && (sim.pak.dx || sim.pak.dy)) this.chew += dt * 13;
    pak.animate(t, this.chew);
    if (sim.power === 'invisible') pak.fade(sim.powerLeft < 1.2 && Math.sin(t * 24) > 0 ? 0.65 : 0.3);
  }

  private updateDots() {
    const m = new THREE.Matrix4(), { W } = this.sim;
    for (const [k, i] of this.dotIndex) {
      if (this.sim.dots.has(k)) m.makeTranslation(this.at(k % W, Math.floor(k / W), 0.3)); else m.makeScale(0, 0, 0);
      this.dots.setMatrixAt(i, m);
      this.halos.setMatrixAt(i, m);
    }
    this.dots.instanceMatrix.needsUpdate = this.halos.instanceMatrix.needsUpdate = true;
    this.dotCount = this.sim.dots.size;
  }

  private burst(from: THREE.Vector3, color: string, count: number, links = false) {
    const mat = links ? new THREE.MeshStandardMaterial({ color, metalness: 0.7, roughness: 0.3, emissive: '#68c8ff', emissiveIntensity: 0.4 }) : new THREE.MeshBasicMaterial({ color });
    const max = links ? 0.9 : 0.5;
    for (let i = 0; i < count; i++) {
      const o = new THREE.Mesh(links ? this.link : this.spark, mat), a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 4;
      o.position.copy(from);
      this.root.add(o);
      this.parts.push({ o, v: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, 3 + Math.random() * 3), life: max, max });
    }
  }

  private throwSuit(ghost: number, from: THREE.Vector3) {
    const m = this.ghosts[ghost], suit = m.suit.clone(), glow = (color: string) => new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    suit.visible = true;
    const ring = new THREE.Mesh(this.ring, glow('#ffffff')), flash = new THREE.Mesh(this.plane, haloMaterial('#ffffff', 1));
    this.root.add(suit, ring, flash);
    this.shells.push({ suit, ring, flash, from, side: Math.random() < 0.5 ? -1 : 1, age: 0 });
    this.burst(from, GHOSTS[ghost].color, 16);
    this.burst(from, '#ffe27a', 12);
  }

  private updateShells(dt: number) {
    this.shells = this.shells.filter(s => {
      const { suit, ring, flash, from, side } = s, a = (s.age += dt), fade = Math.max(0, 1 - a / 0.5);
      // The suit pops up towards the viewer, tumbles over and falls away
      suit.position.set(from.x + side * a * 2.2, from.y + a * 5.5 - a * a * 6.5, 2);
      suit.rotation.set(a * 5, 0, -side * a * 7);
      suit.scale.setScalar(1.08 * (1 + Math.min(a, 0.25) * 2) * Math.min(1, Math.max(0.001, (1 - a) / 0.35)));
      ring.position.copy(from).setZ(1.5);
      ring.scale.setScalar(0.4 + 2 * (1 - fade * fade));
      ring.material.opacity = fade;
      flash.position.copy(ring.position);
      flash.scale.setScalar(3.4);
      flash.material.opacity = Math.max(0, 1 - a / 0.25);
      if (a < 1) return true;
      this.root.remove(suit, ring, flash);
      ring.material.dispose(); flash.material.map?.dispose(); flash.material.dispose();
      return false;
    });
  }

  private updateParticles(dt: number) {
    this.parts = this.parts.filter(({ o, v, max }, i) => {
      const life = (this.parts[i].life -= dt);
      v.z -= 14 * dt;
      o.position.addScaledVector(v, dt);
      if (o.position.z < 0.1) { o.position.z = 0.1; v.multiplyScalar(0.5).setZ(Math.abs(v.z)); }
      o.rotation.x += dt * 9;
      o.rotation.y += dt * 7;
      o.scale.setScalar(Math.max(0, Math.min(1, life / max * 2)));
      if (life <= 0) this.root.remove(o);
      return life > 0;
    });
  }
}
