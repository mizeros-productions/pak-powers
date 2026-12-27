import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Fruit } from '../game/levels.ts';
import type { Power } from '../game/sim.ts';

type Mat = THREE.MeshStandardMaterial;
// Characters stand in the XY plane and face the viewer (+Z).
const mat = (color: string, o: THREE.MeshStandardMaterialParameters = {}): Mat => new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .05, ...o });
const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const k = new THREE.Mesh(geo, m); k.position.set(x, y, z); k.castShadow = true; return k; };
const sph = (r: number, a = 20, b = 14) => new THREE.SphereGeometry(r, a, b);
const flat = (pts: [number, number][], m: THREE.Material, depth = .06, z = 0) => { const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))); return mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: .015, bevelThickness: .015, bevelSegments: 2 }), m, 0, 0, z); };

/** Fuse the parts of a rigid group that share a material: far fewer draw calls. */
function fuse(group: THREE.Group) {
  const lots = new Map<string, { m: THREE.Material; shadow: boolean; parts: THREE.BufferGeometry[] }>();
  group.updateMatrixWorld(true);
  const toGroup = group.matrixWorld.clone().invert();
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.Material, key = m.uuid + o.castShadow, lot = lots.get(key) ?? { m, shadow: o.castShadow, parts: [] };
    const flatGeo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    lot.parts.push(flatGeo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toGroup, o.matrixWorld)));
    lots.set(key, lot);
    o.geometry.dispose();
  });
  group.clear();
  for (const { m, shadow, parts } of lots.values()) {
    const fused = new THREE.Mesh(mergeGeometries(parts), m);
    fused.castShadow = shadow;
    group.add(fused);
  }
  return group;
}

export const POWER_COLOR: Record<Power | 'none', string> = { none: '#1fc7c1', laser: '#ff3b4e', invisible: '#b98cff', freeze: '#7fdcff' };

export function makePak() {
  const root = new THREE.Group(), body = new THREE.Group(), up = new THREE.Group(), low = new THREE.Group(), R = .54;
  root.add(body); body.add(up, low);
  const skin = mat('#ffae14', { emissive: '#ff8a00', emissiveIntensity: .12, side: 2 }), maskM = mat(POWER_COLOR.none, { emissive: POWER_COLOR.none, emissiveIntensity: .12, side: 2 });
  const mouth = mat('#7a1230', { side: 2 }), white = mat('#ffffff', { roughness: .2 }), black = mat('#15102a', { roughness: .15 });
  up.add(mesh(new THREE.SphereGeometry(R, 36, 14, 0, 7, 0, Math.PI / 2), skin));
  low.add(mesh(new THREE.SphereGeometry(R, 36, 14, 0, 7, Math.PI / 2, Math.PI / 2), skin));
  for (const j of [up, low]) { const d = mesh(new THREE.CircleGeometry(R * .97, 32), mouth); d.rotation.x = -Math.PI / 2; j.add(d); }
  // Hero mask: a band around the upper jaw, with an eye set in it
  const band = mesh(new THREE.SphereGeometry(R + .025, 36, 8, 0, 7, .66, .56), maskM); up.add(band);
  const eye = mesh(sph(.125), white, .16, .29, .42); eye.scale.set(.85, 1.1, .6); up.add(eye);
  up.add(mesh(sph(.065), black, .195, .3, .5));
  const tails = [0, 1].map(i => {
    const t = flat([[0, -.05], [-.34, -.1], [-.28, 0], [-.36, .1], [0, .05]], maskM, .03); t.position.set(-.44, .3, .1 - i * .14); up.add(t); return t;
  });
  const mats = [skin, maskM, mouth, white, black];
  // The jaws overlap at the back: a hair of difference and a fixed order avoid a visible seam
  low.scale.setScalar(.985);
  up.traverse(k => { k.renderOrder = 1; });
  low.traverse(k => { k.renderOrder = 2; });
  const disks = [up, low].map(j => j.children[1]);
  return {
    root, body,
    power(p: Power | null) {
      maskM.color.set(POWER_COLOR[p ?? 'none']);
      maskM.emissive.set(POWER_COLOR[p ?? 'none']);
    },
    fade(opacity: number) {
      const solid = opacity === 1;
      for (const m of mats) {
        if (m.transparent === solid) { m.transparent = !solid; m.side = solid && m !== white && m !== black ? THREE.DoubleSide : THREE.FrontSide; m.needsUpdate = true; }
        m.opacity = opacity;
      }
      disks.forEach(d => { d.visible = solid; });
      root.traverse(k => { k.castShadow = solid; });
    },
    face(dx: number, dy: number) { body.scale.x = dx < 0 ? -1 : 1; body.rotation.z = dy ? dy * Math.PI / 2 : 0; },
    /** `chew` is the chewing phase, `t` drives the bandana. */
    animate(t: number, chew: number) {
      const a = .06 + .52 * Math.abs(Math.sin(chew));
      up.rotation.z = a; low.rotation.z = -a;
      tails.forEach((k, i) => { k.rotation.z = -.15 + Math.sin(t * 9 + i * 1.4) * .28 + i * .3; });
    },
  };
}

