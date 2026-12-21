// Draws a running match: copies MuJoCo body poses onto robot models and bag meshes, plus the driver-station
// tables that hold the match loads.
import * as THREE from 'three';
import { BagMesh } from './bagMesh';
import { modelDetail } from './partLibrary';
import { LOAD_TABLES } from '../game/loader';
import { robotEntry } from '../robots/registry';
import type { RobotVisual } from '../robots/flopVisual';
import type { MatchRunner } from '../modes/runner';
import type { Team } from '../modes/setup';

import { FIELD, IN } from '../types';
import { TIERS } from '../game/field';
import { getSettings } from '../settings';

const ONE = new THREE.Vector3(1, 1, 1);

// Keep detached rigs for a retry. Never clone the groups: poseJoints closes
// over a specific set of meshes. Both drivers must own a distinct rig.
type Rig = { robot: string; detail: ReturnType<typeof modelDetail>; visual: RobotVisual };
const parked: Rig[] = [];
function discardRig({ visual }: Rig) {
  visual.root.traverse(object => {
    const mesh = object as THREE.Mesh;
    if (!mesh.isMesh) return;
    // The chain uses cached part geometry and a private instance buffer.
    if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    else if (!mesh.name.startsWith('part:')) mesh.geometry.dispose();
  });
}

type RobotLayout = {
  robot: string;
  ids: { chassis: number; arm?: number; wheels: Record<string, number>; rollers: Record<string, number> };
  q: { arm?: number; wheels: Record<string, number>; rollers: Record<string, number> };
  joints: Record<string, number>;
};

export interface ViewLayout {
  bags: { color: MatchRunner['bags'][number]['color']; bodies: number[] }[];
  robots: RobotLayout[];
}

export interface ViewFrame {
  xpos: ArrayLike<number>;
  xquat: ArrayLike<number>;
  qpos: ArrayLike<number>;
}

export function describeMatchView(runner: MatchRunner): ViewLayout {
  const { mj, model, bagBodyIds } = runner.sim;
  const qadr = (name: string) => {
    const j = mj.mj_name2id(model, mj.mjtObj.mjOBJ_JOINT.value, name);
    return j >= 0 ? model.jnt_qposadr[j] : undefined;
  };
  return {
    bags: runner.bags.map((bag, i) => ({ color: bag.color, bodies: bagBodyIds[i] })),
    robots: runner.robots.map(rr => {
      const prefix = `robot:${rr.spec.id}:`;
      const joints: Record<string, number> = {};
      for (let j = 0; j < model.njnt; j++) {
        const name: string = mj.mj_id2name(model, mj.mjtObj.mjOBJ_JOINT.value, j) ?? '';
        if (name.startsWith(prefix) && model.jnt_type[j] !== 0) joints[name.slice(prefix.length)] = model.jnt_qposadr[j];
      }
      return {
        robot: rr.slot.robot, ids: rr.ctrl.bodies, joints,
        q: {
          arm: qadr(prefix + 'arm'),
          wheels: Object.fromEntries(rr.spec.wheels.map(w => [w.name, qadr(prefix + 'wheel:' + w.name)!])),
          rollers: Object.fromEntries(rr.spec.rollers.map(r => [r.name, qadr(prefix + 'roller:' + r.name)!])),
        },
      };
    }),
  };
}

export class MatchView {
  readonly group = new THREE.Group();
  private bagMeshes: BagMesh[] = [];
  private bagBodyIds: number[][] = [];
  private robots: (RobotLayout & Rig & { values: Record<string, number> })[] = [];
  private disposed = false;

