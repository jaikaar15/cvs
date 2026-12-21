// The event hall around the field: hall floor and walls, the competition area (dark mat, stanchion fence, driver
// station mats), light trusses with glowing cans over the field, a stage LED wall that shows the match clock and score,
// and bleachers with an instanced crowd along both long sides. All procedural (no downloaded assets), built to cost a
// few dozen draw calls: repeated things are InstancedMeshes, nothing here casts shadows (the sun's shadow map only
// covers the field). Units metres, Z up, field centred at the origin, +X along its 96 in length.
import * as THREE from 'three';
import { FIELD } from '../types';

export type ArenaDetail = 'low' | 'fast' | 'nice' | 'ultra' | 'max';

export interface Arena {
  group: THREE.Group;
  /** crowd density / extras for a Graphics preset */
  setDetail(d: ArenaDetail): void;
  /** LED wall: match clock and alliance score (redrawn only when they change) */
  setScoreboard(s: { mode: string; time: number; score: number; practice: boolean } | null): void;
}

const HALL = { x: 15, y: 12, h: 9 };
const FENCE = { x: 3.0, y: 2.55, h: 1.0, step: 0.95 };
const BLEACHER = { y0: 3.6, rows: 7, rowDepth: 0.55, rowRise: 0.38, length: 10 };
const STAGE_X = 5.6;

function rng(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, repeat?: [number, number]): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d'); if (!c) return null;
  draw(c);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