export const GHOSTS = [
  { name: 'RAGE', color: '#f5304a', suit: 'THE HORNED CAPE' }, { name: 'SLY', color: '#ff6fc4', suit: 'THE NINJA' },
  { name: 'JINX', color: '#19c9b5', suit: 'THE MAD SCIENTIST' }, { name: 'COY', color: '#ff8b2c', suit: 'THE BLACK KNIGHT' },
  { name: 'VEX', color: '#9a63ff', suit: 'THE WARLOCK' }, { name: 'BYTE', color: '#4f83ff', suit: 'THE CYBORG' },
];

function costume(i: number) {
  const g = new THREE.Group(), dark = mat('#1d1a33'), steel = mat('#8f9bb8', { metalness: .35, roughness: .4 }), gold = mat('#ffc83d', { metalness: .5 });
  if (i === 0) {
    const cape = mat('#8e0f2b', { side: 2 });
    g.add(flat([[-.36, .22], [.36, .22], [.66, -.6], [.34, -.48], [0, -.64], [-.34, -.48], [-.66, -.6]], cape, .04, -.3));
    g.add(mesh(new THREE.SphereGeometry(.5, 28, 12, 0, 7, 0, 1.15), dark, 0, .1));
    for (const s of [-1, 1]) { const h = mesh(new THREE.ConeGeometry(.12, .42, 14), dark, s * .32, .62, 0); h.rotation.z = -s * .35; g.add(h); }
    g.add(flat([[-.42, .3], [0, .2], [.42, .3], [.4, .06], [.18, .0], [0, .08], [-.18, 0], [-.4, .06]], dark, .05, .4));
    g.add(mesh(sph(.075), gold, 0, -.18, .44));
  } else if (i === 1) {
    g.add(mesh(new THREE.SphereGeometry(.495, 28, 12, 0, 7, 0, 1.12), dark, 0, .1));
    g.add(mesh(new THREE.SphereGeometry(.495, 28, 12, 0, 7, 1.75, .75), dark, 0, .1));
    const red = mat('#ff2f55'); const b = mesh(new THREE.TorusGeometry(.455, .05, 8, 32), red, 0, .32, 0); b.rotation.x = Math.PI / 2; g.add(b);
    for (const s of [0, 1]) { const t = flat([[0, -.05], [.4, -.12], [.34, 0], [.42, .08], [0, .05]], red, .03); t.position.set(.42, .32, 0); t.rotation.z = -.5 + s * .55; g.add(t); }
    const k = flat([[-.035, -.5], [.035, -.5], [.035, .55], [0, .62], [-.035, .55]], steel, .03, -.42); k.rotation.z = .75; g.add(k);
  } else if (i === 2) {
    const hair = mat('#cfd6ea'), coat = mat('#c3cbe4');
    for (let k = 0; k < 9; k++) { const a = -1.35 + k * .3375, h = mesh(new THREE.ConeGeometry(.13, .42, 8), hair, Math.sin(a) * .5, .12 + Math.cos(a) * .5, -.05); h.rotation.z = -a; g.add(h); }
    const rim = mat('#c98a3a', { metalness: .6 }), lens = mat('#b7ff4a', { emissive: '#8dff00', emissiveIntensity: .5, transparent: true, opacity: .55 });
    for (const s of [-1, 1]) { g.add(mesh(new THREE.TorusGeometry(.165, .045, 10, 26), rim, s * .19, .17, .45)); const l = mesh(new THREE.CircleGeometry(.15, 24), lens, s * .19, .17, .52); l.castShadow = false; g.add(l); }
    for (const s of [-1, 1]) g.add(flat([[s * .04, -.22], [s * .42, -.05], [s * .44, -.42], [s * .1, -.52]], coat, .05, .24));
  } else if (i === 3) {
    const iron = mat('#4a4f68', { metalness: .3, roughness: .42 });
    g.add(mesh(new THREE.SphereGeometry(.51, 28, 12, 0, 7, 0, 1.2), iron, 0, .1));
    g.add(flat([[-.44, .02], [-.1, .02], [0, .1], [.1, .02], [.44, .02], [.3, -.26], [0, -.4], [-.3, -.26]], iron, .06, .34));
    g.add(flat([[-.045, .55], [.045, .55], [.045, .1], [-.045, .1]], gold, .05, .43));
    const pl = mat('#e8233f'); for (let k = 0; k < 5; k++) g.add(mesh(sph(.15 - k * .018), pl, k * .1, .68 + Math.sin(k * .8) * .08, -.05 - k * .03));
    const sh = mesh(new THREE.CylinderGeometry(.24, .24, .07, 6), iron, -.5, -.18, .3); sh.rotation.x = Math.PI / 2; g.add(sh, mesh(sph(.09), gold, -.5, -.18, .36));
  } else if (i === 4) {
    const cloth = mat('#33206b', { side: 2 }); const hat = mesh(new THREE.ConeGeometry(.36, .72, 24), cloth, 0, .74, 0); hat.rotation.z = -.12; g.add(hat);
    const br = mesh(new THREE.CylinderGeometry(.6, .6, .05, 30), cloth, 0, .42, .02); br.rotation.x = .28; g.add(br);
    const bd = mesh(new THREE.TorusGeometry(.345, .045, 8, 28), gold, 0, .47, 0); bd.rotation.x = Math.PI / 2; g.add(bd);
    for (const s of [-1, 1]) g.add(flat([[s * .1, -.36], [s * .4, -.22], [s * .66, .24], [s * .5, -.3], [s * .3, -.48]], cloth, .06, .1));
    const st = mesh(new THREE.CylinderGeometry(.03, .03, .9), gold, .58, -.1, .25); g.add(st, mesh(sph(.12), mat('#8dff5a', { emissive: '#5dff20', emissiveIntensity: 1.2 }), .58, .4, .25));
  } else {
    const cap = mesh(new THREE.BoxGeometry(.98, .3, .8), steel, 0, .47, 0); g.add(cap);
    for (const s of [-1, 1]) { const e = mesh(new THREE.CylinderGeometry(.15, .15, .14, 18), steel, s * .5, .14, 0); e.rotation.z = Math.PI / 2; g.add(e); }
    g.add(mesh(new THREE.CylinderGeometry(.02, .02, .3), steel, .28, .76, 0), mesh(sph(.07), mat('#ff3b4e', { emissive: '#ff1030', emissiveIntensity: 1.6 }), .28, .93, 0));
    g.add(mesh(new THREE.BoxGeometry(.4, .34, .1), mat('#e61f3c', { emissive: '#ff1030', emissiveIntensity: .9 }), .2, .17, .46));
    g.add(flat([[-.36, -.14], [.36, -.14], [.24, -.42], [-.24, -.42]], steel, .06, .3), mesh(sph(.075), mat('#6ff3ff', { emissive: '#3be8ff', emissiveIntensity: 1.5 }), 0, -.27, .4));
  }
  return g;
}