  private contacts?: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private weave?: boolean;
  private jointFrame?: ArrayLike<number>;
  /** The same joint samples drive local and networked robot audio. */
  audioPose(slot: number, time: number, shots?: number) {
    const robot = this.robots[slot], frame = this.jointFrame;
    if(!robot || !frame) return;
    const values = Object.values(robot.q.wheels);
    return { robot: robot.robot, time, shots, left: frame[values[0]] ?? 0, right: frame[values[values.length-1]] ?? 0,
      arm: frame[robot.joints.arm] ?? 0, carriage: frame[robot.robot === 'xg' ? robot.joints.cata : robot.joints.carriage] ?? 0 };
  }
  private footprints: { body: number; bottom: number; diameter: number }[] = [];
  private contactMatrix = new THREE.Matrix4();
  /** XG's L4 aim marker per robot slot (where the lob comes down; green = on the platform) */
  private aims: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];

  constructor(private runner?: MatchRunner) { this.group.name = 'match'; }

  async build(layout = describeMatchView(this.runner!)) {
    const detail = modelDetail();
    for (let i = parked.length - 1; i >= 0; i--) {
      if (parked[i].detail !== detail) discardRig(parked.splice(i, 1)[0]);
    }
    this.group.add(tables());
    this.bagBodyIds = layout.bags.map(b => b.bodies);
    this.bagMeshes = layout.bags.map(b => { const mesh = new BagMesh(b.color); this.group.add(mesh.mesh); return mesh; });
    for (const robot of layout.robots) {
      const slot = parked.findIndex(r => r.robot === robot.robot && r.detail === detail);
      const visual = slot >= 0 ? parked.splice(slot, 1)[0].visual : await robotEntry(robot.robot).buildVisual!();
      // Guests receive the first pose asynchronously. Never show the old pose.
      visual.root.visible = false;
      this.group.add(visual.root);
      this.robots.push({ ...robot, detail, visual, values: {} });
    }
    for (const bag of layout.bags) this.footprints.push({ body: bag.bodies[0], bottom: .014, diameter: .13 });
    for (const robot of layout.robots) {
      for (const wheel of robotEntry(robot.robot).physics?.wheels ?? []) {
        this.footprints.push({ body: robot.ids.wheels[wheel.name], bottom: wheel.radius, diameter: wheel.radius * 2 });
      }
    }
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(8,12,20,.32)');
    gradient.addColorStop(.48, 'rgba(8,12,20,.16)');
    gradient.addColorStop(1, 'rgba(8,12,20,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
    const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false });
    this.contacts = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, this.footprints.length);
    this.contacts.count = 0;
    this.contacts.frustumCulled = false;
    this.group.add(this.contacts);
    if (this.runner) this.sync();
  }

  sync(frame: ViewFrame = this.runner!.sim.data) {
    const { xpos: xp, xquat: xq, qpos } = frame;
    this.jointFrame = qpos;
    const weave = getSettings().graphics === 'max';
    if (this.weave !== weave) { this.bagMeshes.forEach(b => b.setWeave(weave)); this.weave=weave; }
    this.updateContacts(xp);
    this.bagMeshes.forEach((m, i) => m.update(xp, xq, this.bagBodyIds[i]));
    const put = (o: THREE.Object3D | undefined, b: number | undefined) => {
      if (!o || b === undefined) return;
      o.position.set(xp[3 * b], xp[3 * b + 1], xp[3 * b + 2]);
      o.quaternion.set(xq[4 * b + 1], xq[4 * b + 2], xq[4 * b + 3], xq[4 * b]);
    };
    this.updateAims();
    for (const { visual, ids, q, joints, values } of this.robots) {
      visual.root.visible = true;
      put(visual.chassis, ids.chassis);
      if (visual.poseJoints) {
        for (const name in joints) values[name] = qpos[joints[name]];
        visual.poseJoints(values);
        continue;
      }
      if (visual.mounts) { this.rig(visual, q, qpos); continue; }
      put(visual.arm, ids.arm);
      for (const [n, g] of Object.entries(visual.wheels)) put(g, ids.wheels[n]);
      for (const [n, g] of Object.entries(visual.rollers)) put(g, ids.rollers[n]);
    }
  }

  private updateAims() {
    const runner = this.runner;
    if (!runner?.xgAim) return;
    this.robots.forEach((robot, i) => {
      if (robot.robot !== 'xg') return;
      let ring = this.aims[i];
      const aim = runner.xgAim(i);
      if (!aim) { if (ring) ring.visible = false; return; }
      if (!ring) {
        ring = new THREE.Mesh(new THREE.RingGeometry(1.1 * IN, 1.6 * IN, 32),
          new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthTest: false, side: THREE.DoubleSide }));
        ring.renderOrder = 10;
        ring.name = 'xg-aim';
        this.aims[i] = ring;
        this.group.add(ring);
      }
      ring.visible = true;
      ring.position.set(aim.x, aim.y, aim.z);
      ring.material.color.set(aim.good ? 0x3ddc84 : 0xffb020);
      const s = aim.level === 'L3' ? 1.6 : 1; // L3's target square is bigger
      ring.scale.set(s, s, 1);
    });
  }

  private updateContacts(xp: ArrayLike<number>) {
    const marks = this.contacts;
    if (!marks) return;
    const detail = getSettings().graphics;
    marks.visible = detail === 'nice' || detail === 'ultra' || detail === 'max';
    if (!marks.visible) return;
    let count = 0;
    for (const { body, bottom, diameter } of this.footprints) {
      const x = xp[3 * body], y = xp[3 * body + 1], z = xp[3 * body + 2];
      const dx = FIELD.length / 2 - Math.abs(x), dy = FIELD.width / 2 - Math.abs(y);
      if (Math.min(dx, dy) < diameter / 2) continue;
      let surface = 0;
      if (x * y < 0) for (const tier of TIERS) {
        if (Math.max(dx, dy) + diameter / 2 <= tier.size * IN) surface = tier.z1 * IN;
      }
      const gap = z - bottom - surface;
      const size = diameter * (1 - Math.max(0, gap) / .045);
      if (size <= 0 || gap < -.025) continue;
      this.contactMatrix.makeScale(size, size, 1).setPosition(x, y, surface + .0007);
      marks.setMatrixAt(count++, this.contactMatrix);
    }
    marks.count = count;
    marks.instanceMatrix.needsUpdate = true;
    // All moving contact patches share a single transparent draw call.
  }

  /** Pose arm / wheels / rollers from the chassis pose + joint angles at the model's own measured mounts. */
  private rig(v: RobotVisual, q: { arm?: number; wheels: Record<string, number>; rollers: Record<string, number> }, qpos: ArrayLike<number>) {
    const m = v.mounts!;
    const chassis = new THREE.Matrix4().compose(v.chassis.position, v.chassis.quaternion, ONE);
    const set = (g: THREE.Object3D, mat: THREE.Matrix4) => mat.decompose(g.position, g.quaternion, g.scale);
    // arm joint axis is -Y (positive = front raised); wheels/rollers spin about +Y
    const arm = chassis.clone().multiply(new THREE.Matrix4().makeTranslation(m.pivot.x, m.pivot.y, m.pivot.z))
      .multiply(new THREE.Matrix4().makeRotationY(-(q.arm !== undefined ? qpos[q.arm] : 0)));
    if (v.arm) set(v.arm, arm);
    for (const [n, g] of Object.entries(v.wheels)) {
      const c = m.wheels[n]; if (!c) continue;
      set(g, chassis.clone().multiply(new THREE.Matrix4().makeTranslation(c.x, c.y, c.z)).multiply(new THREE.Matrix4().makeRotationY(q.wheels[n] !== undefined ? qpos[q.wheels[n]] : 0)));
    }
    for (const [n, g] of Object.entries(v.rollers)) {
      const r = m.rollers[n];
      if (!r) { g.visible = false; continue; }
      const base = r.on === 'arm' ? arm : chassis;
      set(g, base.clone().multiply(new THREE.Matrix4().makeTranslation(r.pos.x, r.pos.y, r.pos.z)).multiply(new THREE.Matrix4().makeRotationY(q.rollers[n] !== undefined ? qpos[q.rollers[n]] : 0)));
    }
  }

  /** world position of a robot's chassis (for cameras) */
  robotPose(i: number): { pos: THREE.Vector3; yaw: number; robot: string } | null {
    const v = this.robots[i]?.visual.chassis;
    if (!v) return null;
    const e = new THREE.Euler().setFromQuaternion(v.quaternion, 'ZYX');
    return { pos: v.position.clone(), yaw: e.z, robot: this.robots[i].robot };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    // At most one two-driver lineup stays resident, including its GPU buffers.
    for (const { robot, detail, visual } of this.robots) {
      visual.root.removeFromParent();
      parked.push({ robot, detail, visual });
      if (parked.length > 2) discardRig(parked.shift()!);
    }
    this.robots.length = 0;
    const materials = new Set<THREE.Material>();
    this.group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      if (Array.isArray(mesh.material)) mesh.material.forEach(m => materials.add(m));
      else materials.add(mesh.material);
    });
    materials.forEach(material => material.dispose());
    this.contacts?.material.map?.dispose();
    this.contacts?.dispose();
    this.group.removeFromParent();
  }
}

/** Driver-station tables (dark grey tops on legs) matching the physics boxes in loadTablesMjcf(). */
function tables(): THREE.Group {
  const g = new THREE.Group();
  const top = new THREE.MeshStandardMaterial({ color: 0x2f3236, roughness: 0.7 });
  for (const team of ['red', 'blue'] as Team[]) {
    const T = LOAD_TABLES[team];
    const w = T.max[0] - T.min[0], d = T.max[1] - T.min[1];
    const slab = new THREE.Mesh(new THREE.BoxGeometry(w, d, T.z), top);
    slab.position.set((T.min[0] + T.max[0]) / 2, (T.min[1] + T.max[1]) / 2, T.z / 2);
    slab.receiveShadow = slab.castShadow = true;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.004, 0.012, T.z * 0.3), new THREE.MeshStandardMaterial({ color: team === 'red' ? 0xd42a2a : 0x18a6df, roughness: 0.5 }));
    stripe.position.set(slab.position.x, team === 'red' ? T.min[1] : T.max[1], T.z * 0.8);
    g.add(slab, stripe);
  }
  return g;
}