/** hall floor: dark polished concrete with faint mottling and expansion joints */
function concrete(): THREE.CanvasTexture | null {
  return canvasTexture(512, 512, (c) => {
    c.fillStyle = '#3a3d42'; c.fillRect(0, 0, 512, 512);
    const r = rng(7);
    for (let k = 0; k < 900; k++) {
      const v = 50 + Math.floor(r() * 22);
      c.fillStyle = `rgba(${v},${v + 2},${v + 6},${0.05 + r() * 0.08})`;
      c.beginPath(); c.arc(r() * 512, r() * 512, 4 + r() * 30, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = 'rgba(20,22,26,0.55)'; c.lineWidth = 3; c.strokeRect(0, 0, 512, 512);
  }, [HALL.x * 2 / 4, HALL.y * 2 / 4]);
}

function ledWallTexture(): { tex: THREE.CanvasTexture | null; draw: (s: Parameters<Arena['setScoreboard']>[0]) => void } {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (!cv) return { tex: null, draw: () => {} };
  cv.width = 2048; cv.height = 1024;
  const c = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = (s: Parameters<Arena['setScoreboard']>[0]) => {
    const g = c.createLinearGradient(0, 0, 2048, 1024);
    g.addColorStop(0, '#0b1530'); g.addColorStop(0.5, '#141c3c'); g.addColorStop(1, '#2a0d22');
    c.fillStyle = g; c.fillRect(0, 0, 2048, 1024);
    // pixel grid, like an LED panel
    c.fillStyle = 'rgba(0,0,0,0.22)';
    for (let x = 0; x < 2048; x += 8) c.fillRect(x, 0, 2, 1024);
    for (let y = 0; y < 1024; y += 8) c.fillRect(0, y, 2048, 2);
    // alliance bars
    c.fillStyle = '#e0302f'; c.fillRect(0, 0, 2048, 22);
    c.fillStyle = '#1aa3e6'; c.fillRect(0, 1002, 2048, 22);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffd23a'; c.font = '900 210px system-ui, -apple-system, Segoe UI, sans-serif';
    c.fillText('LEVEL UP', 1024, s ? 230 : 420);
    c.fillStyle = '#c9d4ff'; c.font = '600 64px system-ui, -apple-system, Segoe UI, sans-serif';
    c.fillText('CVS  ·  Crappy Vex Simulator', 1024, s ? 380 : 600);
    if (s) {
      const t = s.practice || !Number.isFinite(s.time) ? 'PRACTICE' : `${Math.floor(Math.max(0, Math.ceil(s.time)) / 60)}:${String(Math.max(0, Math.ceil(s.time)) % 60).padStart(2, '0')}`;
      c.fillStyle = '#ffffff'; c.font = '800 300px ui-monospace, Menlo, monospace';
      c.fillText(t, 700, 680, 1090);
      c.fillStyle = '#9fb0e8'; c.font = '600 56px system-ui, -apple-system, sans-serif';
      c.fillText(s.practice ? 'UNLIMITED LOADS' : s.mode.toUpperCase(), 700, 880, 1080);
      c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(1320, 500, 560, 380);
      c.fillStyle = '#ffd23a'; c.font = '800 260px ui-monospace, Menlo, monospace';
      c.fillText(String(s.score), 1600, 680);
      c.fillStyle = '#9fb0e8'; c.font = '600 56px system-ui, -apple-system, sans-serif';
      c.fillText(s.practice ? 'PRACTICE SCORE' : 'SCORE', 1600, 840, 510);
    }
    tex.needsUpdate = true;
  };
  draw(null);
  return { tex, draw };
}

/** soft additive glow sprite for light cans */
function glowTexture(): THREE.CanvasTexture | null {
  return canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,248,230,1)'); g.addColorStop(0.25, 'rgba(255,240,210,0.55)'); g.addColorStop(1, 'rgba(255,240,210,0)');
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
}

const std = (color: THREE.ColorRepresentation, roughness = 0.7, metalness = 0, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/** matte surfaces that fill most of the screen (floor, walls, bleachers): Lambert is far cheaper per pixel than PBR */
const matte = (color: THREE.ColorRepresentation, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, ...extra });

export function buildArena(): Arena {
  const group = new THREE.Group();
  group.name = 'arena';
  const add = <T extends THREE.Object3D>(o: T, name: string): T => { o.name = `arena:${name}`; group.add(o); return o; };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();

  // ---- hall: floor, walls, ceiling --------------------------------------------------------------------------------
  const floor = add(new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.y * 2), matte(0xffffff, { map: concrete() })), 'floor');
  floor.position.z = -0.004; floor.receiveShadow = true;
  const wallMat = matte(0x1a1e26, { side: THREE.DoubleSide });
  for (const [x, y, w, rz] of [[HALL.x, 0, HALL.y * 2, -Math.PI / 2], [-HALL.x, 0, HALL.y * 2, Math.PI / 2], [0, HALL.y, HALL.x * 2, 0], [0, -HALL.y, HALL.x * 2, Math.PI]] as const) {
    const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(w, HALL.h), wallMat), 'wall');
    wall.position.set(x, y, HALL.h / 2); wall.rotation.set(Math.PI / 2, 0, rz, 'ZXY');
  }
  const ceiling = add(new THREE.Mesh(new THREE.PlaneGeometry(HALL.x * 2, HALL.y * 2), matte(0x0e1117)), 'ceiling');
  ceiling.position.z = HALL.h; ceiling.rotation.x = Math.PI;

  // ---- competition area: dark mat with a white border, driver-station mats -----------------------------------------
  const mat = add(new THREE.Mesh(new THREE.PlaneGeometry(FENCE.x * 2, FENCE.y * 2), matte(0x23262c)), 'mat');
  mat.position.z = -0.002; mat.receiveShadow = true;
  const border = add(new THREE.Mesh(new THREE.RingGeometry(0.99, 1, 4, 1), std(0xe8e8e8, 0.6)), 'mat-border');
  border.rotation.z = Math.PI / 4; border.scale.set(FENCE.x * Math.SQRT2, FENCE.y * Math.SQRT2, 1); border.position.z = -0.0015;
  for (const [team, s, col] of [['red', -1, 0x7a1c22], ['blue', 1, 0x163f66]] as const) {
    const ds = add(new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.75), matte(col)), `driver-station-${team}`);
    ds.position.set(0, s * (FIELD.width / 2 + 1.05), -0.001); ds.receiveShadow = true;
  }

  // ---- stanchion fence (posts + belt) around the competition area --------------------------------------------------
  const posts: THREE.Vector3[] = [];
  for (const sy of [-1, 1]) for (let x = -FENCE.x; x <= FENCE.x + 1e-6; x += (2 * FENCE.x) / Math.round((2 * FENCE.x) / FENCE.step)) posts.push(new THREE.Vector3(x, sy * FENCE.y, 0));
  for (const sx of [-1, 1]) for (let y = -FENCE.y + FENCE.step; y < FENCE.y - 0.3; y += FENCE.step) posts.push(new THREE.Vector3(sx * FENCE.x, y, 0));
  const postMesh = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.025, 0.025, FENCE.h, 10).rotateX(Math.PI / 2).translate(0, 0, FENCE.h / 2),
    std(0xb8bcc4, 0.3, 0.9), posts.length), 'fence-posts');
  const baseMesh = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.18, 0.03, 18).rotateX(Math.PI / 2).translate(0, 0, 0.015),
    std(0x24272c, 0.5, 0.6), posts.length), 'fence-bases');
  posts.forEach((p, i) => { m4.makeTranslation(p.x, p.y, 0); postMesh.setMatrixAt(i, m4); baseMesh.setMatrixAt(i, m4); });
  const beltMat = std(0x1c3f8f, 0.6);
  for (const [len, x, y, rz] of [[FENCE.x * 2, 0, FENCE.y, 0], [FENCE.x * 2, 0, -FENCE.y, 0], [FENCE.y * 2, FENCE.x, 0, Math.PI / 2], [FENCE.y * 2, -FENCE.x, 0, Math.PI / 2]] as const) {
    const belt = add(new THREE.Mesh(new THREE.BoxGeometry(len, 0.006, 0.05), beltMat), 'fence-belt');
    belt.position.set(x, y, FENCE.h - 0.06); belt.rotation.z = rz;
  }

  // ---- stage + LED wall behind the red driver-station tables (+X) ---------------------------------------------------
  const stage = add(new THREE.Mesh(new THREE.BoxGeometry(1.6, 8, 0.5), std(0x15181e, 0.6)), 'stage');
  stage.position.set(STAGE_X + 0.8, 0, 0.25);
  const stageLip = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 8, 0.06), std(0xffd23a, 0.4, 0, { emissive: 0xffb400, emissiveIntensity: 0.6 })), 'stage-lip');
  stageLip.position.set(STAGE_X + 0.01, 0, 0.47);
  const led = ledWallTexture();
  const screen = add(new THREE.Mesh(new THREE.PlaneGeometry(6.4, 3.2), new THREE.MeshBasicMaterial({ map: led.tex, color: 0xe4e7ec, toneMapped: false })), 'led-wall');
  screen.position.set(STAGE_X + 1.4, 0, 0.5 + 1.75); screen.rotation.set(Math.PI / 2, 0, -Math.PI / 2, 'ZXY');
  const frame = add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 6.6, 3.4), std(0x0b0d11, 0.5, 0.4)), 'led-frame');
  frame.position.set(STAGE_X + 1.48, 0, 0.5 + 1.75);
  // banner wall on the far side (-X)
  const banner = add(new THREE.Mesh(new THREE.PlaneGeometry(9, 2.2), new THREE.MeshBasicMaterial({
    toneMapped: false,
    map: canvasTexture(2048, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 2048, 0); g.addColorStop(0, '#b3202a'); g.addColorStop(0.5, '#151a2a'); g.addColorStop(1, '#1576b8');
      c.fillStyle = g; c.fillRect(0, 0, 2048, 512);
      c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '900 170px system-ui, -apple-system, sans-serif';
      c.fillText('LEVEL UP  ·  2026–27', 1024, 270);
    }),
  })), 'banner');
  banner.position.set(-HALL.x + 0.05, 0, 4.2); banner.rotation.set(Math.PI / 2, 0, Math.PI / 2, 'ZXY');

  // ---- light trusses over the field with glowing cans --------------------------------------------------------------
  const trussMat = std(0x9aa0a8, 0.35, 0.85);
  const chords: THREE.Matrix4[] = [];
  const TRUSS_Z = 4.4, TRUSS_LEN = 9;
  for (const ty of [-1.9, 1.9]) {
    for (const [dy, dz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) chords.push(new THREE.Matrix4().compose(v.set(0, ty + dy, TRUSS_Z + dz), q.identity(), sc.set(TRUSS_LEN, 1, 1)));
    for (let x = -TRUSS_LEN / 2; x <= TRUSS_LEN / 2; x += 0.6) {
      for (const [dy, dz, rx] of [[0, -0.15, 0], [0, 0.15, 0], [-0.15, 0, Math.PI / 2], [0.15, 0, Math.PI / 2]] as const) {
        q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), rx);
        chords.push(new THREE.Matrix4().compose(v.set(x, ty + dy, TRUSS_Z + dz), q.clone(), sc.set(0.03, 10, 1))); // 0.3 m cross member
      }
    }
  }
  const chordGeo = new THREE.BoxGeometry(1, 0.03, 0.03);
  const truss = add(new THREE.InstancedMesh(chordGeo, trussMat, chords.length), 'truss');
  chords.forEach((m, i) => truss.setMatrixAt(i, m));
  const cans: THREE.Vector3[] = [];
  for (const ty of [-1.9, 1.9]) for (let k = 0; k < 7; k++) cans.push(new THREE.Vector3(-3 + k, ty, TRUSS_Z - 0.32));
  const canMesh = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.13, 0.32, 16).rotateX(Math.PI / 2), std(0x1b1d22, 0.4, 0.6), cans.length), 'light-cans');
  const lensMesh = add(new THREE.InstancedMesh(new THREE.CircleGeometry(0.1, 20).rotateX(Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xfff3dc, toneMapped: false }), cans.length), 'light-lenses');
  cans.forEach((p, i) => {
    canMesh.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z));
    lensMesh.setMatrixAt(i, m4.makeTranslation(p.x, p.y, p.z - 0.165));
  });
  const glowTex = glowTexture();
  const glows = new THREE.Group(); glows.name = 'arena:glows';
  for (const p of cans) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff1d6, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    s.position.set(p.x, p.y, p.z - 0.2); s.scale.set(0.59, 0.59, 1);
    glows.add(s);
  }
  group.add(glows);
  // Thin diffraction streaks belong to the visible fixtures; depth testing
  // keeps them behind trusses and other foreground geometry.
  const streaks = new THREE.Group();
  const streakMap = canvasTexture(192,192,c => {
    const g = c.createRadialGradient(96,96,0,96,96,95);
    g.addColorStop(0,'rgba(255,249,229,.86)'); g.addColorStop(.28,'rgba(255,237,205,.34)'); g.addColorStop(1,'rgba(255,237,205,0)');
    c.fillStyle=g; c.fillRect(0,0,192,192);
  });
  const flare = new THREE.SpriteMaterial({map:streakMap,blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,opacity:.65});
  const cross = flare.clone(); cross.rotation=Math.PI/2; cross.opacity=.30;
  for (const lamp of cans) for(const material of [flare,cross]) {
    const ray = new THREE.Sprite(material);
    ray.position.copy(lamp); ray.position.z-=.22;
    ray.scale.set(material===flare ? .85 : .45,.025,1);
    streaks.add(ray);
  }
  group.add(streaks);

  // ---- bleachers + crowd (both long sides) -------------------------------------------------------------------------
  const tierMat = matte(0x2b2f37);
  const seatMat = matte(0x33435b);
  for (const s of [-1, 1]) {
    for (let r = 0; r < BLEACHER.rows; r++) {
      const y = s * (BLEACHER.y0 + r * BLEACHER.rowDepth + BLEACHER.rowDepth / 2), z = (r + 1) * BLEACHER.rowRise;
      const tier = add(new THREE.Mesh(new THREE.BoxGeometry(BLEACHER.length, BLEACHER.rowDepth, z), tierMat), 'bleacher');
      tier.position.set(0, y, z / 2);
      const seat = add(new THREE.Mesh(new THREE.BoxGeometry(BLEACHER.length, 0.3, 0.04), seatMat), 'bleacher-seat');
      seat.position.set(0, y + s * 0.08, z + 0.02);
    }
    const rail = add(new THREE.Mesh(new THREE.BoxGeometry(BLEACHER.length, 0.03, 0.03), std(0xb8bcc4, 0.3, 0.9)), 'bleacher-rail');
    rail.position.set(0, s * (BLEACHER.y0 - 0.05), 0.95);
  }
  const people: { x: number; y: number; z: number; colour: THREE.Color; h: number; lean: number }[] = [];
  const r = rng(42);
  const shirts = ['#d8333a', '#1c8fd6', '#f2c230', '#e9e9ea', '#2d2f35', '#3f7d4f', '#7a4aa8', '#e06a2c', '#5a6170'];
  for (const s of [-1, 1]) for (let row = 0; row < BLEACHER.rows; row++) {
    for (let x = -BLEACHER.length / 2 + 0.3; x < BLEACHER.length / 2 - 0.3; x += 0.48 + r() * 0.12) {
      if (r() < 0.22) continue; // empty seats
      // supporters lean toward their alliance's colours on each side
      const pick = r() < 0.35 ? (s < 0 ? 0 : 1) : Math.floor(r() * shirts.length);
      people.push({ x: x + (r() - 0.5) * 0.08, y: s * (BLEACHER.y0 + row * BLEACHER.rowDepth + BLEACHER.rowDepth / 2 + 0.06), z: (row + 1) * BLEACHER.rowRise + 0.04,
        colour: new THREE.Color(shirts[pick]), h: 0.95 + r() * 0.15, lean: (r() - 0.5) * 0.25 });
    }
  }
  const bodyGeo = new THREE.CapsuleGeometry(0.15, 0.32, 4, 10).rotateX(Math.PI / 2);
  const headGeo = new THREE.SphereGeometry(0.1, 12, 10);
  const crowdBodies = add(new THREE.InstancedMesh(bodyGeo, matte(0xd3d4d9), people.length), 'crowd-bodies');
  const crowdHeads = add(new THREE.InstancedMesh(headGeo, matte(0xd3d4d9), people.length), 'crowd-heads');
  const skins = ['#f1c9a5', '#d9a47c', '#a86f4c', '#7a4b2f', '#e8b896'].map((c) => new THREE.Color(c));
  people.forEach((p, i) => {
    q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), p.lean);
    crowdBodies.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z + 0.32 * p.h), q, sc.set(1, 1, p.h)));
    crowdBodies.setColorAt(i, p.colour);
    crowdHeads.setMatrixAt(i, m4.compose(v.set(p.x, p.y, p.z + 0.68 * p.h), q.identity(), sc.set(1, 1, 1.12)));
    crowdHeads.setColorAt(i, skins[i % skins.length]);
  });

  // nothing in the hall casts shadows (the sun's shadow camera only covers the field); bounds fixed for culling
  group.traverse((o) => { o.castShadow = false; if ((o as THREE.Mesh).isMesh && o !== floor && o !== mat) o.receiveShadow = false; });
  for (const im of [postMesh, baseMesh, truss, canMesh, lensMesh, crowdBodies, crowdHeads]) im.computeBoundingSphere();

  let last = '';
  return {
    group,
    setDetail(d) {
      const crowd = d !== 'low';
      crowdBodies.visible = crowdHeads.visible = crowd;
      glows.visible = d === 'nice' || d === 'ultra' || d === 'max';
      streaks.visible = d === 'max';
      crowdBodies.count = crowdHeads.count = d === 'fast' ? Math.floor(people.length / 2) : people.length;
    },
    setScoreboard(s) {
      const key = s ? `${s.mode}|${s.practice || !Number.isFinite(s.time) ? 'p' : Math.ceil(Math.max(0, s.time))}|${s.score}` : '';
      if (key === last) return;
      last = key;
      led.draw(s);
    },
  };
}