export type Mood = 'normal' | 'frozen' | 'dazed';
export type GhostModel = ReturnType<typeof makeGhost>;
export function makeGhost(i: number, suited: boolean) {
  const root = new THREE.Group(), inner = new THREE.Group(), { color } = GHOSTS[i]; root.add(inner);
  // A wisp: round head tapering into one swaying tail
  const prof = [[0, .56], [.14, .545], [.28, .49], [.39, .39], [.455, .25], [.47, .1], [.455, -.05], [.41, -.2], [.34, -.33], [.25, -.45], [.16, -.56], [.08, -.66], [0, -.74]].reverse().map(p => new THREE.Vector2(p[0], p[1]));
  const geo = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(30), 26); geo.computeVertexNormals();
  const base = geo.attributes.position.array.slice(), skin = mat(color, { emissive: color, emissiveIntensity: .12 });
  const body = mesh(geo, skin); inner.add(body);
  const hands = [-1, 1].map(s => { const h = mesh(sph(.12), skin, s * .52, -.12, .16); inner.add(h); return h; });
  const white = mat('#fffdf5', { roughness: .15, emissive: '#ffffff', emissiveIntensity: .25 }), black = mat('#160f2e', { roughness: .1 }), pupils: [THREE.Mesh, number][] = [];
  const face = new THREE.Group();
  for (const s of [-1, 1]) {
    const e = mesh(sph(.14), white, s * .18, .16, .385); e.scale.set(.86, 1.15, .6); e.castShadow = false; face.add(e);
    const p = mesh(sph(.072), black, s * .18, .15, .465); p.castShadow = false; inner.add(p); pupils.push([p, s]);
    const b = mesh(new THREE.CapsuleGeometry(.033, .17, 4, 8), black, s * .19, .345, .4); b.rotation.z = Math.PI / 2 + s * .38; b.castShadow = false; face.add(b);
  }
  inner.add(fuse(face));
  const suit = fuse(costume(i)); suit.visible = suited; inner.add(suit);
  // Chains wrapped around a frozen ghost
  const links: THREE.BufferGeometry[] = [], o = new THREE.Object3D();
  for (const [y, r, tilt] of [[-.1, .5, .1], [-.36, .37, -.12]]) {
    const n = Math.round(r * 32);
    for (let k = 0; k < n; k++) {
      const a = k / n * Math.PI * 2;
      o.position.set(Math.cos(a) * r, y + Math.cos(a) * tilt, Math.sin(a) * r);
      o.scale.x = 1.3;
      o.rotation.set(k % 2 ? 1.2 : 0, -a + Math.PI / 2, 0, 'YXZ');
      o.updateMatrix();
      links.push(new THREE.TorusGeometry(.075, .026, 6, 12).applyMatrix4(o.matrix));
    }
  }
  const chains = mesh(mergeGeometries(links), mat('#d5ecff', { metalness: .8, roughness: .25, emissive: '#68c8ff', emissiveIntensity: .3 }));
  chains.visible = false; inner.add(chains);
  // Stars circling the head of a ghost that has just lost its suit
  const star = Array.from({ length: 10 }, (_, k): [number, number] => { const r = k % 2 ? .07 : .16, a = k * Math.PI / 5 + Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
  const gold = mat('#ffd84a', { emissive: '#ffb400', emissiveIntensity: .8 }), stars = new THREE.Group();
  for (let k = 0; k < 3; k++) { const s = flat(star, gold, .03); s.castShadow = false; stars.add(s); }
  stars.visible = false; root.add(stars);
  const sc = new THREE.Color(color), tint = { normal: sc, frozen: sc.clone().lerp(new THREE.Color('#a8e2ff'), .6), dazed: sc.clone().lerp(new THREE.Color('#ffffff'), .5) };
  return {
    root, inner, suit, chains, skin, color,
    look(dx: number, dy: number) { for (const [p, s] of pupils) { p.position.x = s * .18 + dx * .05; p.position.y = .15 + dy * .06; } },
    mood(m: Mood) { chains.visible = m === 'frozen'; stars.visible = m === 'dazed'; skin.color.copy(tint[m]); skin.emissive.copy(tint[m]); },
    spinStars(t: number) { stars.children.forEach((s, k) => { const a = t * 5 + k * Math.PI * 2 / 3; s.position.set(Math.cos(a) * .52, .56 + Math.sin(a) * .13, .35 - Math.sin(a) * .3); s.rotation.z = t * 3; }); },
    animate(t: number, shake = 0) {
      const a = geo.attributes.position.array;
      for (let v = 0; v < a.length; v += 3) { const y = base[v + 1], k = Math.max(0, -.1 - y); a[v] = base[v] + Math.sin(t * 7 + y * 6) * k * k * .75; }
      geo.attributes.position.needsUpdate = true;
      inner.position.y = Math.sin(t * 4) * .035; inner.position.x = shake * Math.sin(t * 70) * .05;
      hands.forEach((h, n) => { h.position.y = -.12 + Math.sin(t * 6 + n * 2.4) * .06; });
    },
  };
}

/** Power symbol drawn on a transparent canvas, shared by the 3D tokens and the menus. */
export function drawPowerIcon(kind: Power) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128;
  const x = cv.getContext('2d')!, color = POWER_COLOR[kind];
  x.translate(64, 64); x.strokeStyle = color; x.lineWidth = 10; x.lineCap = 'round';
  if (kind === 'laser') { x.rotate(-.78); x.lineWidth = 17; x.beginPath(); x.moveTo(-34, 0); x.lineTo(36, 0); x.stroke(); x.strokeStyle = '#fff'; x.lineWidth = 6; x.stroke(); }
  if (kind === 'invisible') { x.setLineDash([13, 15]); x.beginPath(); x.moveTo(0, 0); x.arc(0, 0, 36, .6, 5.68); x.closePath(); x.stroke(); }
  if (kind === 'freeze') for (const s of [-1, 1]) { x.save(); x.rotate(-.7); x.beginPath(); x.ellipse(s * 19, 0, 24, 14, 0, 0, 7); x.stroke(); x.restore(); }
  return cv;
}
export function makePickup(kind: Power) {
  const g = new THREE.Group();
  const hex = mesh(new THREE.CylinderGeometry(.46, .46, .16, 6), new THREE.MeshLambertMaterial({ color: '#171a3d' })); hex.rotation.x = Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(.45, .05, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(POWER_COLOR[kind]).multiplyScalar(1.3) }), 0, 0, .06); rim.rotation.z = Math.PI / 6;
  const map = new THREE.CanvasTexture(drawPowerIcon(kind)); map.colorSpace = THREE.SRGBColorSpace;
  const icon = new THREE.Mesh(new THREE.PlaneGeometry(.76, .76), new THREE.MeshBasicMaterial({ map, transparent: true })); icon.position.z = .1;
  g.add(hex, rim, icon);
  return g;
}
export function makeFruit(kind: Fruit) {
  const g = new THREE.Group(), green = mat('#53d13f');
  const leaf = (x: number, y: number, turn = 0) => { const l = mesh(sph(.14), green, x, y, 0); l.scale.set(1.2, .5, .4); l.rotation.z = turn; g.add(l); };
  const stem = (x: number, y: number, length: number) => g.add(mesh(new THREE.CylinderGeometry(.028, .028, length, 6), green, x, y, 0));
  switch (kind) {
    case 'cherry': {
      const red = mat('#ff2946', { roughness: .15 });
      g.add(mesh(sph(.21), red, -.19, -.14, 0), mesh(sph(.21), red, .19, -.2, .04));
      for (const s of [-1, 1]) {
        const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * .19, 0, 0), new THREE.Vector3(s * .12, .25, 0), new THREE.Vector3(.1, .38, 0));
        g.add(mesh(new THREE.TubeGeometry(c, 8, .025, 6), green));
      }
      leaf(.24, .38);
      break;
    }
    case 'strawberry': {
      const prof = [[0, -.42], [.1, -.36], [.24, -.14], [.31, .06], [.27, .2], [.14, .26], [0, .27]].map(p => new THREE.Vector2(p[0], p[1])), seed = mat('#ffe08a');
      g.add(mesh(new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(18), 20), mat('#ff2f4c', { roughness: .25 })));
      for (const [x, y, z] of [[-.12, .1, .27], [.12, .1, .27], [0, -.04, .27], [-.1, -.17, .2], [.1, -.17, .2]]) g.add(mesh(sph(.026, 6, 5), seed, x, y, z));
      leaf(-.14, .28, .35); leaf(.14, .28, -.35); stem(0, .36, .16);
      break;
    }
    case 'orange':
      g.add(mesh(sph(.34), mat('#ff9416', { roughness: .5 }), 0, -.06, 0));
      stem(0, .32, .12); leaf(.15, .36, .2);
      break;
    case 'grapes': {
      const purple = mat('#a04dff', { roughness: .2 });
      [3, 2, 1].forEach((n, row) => { for (let k = 0; k < n; k++) g.add(mesh(sph(.145), purple, (k - (n - 1) / 2) * .25, .12 - row * .21, (row % 2) * .06)); });
      stem(0, .32, .2); leaf(.15, .36, .2);
      break;
    }
    case 'melon': {
      // A slice: rind, white line, then red flesh with seeds
      const slice = (r: number, color: string, depth: number) => {
        const s = new THREE.Shape(); s.absarc(0, 0, r, Math.PI, Math.PI * 2, false);
        g.add(mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 24 }), mat(color), 0, .2, -depth / 2));
      };
      slice(.5, '#2fae4a', .2); slice(.43, '#eaffd8', .22); slice(.38, '#ff3f58', .24);
      const seed = mat('#2a1220');
      for (const [x, y] of [[-.2, .08], [0, .06], [.2, .08], [-.1, -.07], [.1, -.07]]) g.add(mesh(sph(.03, 6, 5), seed, x, y, .13));
      break;
    }
  }
  return g;
}
