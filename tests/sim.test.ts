import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS, rulesFor } from '../src/game/levels.ts';
import { DIRS, POWERS, Sim, TUNING, type GameEvent, type Ghost } from '../src/game/sim.ts';

const DT = 1 / 120;
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (sim: Sim, seconds: number) => { for (let i = 0; i < Math.round(seconds / DT); i++) sim.update(DT); };
const playing = (carry?: { score: number; lives: number }) => { const s = new Sim(1, carry, seeded()); s.phase = 'play'; s.ghosts.forEach(g => { g.timer = 999; }); return s; };
const drop = (g: Ghost, c: number, r: number) => Object.assign(g, { state: 'out', c, r, dx: 0, dy: 0, t: 0 });
const has = (s: Sim, type: GameEvent['type']) => s.events.some(e => e.type === type);

test('every maze is rectangular, fully reachable and has no dead end', () => {
  for (const { map, start, slots } of LEVELS) {
    const W = map[0].length, at = (c: number, r: number) => map[r]?.[(c + W) % W] ?? '#';
    assert.ok(map.every(r => r.length === W));
    const seen = new Set([`${start.c},${start.r}`]), queue = [[start.c, start.r]];
    for (const [c, r] of queue) {
      const next = Object.values(DIRS).map(d => [(c + d[0] + W) % W, r + d[1]]).filter(([a, b]) => at(a, b) === '.');
      assert.ok(next.length >= 2, `dead end at ${c},${r}`);
      for (const n of next) if (!seen.has(n.join())) { seen.add(n.join()); queue.push(n); }
    }
    assert.equal(seen.size, map.join('').split('.').length - 1);
    for (let r = 0; r < map.length; r++) for (let c = 0; c < W; c++)
      assert.ok([[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => at(c + a, r + b) !== '.'), `corridor wider than one cell at ${c},${r}`);
    for (const [c, r] of slots) assert.equal(at(c, r), '.');
  }
});

test('the 10 levels have their own layout and colours, and richer and richer fruit', () => {
  assert.equal(LEVELS.length, 10);
  for (const pick of [(l: typeof LEVELS[0]) => l.map.join(), (l: typeof LEVELS[0]) => l.theme.neon]) assert.equal(new Set(LEVELS.map(pick)).size, 10);
  const points = LEVELS.map(l => l.fruitPoints);
  assert.deepEqual(points, points.toSorted((a, b) => a - b));
});

test('levels 6 to 10 are twice as wide, with six suited ghosts', () => {
  LEVELS.forEach((l, i) => {
    assert.equal(l.map[0].length, i < 5 ? 21 : 41);
    assert.equal(l.ghosts, i < 5 ? 4 : 6);
    assert.equal(l.slots.length, i < 5 ? 4 : 8);
    assert.ok(new Sim(i + 1).ghosts.every(g => g.hp === (i < 5 ? 1 : 2)));
  });
});

test('from level 6 the laser needs two shots, and the ghost returns with a new suit', () => {
  const s = new Sim(6, undefined, seeded()); s.phase = 'play'; s.ghosts.forEach(g => { g.timer = 999; });
  const g = s.ghosts[0]; s.givePower('laser');
  for (const left of [1, 0]) { drop(g, s.pak.c + 1, s.pak.r); s.facing = DIRS.right; s.shoot(); run(s, 0.05); assert.equal(g.hp, left); assert.equal(s.bolt, null); }
  assert.equal(g.state, 'dead');
  run(s, TUNING.respawn + 0.1);
  assert.deepEqual([g.state, g.hp], ['home', 2]);
});

test('on every level, all ghosts get out of their base', () => {
  LEVELS.forEach((_, i) => {
    const s = new Sim(i + 1, undefined, seeded()), out = new Set<number>();
    s.phase = 'play';
    for (let t = 0; t < 18 / DT; t++) { s.givePower('invisible'); s.update(DT); s.ghosts.forEach(g => { if (g.state === 'out') out.add(g.id); }); }
    assert.equal(out.size, s.ghosts.length, `level ${i + 1}`);
  });
});

test('all three powers are present at the start of a level', () => {
  for (let seed = 1; seed < 40; seed++) assert.deepEqual(new Set(new Sim(1, undefined, seeded(seed)).slots.map(s => s.power)), new Set(POWERS));
});

test('laser kills in one hit, allows a single bolt, and the ghost comes back', () => {
  const s = playing(); s.givePower('laser');
  Object.assign(s.pak, { c: 1, r: 15 }); s.steer(DIRS.left); s.facing = DIRS.right;
  drop(s.ghosts[0], 8, 15); s.ghosts[0].timer = 999;
  assert.equal(s.shoot(), true);
  assert.equal(s.shoot(), false);
  run(s, 0.4);
  assert.equal(s.ghosts[0].state, 'dead');
  assert.equal(s.score, TUNING.kill);
  assert.equal(s.bolt, null);
  assert.equal(s.shoot(), true);
  run(s, TUNING.respawn);
  assert.notEqual(s.ghosts[0].state, 'dead');
});

test('a bolt stops at a wall, and cannot be fired without the laser', () => {
  const s = playing();
  assert.equal(s.shoot(), false);
  s.givePower('laser'); s.facing = DIRS.up; s.shoot(); run(s, 0.2);
  assert.ok(has(s, 'boltWall'));
});

test('powers last as long as specified', () => {
  for (const p of POWERS) {
    const s = playing(), d = rulesFor(1).duration[p]; s.givePower(p);
    run(s, d - 0.1); assert.equal(s.power, p);
    run(s, 0.2); assert.equal(s.power, null);
  }
  assert.deepEqual([rulesFor(5).duration, rulesFor(6).duration], [{ laser: 8, invisible: 6, freeze: 6 }, { laser: 7, invisible: 5, freeze: 5 }]);
  assert.deepEqual([rulesFor(5).ghostHp, rulesFor(6).ghostHp], [1, 2]);
});

test('a new power replaces the current one', () => {
  const s = playing(); s.givePower('freeze'); s.givePower('laser');
  assert.equal(s.power, 'laser');
  assert.ok(has(s, 'unfreeze'));
});

test('freeze stops ghosts, then lets them go', () => {
  const s = playing(); s.steer(DIRS.up); run(s, 0.1);
  const g = s.ghosts[0]; drop(g, 1, 1); g.dx = 1; s.givePower('freeze');
  run(s, 5.9); assert.deepEqual([g.c, g.t], [1, 0]);
  run(s, 1); assert.ok(g.c !== 1 || g.r !== 1);
});

test('ghosts are harmless while Pak is invisible, deadly otherwise', () => {
  for (const [p, dies] of [['invisible', false], ['laser', true], [null, true]] as const) {
    const s = playing(); if (p) s.givePower(p);
    drop(s.ghosts[0], s.pak.c, s.pak.r); run(s, 0.05);
    assert.equal(s.phase === 'dying', dies, String(p));
  }
});

test('frozen ghosts are eaten for 200, 400, 800 then 1600 points, starting over at each freeze', () => {
  const s = playing(), points = () => s.events.splice(0).flatMap(e => (e.type === 'kill' && e.eaten ? [e.points] : []));
  s.givePower('freeze');
  for (const g of s.ghosts) { drop(g, s.pak.c, s.pak.r); run(s, 0.02); }
  assert.deepEqual(points(), [200, 400, 800, 1600]);
  assert.equal(s.score, 3000);
  assert.equal(s.phase, 'play');
  run(s, TUNING.respawn); assert.notEqual(s.ghosts[0].state, 'dead');
  s.givePower('freeze'); drop(s.ghosts[0], s.pak.c, s.pak.r); run(s, 0.02);
  assert.deepEqual(points(), [200]);
});

test('a frozen ghost in a suit only loses its suit, then falls to a second freeze or a single laser shot', () => {
  for (const next of ['freeze', 'laser'] as const) {
    const s = playing(), g = s.ghosts[0]; g.hp = 2;
    s.givePower('freeze'); drop(g, s.pak.c, s.pak.r); run(s, 1);
    assert.deepEqual([g.state, g.hp, s.score, s.phase], ['out', 1, 0, 'play']);
    assert.equal(s.events.filter(e => e.type === 'strip').length, 1);
    if (next === 'laser') { drop(g, s.pak.c - 2, s.pak.r); s.givePower('laser'); s.facing = DIRS.left; s.shoot(); }
    else { s.givePower('freeze'); drop(g, s.pak.c, s.pak.r); }
    run(s, 0.1);
    assert.equal(g.state, 'dead', next);
  }
});

test('a ghost that loses its suit is still and harmless for 2 seconds, then dangerous again', () => {
  const s = playing(), g = s.ghosts[0]; g.hp = 2;
  s.givePower('laser'); s.steer(DIRS.up); drop(g, s.pak.c + 1, s.pak.r); s.facing = DIRS.right; s.shoot(); run(s, 0.05);
  assert.equal(g.hp, 1);
  Object.assign(g, { c: s.pak.c, r: s.pak.r }); g.dx = 1;
  run(s, TUNING.stun - 0.1);
  assert.deepEqual([g.t, s.phase], [0, 'play']);
  run(s, 0.15); assert.ok(g.t > 0); assert.equal(s.phase, 'play');
  run(s, TUNING.grace); drop(g, s.pak.c, s.pak.r); run(s, 0.02);
  assert.equal(s.phase, 'dying');
});

test('a suit lost during a freeze gives the full 2 seconds once the chains break', () => {
  const s = playing(), g = s.ghosts[0]; g.hp = 2;
  s.givePower('freeze'); drop(g, s.pak.c, s.pak.r); g.dx = 1; run(s, 6.05);
  assert.equal(s.power, null);
  run(s, 1.8); assert.deepEqual([g.t, s.phase], [0, 'play']);
  run(s, 0.3); assert.ok(g.t > 0);
});

test('a ghost touched after the chains break is deadly again', () => {
  const s = playing(); s.givePower('freeze'); run(s, 6 + TUNING.grace + 0.1);
  drop(s.ghosts[0], s.pak.c, s.pak.r); run(s, 0.02);
  assert.equal(s.phase, 'dying');
});

test('Pak and the ghosts slow down together: 20% on levels 1 to 5, 10% after', () => {
  LEVELS.forEach((_, i) => {
    const s = new Sim(i + 1, undefined, seeded()), pace = i < 5 ? 0.8 : 0.9, g = s.ghosts[0];
    s.phase = 'play'; s.ghosts.forEach(o => { o.timer = 999; });
    Object.assign(g, { state: 'out', c: 1, r: 1, dx: 1, dy: 0, t: 0 });
    Object.assign(s.pak, { dx: 1, dy: 0, t: 0 });
    s.update(DT);
    assert.ok(Math.abs(s.pak.t - 5.6 * pace * DT) < 1e-9 && Math.abs(g.t - 4.9 * pace * DT) < 1e-9, `level ${i + 1}`);
  });
});

test('three deaths end the game', () => {
  const s = playing();
  for (let i = 0; i < 3; i++) { s.phase = 'play'; drop(s.ghosts[0], s.pak.c, s.pak.r); run(s, 0.02); assert.equal(s.lives, 2 - i); run(s, TUNING.dying + 0.1); }
  assert.equal(s.phase, 'over');
});

test('an extra life comes once, at 10,000 points', () => {
  const s = playing({ score: 9_990, lives: 3 }); s.dots.add(s.key(11, 11)); run(s, 0.3);
  assert.equal(s.score, 10_000); assert.equal(s.lives, 4);
});

test('eating the last dot clears the level', () => {
  const s = playing(); s.dots = new Set([s.key(11, 11)]); run(s, 0.3);
  assert.equal(s.phase, 'clear');
});

test('fruit appears at random, then leaves', () => {
  const s = playing(); s.steer(DIRS.up); let seen = 0, last = false;
  for (let i = 0; i < 90 / DT; i++) { s.update(DT); if (s.fruit && !last) { seen++; assert.equal(s.at(s.fruit.c, s.fruit.r), '.'); } last = !!s.fruit; }
  assert.ok(seen >= 2);
});

test('long random play never leaves the corridors', () => {
  const rng = seeded(7);
  for (let game = 0; game < 40; game++) {
    const s = new Sim(1 + game % LEVELS.length, { score: 0, lives: 3 }, rng);
    for (let i = 0; i < 60 / DT && s.phase !== 'over' && s.phase !== 'clear'; i++) {
      if (i % 20 === 0) { s.steer(Object.values(DIRS)[Math.floor(rng() * 4)]); s.shoot(); }
      s.update(DT);
      assert.equal(s.at(s.pak.c, s.pak.r), '.');
      for (const g of s.ghosts) assert.notEqual(s.at(g.c, g.r), '#');
    }
  }
});
