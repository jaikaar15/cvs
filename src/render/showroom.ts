import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { placeStowed, type RobotVisual } from '../robots/flopVisual';
import { buildRobohivePreview } from '../robots/robohiveVisual';
import type { RobohivePreview } from '../robots/robohivePreview';
import { robotEntry } from '../robots/registry';
import { modelDetail } from './partLibrary';

// The lobby borrows the match renderer only while the arena is hidden. Still views
// cost no animation frames. The 2D destination keeps its contents between draws.
export type StudioContext = { renderer: THREE.WebGLRenderer; environment: THREE.Texture };
type DisplayRobot = RobotVisual & Partial<Pick<RobohivePreview, 'stepCenter' | 'setBuildStep'>>;
const models = new Map<string, Promise<DisplayRobot>>();
let detail: string | undefined;
function loadModel(id: string) {
  if (detail !== modelDetail()) {
    models.clear();
    detail = modelDetail();
  }
  if (!models.has(id)) {
    const promise = id === 'robohive' ? buildRobohivePreview() : robotEntry(id).buildVisual!();
    models.set(id, promise);
    void promise.catch(() => {
      if (models.get(id) === promise) models.delete(id);
    });
  }
  return models.get(id)!;
}

// A translucent instrument dial in the robot's ground plane. Its scale follows
// the footprint, so the wheel contact patch stays grounded as the driver orbits.
function dial() {
  const c = document.createElement('canvas');
  c.width = c.height = 1536;
  const ctx = c.getContext('2d')!;
  ctx.translate(768, 768);
  const radial = (r: number, stops: [number, string][]) => {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [pos, col] of stops) g.addColorStop(pos, col);
    ctx.fillStyle = g;
    ctx.fillRect(-r, -r, 2 * r, 2 * r);
  };
  radial(760, [
    [0, '#19436a99'],
    [0.76, '#0a233d88'],
    [0.84, '#087bce30'],
    [1, '#0c7de000'],
  ]);
  function arc(r: number, width: number, colour: string, a = 0, len = Math.PI * 2) {
    ctx.beginPath();
    ctx.arc(0, 0, r, a, a + len);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  arc(545, 2, '#8dccff44');
  arc(621, 2, '#76d6ff91');
  arc(668, 1.5, '#70bcff66');
  for (let i = 0; i < 120; i++) {
    const a = (Math.PI * i) / 60;
    arc(i % 5 ? 644 : 641, i % 5 ? 7 : 16, i % 5 ? '#72b2e978' : '#91d9ffe0', a, 0.003);
  }
  ctx.shadowColor = '#008aff';
  ctx.shadowBlur = 16;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    arc(621, 6, '#54dfff', a + 0.07, 0.55);
    arc(621, 6, '#f0fcff', a, 0.045);
  }
  ctx.shadowBlur = 0;
  ctx.scale(1, 0.76);
  radial(472, [
    [0, '#00030afe'],
    [0.55, '#00030ad9'],
    [0.8, '#00030a7a'],
    [1, '#00030a00'],
  ]);
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  );
}

