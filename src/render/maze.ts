import * as THREE from 'three';
import type { Level } from '../game/levels.ts';

type P = [number, number];
interface Edge { a: P; b: P }
/** A corner of a wall outline: position, incoming and outgoing directions. */
interface Corner { p: P; i: P; o: P }

// Trace wall outlines as closed loops with the wall always on the left, in world units.
function loops(map: string[]): Corner[][] {
  const H = map.length, W = map[0].length, wall = (r: number, c: number) => r >= 0 && c >= 0 && r < H && c < W && map[r][c] === '#';
  const X = (c: number) => c - W / 2, Y = (r: number) => H / 2 - r, edges = new Map<string, Edge[]>();
  const add = (a: P, b: P) => { const k = a.join(), list = edges.get(k); if (list) list.push({ a, b }); else edges.set(k, [{ a, b }]); };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) if (wall(r, c)) {
    const l = X(c), R = X(c + 1), t = Y(r), b = Y(r + 1);
    if (!wall(r + 1, c)) add([l, b], [R, b]);
    if (!wall(r, c + 1)) add([R, b], [R, t]);
    if (!wall(r - 1, c)) add([R, t], [l, t]);
    if (!wall(r, c - 1)) add([l, t], [l, b]);
  }
  const out: Corner[][] = [], d = (e: Edge): P => [Math.sign(e.b[0] - e.a[0]), Math.sign(e.b[1] - e.a[1])];
  for (const [, list] of edges) while (list.length) {
    let e = list.pop()!; const loop = [e];
    for (;;) {
      const next = edges.get(e.b.join()); if (!next || !next.length) break;
      const p = d(e);
      next.sort((m, n) => (p[0] * d(n)[1] - p[1] * d(n)[0]) - (p[0] * d(m)[1] - p[1] * d(m)[0]));
      e = next.shift()!; loop.push(e);
    }
    const pts: Corner[] = [];
    loop.forEach((s, i) => { const p = d(loop[(i || loop.length) - 1]), q = d(s); if (p[0] !== q[0]) pts.push({ p: s.a, i: p, o: q }); });
    out.push(pts);
  }
  return out;
}
// Offset a loop into the wall by `inset`, rounding corners.
function contour(loop: Corner[], inset: number, r0: number) {
  const v: THREE.Vector2[] = [];
  for (const { p, i, o } of loop) {
    const turn = i[0] * o[1] - i[1] * o[0], r = Math.max(.03, turn > 0 ? r0 - inset : r0 + inset);
    const x = p[0] + inset * (-i[1] - o[1]), y = p[1] + inset * (i[0] + o[0]);
    const s = [x - i[0] * r, y - i[1] * r], e = [x + o[0] * r, y + o[1] * r];
    for (let k = 0; k <= 7; k++) { const t = k / 7, u = 1 - t; v.push(new THREE.Vector2(u * u * s[0] + 2 * u * t * x + t * t * e[0], u * u * s[1] + 2 * u * t * y + t * t * e[1])); }
  }
  return v;
}
const area = (v: THREE.Vector2[]) => THREE.ShapeUtils.area(v);
function inside(p: THREE.Vector2, poly: THREE.Vector2[]) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

export function buildMaze({ map, theme }: Level) {
  const g = new THREE.Group(), H = map.length, W = map[0].length, L = loops(map), R = .48, IN = .2;
  const cs = L.map(l => contour(l, IN, R)), outer = cs.filter(v => area(v) > 0).map(v => ({ v, s: new THREE.Shape(v) }));
  cs.filter(v => area(v) < 0).forEach(h => {
    const o = outer.filter(o => inside(h[0], o.v)).sort((a, b) => area(a.v) - area(b.v))[0];
    if (o) o.s.holes.push(new THREE.Path(h));
  });
  const top = new THREE.MeshLambertMaterial({ color: theme.top });
  const side = new THREE.MeshLambertMaterial({ color: theme.side, emissive: theme.side, emissiveIntensity: .45 });
  const depth = .6;
  const walls = new THREE.Mesh(new THREE.ExtrudeGeometry(outer.map(o => o.s), { depth, bevelEnabled: false }), [top, side]);
  walls.castShadow = true; g.add(walls);
  /** A thin neon line following every wall, between insets a and b. */
  const ribbon = (a: number, b: number, z: number, mat: THREE.Material) => {
    const shapes = L.map(l => {
      let p = contour(l, a, R), q = contour(l, b, R);
      if (Math.abs(area(p)) < Math.abs(area(q))) [p, q] = [q, p];
      const s = new THREE.Shape(p);
      s.holes.push(new THREE.Path(q));
      return s;
    });
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shapes), mat); m.position.z = z; g.add(m);
  };
  ribbon(IN, IN + .075, depth + .015, new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.neon).multiplyScalar(1.5), side: 2 }));
  // Soft light spilling from the neon onto the wall tops
  for (const [w, opacity] of [[.13, .3], [.2, .16], [.28, .1]]) ribbon(IN, IN + w, depth + .005 + w * .01, new THREE.MeshBasicMaterial({ color: theme.neon, transparent: true, opacity, side: 2, depthWrite: false }));
  ribbon(.06, IN, .015, new THREE.MeshBasicMaterial({ color: theme.neon, transparent: true, opacity: .22, side: 2, depthWrite: false }));
  // Floor with a faint tile pattern
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#c4c4cc'; x.fillRect(0, 0, 64, 2); x.fillRect(0, 0, 2, 64);
  const tex = new THREE.CanvasTexture(cv); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(W, H); tex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ color: theme.floor, map: tex }));
  floor.receiveShadow = true; g.add(floor);
  map.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch !== '-') return;
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.3, .12, .3), new THREE.MeshBasicMaterial({ color: '#ffd9ec' }));
    d.position.set(c - (W - 1) / 2, (H - 1) / 2 - r, .2); g.add(d);
  }));
  return g;
}