export class Showroom {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.003, 8);
  private controls: OrbitControls;
  private stage = dial();
  private model?: DisplayRobot;
  private center = new THREE.Vector3();
  private distance = 1;
  private frame = 0;
  private version = 0;
  private observer: ResizeObserver;
  private id = '';
  private step = 258;
  private pendingFocus = false;
  private destroyed = false;
  private size = new THREE.Vector3();
  private target: HTMLCanvasElement;
  private context: StudioContext;

  constructor(context: StudioContext, target: HTMLCanvasElement) {
    this.context = context;
    this.target = target;
    this.scene.environment = context.environment;
    this.scene.environmentIntensity = 0.44;
    const key = new THREE.DirectionalLight(0xfff6ed, 1.63);
    key.position.set(2, -3, 4);
    const rim = new THREE.DirectionalLight(0x97dbff, 1.95);
    rim.position.set(-2, 2, 2.4);
    const side = new THREE.DirectionalLight(0xb2ceff, 0.4);
    side.position.set(-2, -1, 0.25);
    this.scene.add(key, rim, side, new THREE.HemisphereLight(0xeffaff, 0x5173a1, 0.46), this.stage);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0.7, -1, 0.45);
    this.controls = new OrbitControls(this.camera, target);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.01;
    this.controls.minDistance = 0.045;
    this.controls.maxDistance = 3;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener('change', this.invalidate);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(target);
  }

  async show(id: string) {
    if (this.id === id && this.model) return;
    const version = ++this.version;
    this.id = id;
    this.target.dataset.robot = '';
    if (this.model) this.model.root.removeFromParent();
    this.model = undefined;
    const model = await loadModel(id);
    if (this.destroyed || version !== this.version) return;
    this.model = model;
    if (id === 'flop') placeStowed(model, 0, 0, 0);
    else model.poseJoints?.({});
    model.setBuildStep?.(258);
    this.scene.add(model.root);
    const box = new THREE.Box3().setFromObject(model.root);
    box.getCenter(this.center);
    box.getSize(this.size);
    this.stage.position.copy(this.center);
    this.stage.position.z = box.min.z - 0.0008;
    this.stage.scale.setScalar(Math.max(this.size.x, this.size.y) * 1.75);
    this.resize();
    this.displayStep(this.step, this.pendingFocus);
    this.target.dataset.robot = id;
    this.invalidate();
  }

  private resize() {
    const w = this.target.clientWidth,
      h = this.target.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const s = this.size;
    const height = Math.max(s.z * 0.95 + Math.hypot(s.x, s.y) * 0.42, (Math.max(s.x, s.y) * 1.84) / this.camera.aspect);
    this.distance = (height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))) * 1.22;
    if (this.model) {
      this.reset();
      if (this.step < 30 || this.pendingFocus) this.focusStep();
    }
  }

  reset = () => {
    const position = new THREE.Vector3(0.78, -1, 0.43).normalize().multiplyScalar(this.distance);
    this.controls.target.copy(this.center);
    this.camera.position.copy(this.center).add(position);
    this.controls.update();
    this.invalidate();
  };

  zoom(factor: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance));
    this.camera.position.copy(this.controls.target).add(offset);
    this.controls.update();
  }

  displayStep(step: number, focus = false) {
    const previous = this.step;
    this.step = step;
    this.pendingFocus = focus;
    this.model?.setBuildStep?.(step);
    this.stage.visible = step === 258;
    if (focus || (step < 30 && (step === 1 || previous >= 30))) this.focusStep();
    else if (previous < 30 && step >= 30) this.reset();
    this.invalidate();
  }

  focusStep() {
    const center = this.model?.stepCenter?.(this.step);
    if (!center) return this.reset();
    const direction = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(direction, this.distance * 0.43);
    this.controls.update();
  }

  private invalidate = () => {
    if (this.destroyed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  };

  private draw() {
    if (!this.model || !this.target.isConnected) return;
    const { renderer } = this.context;
    const output = this.target;
    const w = output.clientWidth,
      h = output.clientHeight;
    if (!w || !h) return;
    const ratio = renderer.getPixelRatio();
    const viewport = renderer.getViewport(new THREE.Vector4());
    const shadows = renderer.shadowMap.enabled;
    const clear = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha();
    // Downsample the still preview when the arena has spare pixels. Use one
    // scale for both axes so narrow and short windows keep the same proportions.
    const scale = Math.min(Math.max(ratio, 1.8), renderer.domElement.width / w, renderer.domElement.height / h);
    const width = Math.max(1, Math.floor(w * scale)),
      height = Math.max(1, Math.floor(h * scale));
    if (output.width !== width || output.height !== height) {
      output.width = width;
      output.height = height;
    }
    try {
      renderer.setClearColor(0x000000, 0);
      renderer.shadowMap.enabled = false;
      renderer.setViewport(0, 0, width / ratio, height / ratio);
      renderer.render(this.scene, this.camera);
      const ctx = output.getContext('2d')!;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(renderer.domElement, 0, renderer.domElement.height - height, width, height, 0, 0, width, height);
    } finally {
      renderer.setViewport(viewport);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.enabled = shadows;
    }
  }

  destroy() {
    this.destroyed = true;
    this.observer.disconnect();
    this.controls.dispose();
    cancelAnimationFrame(this.frame);
    this.stage.material.map?.dispose();
    this.stage.material.dispose();
    this.stage.geometry.dispose();
    this.model?.root.removeFromParent();
  }
}
