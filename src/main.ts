import { replayPanel } from './ui/replay';
import { ReplayBuffer } from './modes/replay';
import { shotTrail } from './render/shotTrail';
import { drillTarget, practiceDrill } from './modes/practice';
import { h } from './ui/dom';
import { maxArenaFinish } from './render/maxFinish';
import { MetalField, hasMetalField } from './render/metalField';
import { addFieldCad } from './render/fieldCad';
// CVS entry: renderer + field, then matches run by MatchRunner (physics, loader, referee) and drawn by MatchView.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildFieldMeshes } from './game/field';
import * as Field from './game/field';
import { MatchRunner } from './modes/runner';
import { defaultSetup, MODE_INFO, type MatchLiveState, type MatchResult, type MatchSetup, type Team } from './modes/setup';
import { MatchView, describeMatchView } from './render/matchView';
import { CameraRig, CAMERA_LABEL } from './render/cameras';
import { setModelDetail, setPartFinish } from './render/partLibrary';
import { SHADOW_LAYER } from './render/meshOptimize';
import { buildArena } from './render/arena';
import { InputManager } from './input';
import type { DriverInput } from './types';
import { showMainMenu, hideMainMenu, isMainMenuOpen } from './ui/menu';
import { AutonomousWorkspace } from './ui/autonomous';
import { createHud } from './ui/hud';
import { showResults, hideResults } from './ui/results';
import { ROBOTS, robotEntry } from './robots/registry';
import { openSettings, isSettingsOpen, getVexConnection } from './ui/settingsPanel';
import { showPause, hidePause, isPauseOpen } from './ui/pause';
import { createStatsPanel } from './ui/statsPanel';
import { createControlsCard } from './ui/controlsCard';
import { createControllerPanel } from './ui/controllerPanel';
import { robotSound, stopSounds, playCue, setMuted, isMuted } from './ui/sound';
import { getSettings, updateSettings, onSettings, shapeAxis, DEFAULT_HOTKEYS, type CvsSettings } from './settings';
import { PRESET_KEYS } from './modes/assist';
import { MouseTurn } from './input/mouse';
import { DEFAULT_KEYMAPS, emptyInput, keymapWithOverrides } from './input/keyboard';

import { OnlinePeer } from './net/peer';
import { remoteInput, snapshot, type ClientPacket, type HostPacket } from './net/protocol';
import { hideOnlineLobby, browseLan, lanRequest, showOnlineLobby } from './ui/onlineLobby';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0d1016);
scene.fog = new THREE.Fog(0x0d1016, 12, 32); // the far hall fades into the dark
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.53;

const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 50);
camera.up.set(0, 0, 1);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.maxDistance = 11; // stay inside the hall
controls.maxPolarAngle = Math.PI / 2 - 0.04; // and above its floor
const rig = new CameraRig(camera, controls);
rig.set('overview');

// event-hall lighting: a warm key from the trusses (casts the shadows), a cool fill from the other side, soft bounce
scene.add(new THREE.HemisphereLight(0xfff3e4, 0xa5a8ae, 0.62));
const fill = new THREE.DirectionalLight(0xdbe8ff, 0.62);
fill.position.set(1.6, 1.3, 2.2);
scene.add(fill);
const sun = new THREE.DirectionalLight(0xffedda, 2.05);
sun.position.set(-2, -1.9, 4.08);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.4, bottom: -1.4, near: 1.5, far: 7.5 });
sun.shadow.radius = 2.4;
sun.shadow.bias = -0.0004;
sun.shadow.camera.layers.enable(SHADOW_LAYER); // robots cast shadows from coarse proxies only the shadow pass sees
scene.add(sun);

const fieldGroup = buildFieldMeshes();
fieldGroup.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.receiveShadow = true; o.castShadow = true; } });
scene.add(fieldGroup);
void addFieldCad(fieldGroup); // real VEX perimeter pieces replace the box walls once loaded
const metalField = hasMetalField() ? new MetalField(fieldGroup, message => {
  updateSettings({ graphics: 'ultra' });
  window.alert('Max graphics switched to Ultra. ' + message);
}) : undefined;
const arena = buildArena();
scene.add(arena.group);
const setMaxFinish = maxArenaFinish(scene,renderer,fieldGroup);

const input = new InputManager();
input.attach();
const mouse = new MouseTurn(canvas);

// ---- settings: key overrides, driving feel, camera angle, graphics ----
let applied: CvsSettings | undefined;
function applySettings(st: CvsSettings) {
  const previous = applied;
  applied = st;
  if (previous?.keys !== st.keys) input.keyboard.setMaps([keymapWithOverrides(DEFAULT_KEYMAPS[0], st.keys.p1), keymapWithOverrides(DEFAULT_KEYMAPS[1], st.keys.p2)]);
  input.gamepad.overrides = st.padButtons as typeof input.gamepad.overrides;
  mouse.enabled = st.mouseTurn; mouse.sensitivity = st.mouseSensitivity;
  if (!st.mouseTurn) mouse.release();
  rig.angleDeg = st.cameraAngle;
  if (previous?.graphics === st.graphics) return;
  const g = ({
    low: { pr: 0.75, sh: false, map: 512, detail: 'low' },
    fast: { pr: 1, sh: true, map: 1024, detail: 'medium' },
    nice: { pr: Math.min(devicePixelRatio, 2), sh: true, map: 2048, detail: 'high' },
    max: { pr: Math.min(devicePixelRatio, 2.5), sh: true, map: 4096, detail: 'full' },
    ultra: { pr: Math.min(devicePixelRatio, 2.5), sh: true, map: 4096, detail: 'full' },
  } as const)[st.graphics];
  setModelDetail(g.detail); // robot models built from the next match on
  arena.setDetail(st.graphics);
  setPartFinish(st.graphics === 'max');
  setMaxFinish(st.graphics === 'max' && !!metalField);
  metalField?.enable(st.graphics === 'max');
  renderer.setPixelRatio(g.pr);
  renderer.shadowMap.enabled = g.sh;
  sun.castShadow = g.sh;
  if (sun.shadow.mapSize.x !== g.map) { sun.shadow.mapSize.set(g.map, g.map); sun.shadow.map?.dispose(); sun.shadow.map = null as never; }
  resize();
}
onSettings(applySettings);

// ---- HUD / menus (src/ui) ----
const $ = (id: string) => document.getElementById(id);
let slowPractice = false;
const hud = createHud({
  pause: () => pauseMatch(),
  camera: () => status(CAMERA_LABEL[rig.next()]),
  controls: () => card.toggle(),
  slow: slow => { slowPractice = slow; },
  replay: () => startReplay(),
});
hud.setVisible(false);
const stats = createStatsPanel();
stats.setVisible(false);
const card = createControlsCard();
const controllerPanel = createControllerPanel();
card.setVisible(false);
function status(text: string) { const s = $('stats'); if (s) s.textContent = text; }

// ---- match lifecycle ----
let workspace: AutonomousWorkspace | undefined;
let runner: MatchRunner | null = null;
let view: MatchView | null = null;
interface OnlineMatch {
  peer: OnlinePeer;
  role: 'host' | 'guest';
  ready: boolean;
  guestInput?: DriverInput;
  guestAt: number;
  nextInput: number;
  nextSnapshot: number;
  steppedAt: number;
  timer?: ReturnType<typeof setInterval>;
  live?: MatchLiveState;
  finished?: boolean;
}
let online: OnlineMatch | undefined;
let recording = new ReplayBuffer();
let replay: { tick(dt:number): void; close(): void } | undefined;
let recordOrigin = -1, recordedEnd = false;

// Replays use the same view with independent pose arrays. While reviewing a
// practice run, physics and input polling are suspended at the exact live step.
function startReplay(results = false) {
  if (online || !runner || !view || recording.length < 2 || replay) return;
  const match = runner, display = view;
  const frames = recording.recent(results ? Infinity : 12);
  const resultPanel = document.querySelector<HTMLElement>('.cvs-results');
  const showCard = !document.querySelector<HTMLElement>('.cvs-ctrlcard')?.hidden;
  const target = drillTarget(match.setup);
  const bag = target && match.sim.bagBodyIds[match.bags.findIndex(b => b.id === target.bag)]?.[0];
  const trail = bag !== undefined ? shotTrail(frames,bag) : undefined;
  if (trail) scene.add(trail.line);
  if (resultPanel) resultPanel.hidden = true;
  if (!results) {
    hud.setVisible(false, true);
    stats.setVisible(false);
    controllerPanel.setVisible(false);
    card.setVisible(false);
  }
  mouse.release();
  stopSounds();
  const panel = replayPanel(frames,()=>CAMERA_LABEL[rig.next()],()=>replay?.close());
  const aims = display.group.children.filter(o=>o.name==='xg-aim');
  replay = {
    tick(dt) {
      const { frame, index: ix, seek, playing } = panel.frame(dt);
      display.sync(frame);
      for (const ring of aims) ring.visible = false;
      trail?.show(ix);
      arena.setScoreboard({mode:'Replay',score:frame.score,time:Math.max(0,60-frame.time),practice:match.practice});
      rig.update(playing ? dt : 0, display.robotPose(0), match.robots[0].slot.team, seek);
      renderer.render(scene,camera);
    },
    close() {
      replay=undefined;
      panel.destroy();
      trail?.dispose();
      display.sync();
      rig.update(0, display.robotPose(0), match.robots[0].slot.team, true);
      input.keyboard.clear();
      hudUpdate(match.live());
      if (resultPanel) {
        renderer.render(scene,camera);
        resultPanel.hidden = false;
        resultPanel.querySelector<HTMLButtonElement>('.cvs-res-foot button')?.focus();
      } else {
        hud.setVisible(true);
        stats.setVisible(true);
        card.setVisible(showCard);
      }
    }
  };
}

let lastSetup: MatchSetup = defaultSetup('teamwork-solo');
let controllerLive: MatchLiveState | undefined;
let hudUpdate: (s: MatchLiveState) => void = (s) => {
  controllerLive = s;
  hud.update(s, online && (online.role === 'host' ? 'red' : 'blue'));
  arena.setScoreboard({ mode: MODE_INFO[s.setup.mode].name, time: s.timeRemaining, score: s.score.total, practice: s.practice });
};
let onResult: (r: MatchResult) => void = (r) => {
  robotSound();
  hud.setVisible(false);
  stats.setVisible(false);
  card.setVisible(false);
  controllerPanel.setVisible(false);
  showResults(r, { onReplay: !online && recording.length > 1 ? () => startReplay(true) : undefined, onRetry: online ? undefined : () => { hideResults(); void startMatch(lastSetup); }, onMenu: () => { hideResults(); openMenu(); } });
};

function openMenu() {
  replay?.close();
  recording = new ReplayBuffer();
  status('');
  stopSounds();
  mouse.release();
  controllerLive = undefined;
  controllerPanel.setVisible(false);
  const session = online;
  online = undefined;
  if (session) {
    clearInterval(session.timer);
    session.peer.close();
  }
  hideOnlineLobby();
  const url = new URL(location.href);
  if (url.searchParams.has('room')) {
    url.searchParams.delete('room');
    history.replaceState(null, '', url);
  }
  hud.setVisible(false);
  stats.setVisible(false);
  card.setVisible(false);
  hidePause();
  hideResults();
  runner?.sim.dispose();
  runner = null;
  view?.dispose();
  view = null;
  rig.set('overview');
  showMainMenu({ studio: { renderer, environment: scene.environment! }, robots: ROBOTS.map((r) => ({ id: r.id, name: r.name, available: r.available })), onStart: (setup, lan) => { hideMainMenu(); if (setup.mode === 'auto-skills') { workspace = new AutonomousWorkspace(() => { workspace = undefined; openMenu(); }, renderAutonomousPreview, setup); } else if (setup.mode === 'teamwork-online') void hostOnline(setup, lan); else void startMatch(setup); },
    onAutonomous: () => {
      hideMainMenu();
      workspace = new AutonomousWorkspace(() => { workspace = undefined; openMenu(); }, renderAutonomousPreview);
    },
    onJoin: lan => {
      if (!lan) return promptJoin();
      hideMainMenu();
      browseLan(openMenu, id => void joinOnline(id, true));
    } });
}
hud.onLoad((team) => {
  if (online?.role === 'guest') { if (team === 'blue') online.peer.send({ type: 'load' }); }
  else if (!online || team === 'red') runner?.requestLoad(team);
});
hud.onEndEarly(() => runner?.endEarly());
hud.onMenu(() => openMenu());
hud.onRetry(() => { if (!online && runner?.practice) void startMatch(lastSetup); });
let starting = false;

async function startMatch(setup: MatchSetup, session?: OnlineMatch) {
  if (starting) return;
  starting = true;
  stopSounds();
  const r = new MatchRunner();
  let pending: MatchView | undefined;
  const loading = h('div',{class:'cv-loading',role:'status'},h('span'),h('b',{text:'Preparing the field…'}));
  if (!session) document.body.append(loading);
  hud.setVisible(false);
  controllerPanel.setVisible(false);
  card.setVisible(false);
  stats.setVisible(false);
  slowPractice = false;
  hud.resetSpeed();
  status('');
  recording = new ReplayBuffer(setup.mode === 'practice' ? 302 : 1650);
  recordOrigin = -1; recordedEnd = false;
  try {
    lastSetup = setup;
    controllerLive = undefined;
    view?.dispose();
    view = null;
    runner?.sim.dispose();
    runner = null;
    await r.start(setup);
    const v = pending = new MatchView(r);
    await v.build();
    if (session && online !== session) { v.dispose(); r.sim.dispose(); return; }
    scene.add(v.group);
    input.keyboard.clear();
    runner = r; view = v;
    fpsAcc = fpsN = 0;
    r.onEnd = (res) => {
      if (session) { session.finished = true; session.peer.send({ type: 'result', result: res }); }
      onResult(res);
    };
    hidePause();
    hud.setVisible(true);
    stats.setVisible(true);
    const mine = robotEntry(setup.robots.find((s) => s.driver === 'player1')?.robot ?? setup.robots[0].robot);
    card.show(mine.name, mine.controls, session ? 'host' : undefined);
    const xgLane = practiceDrill(setup) === 'xg-l3' ? setup.drillSide ?? 'red' : undefined;
    rig.set(setup.mode === 'teamwork-local' ? 'overview' : getSettings().camera, xgLane);
    (window as any).cvs.flop = (v as any).robots?.[0]?.visual;
  } catch (error) {
    pending?.dispose();
    r.sim.dispose();
    runner = null; view = null;
    if (session) throw error;
    showOnlineLobby({title:'Unable to start the match',message:error instanceof Error ? error.message : 'Check the local model files and try again.',cancel:openMenu});
  } finally { starting = false; loading.remove(); }
}

function makeOnline(role: OnlineMatch['role']): OnlineMatch {
  const peer = new OnlinePeer();
  const session: OnlineMatch = { peer, role, ready: false, guestAt: 0, nextInput: 0, nextSnapshot: 0, steppedAt: 0 };
  online = session;
  peer.onClose = message => {
    if (online !== session || session.finished) return;
    openMenu();
    hideMainMenu();
    showOnlineLobby({ title: 'Online match', message, cancel: openMenu });
  };
  return session;
}

function onlineError(session: OnlineMatch | undefined, error: unknown) {
  if (session && online !== session) return;
  openMenu();
  hideMainMenu();
  showOnlineLobby({ title: 'Online match', message: error instanceof Error ? error.message : 'Could not connect.', cancel: openMenu });
}

async function hostOnline(setup: MatchSetup, lan: boolean) {
  let session: OnlineMatch | undefined;
  try {
    const match = makeOnline('host');
    session = match;
    showOnlineLobby({ title: 'Hosting online', message: 'Creating room…', cancel: openMenu });
    match.peer.onOpen = () => {
      void (async () => {
        showOnlineLobby({ title: 'Hosting online', message: 'Guest connected. Loading the field…', cancel: openMenu });
        await startMatch(setup, match);
        if (online !== match || !runner) return;
        match.peer.send({ type: 'setup', setup, layout: describeMatchView(runner) });
      })().catch(error => onlineError(match, error));
    };
    match.peer.onMessage = raw => {
      if (!runner || !raw || typeof raw !== 'object' || online !== match) return;
      const packet = raw as ClientPacket;
      if (packet.type === 'ready' && !match.ready) {
        match.ready = true;
        match.steppedAt = performance.now();
        hideOnlineLobby();
        match.timer = setInterval(() => tickHost(match), 16);
      } else if (match.ready && packet.type === 'input') {
        match.guestAt = performance.now();
        match.guestInput = remoteInput(packet.input);
        tickHost(match);
      } else if (match.ready && runner.phase === 'running' && !runner.paused) {
        if (packet.type === 'load') runner.requestLoad('blue');
        if (packet.type === 'preset' && Object.values(PRESET_KEYS).includes(packet.preset)) runner.setArmPreset(1, packet.preset);
      }
    };
    if (lan) {
      const invite = await match.peer.hostLan();
      if (online !== match) return;
      const { owner } = await lanRequest<{owner:string}>('host', { offer: invite });
      try {
        if (online === match) showOnlineLobby({ title: 'Hosting LAN match', message: 'Waiting for a player. Open Join on the other computer.', cancel: openMenu });
        while (online === match) {
          const { answer } = await lanRequest<{answer?:string}>('poll', {owner});
          if (online !== match) break;
          if (answer) { await match.peer.finishLan(answer); break; }
          await new Promise(resolve => setTimeout(resolve, 400));
        }
      } finally { await lanRequest('close', {owner}).catch(() => {}); }
      return;
    }
    const code = await match.peer.host();
    if (online === match) showOnlineLobby({ title: 'Hosting online', code, message: 'Waiting for a guest to join.', cancel: openMenu });
  } catch (error) { onlineError(session, error); }
}

function promptJoin(code?: string) {
  hideMainMenu();
  showOnlineLobby({ title: 'Join online match', code, join: value => void joinOnline(value), cancel: openMenu });
}

async function joinOnline(code: string, lan = false) {
  let session: OnlineMatch | undefined;
  try {
    const match = makeOnline('guest');
    session = match;
    showOnlineLobby({ title: 'Joining online match', message: 'Connecting to the host…', cancel: openMenu });
    match.peer.onMessage = raw => {
      if (!raw || typeof raw !== 'object' || online !== match) return;
      const packet = raw as HostPacket;
      if (packet.type === 'setup' && !match.ready && packet.setup?.mode === 'teamwork-online') {
        void (async () => {
          showOnlineLobby({ title: 'Joining online match', message: 'Loading the field…', cancel: openMenu });
          const v = new MatchView();
          await v.build(packet.layout);
          if (online !== match) { v.dispose(); return; }
          lastSetup = packet.setup;
          view?.dispose();
          view = v;
          scene.add(v.group);
          const mine = robotEntry(packet.setup.robots[1].robot);
          card.show(mine.name, mine.controls, 'guest');
          rig.set(getSettings().camera);
          input.keyboard.clear();
          match.ready = true;
          match.peer.send({ type: 'ready' });
        })().catch(error => onlineError(match, error));
      } else if (match.ready && !match.finished && packet.type === 'state') {
        if (!match.live) {
          hideOnlineLobby();
          hud.setVisible(true);
          stats.setVisible(true);
        }
        match.live = packet.live;
        view?.sync(packet.view);
      } else if (match.ready && !match.finished && packet.type === 'result') {
        match.finished = true;
        onResult(packet.result);
      }
    };
    if (lan) {
      const { offer } = await lanRequest<{offer:string}>('offer', {id:code});
      if (online !== match) return;
      const answer = await match.peer.joinLan(offer);
      if (online !== match) return;
      await lanRequest('answer', {id:code, answer});
    } else await match.peer.join(code);
  } catch (error) { onlineError(session, error); }
}

let hostInput: DriverInput | undefined;
function tickHost(match: OnlineMatch) {
  if (online !== match || !runner || !match.ready || match.finished) return;
  const now = performance.now();
  const step = 1000 / 60;
  // Guest packets also clock the host when the host tab is in the background.
  if (now - match.steppedAt > 100) match.steppedAt = now - 100;
  while (now - match.steppedAt >= step && !match.finished) {
    match.steppedAt += step;
    match.live = runner.frame(1 / 60, [
      document.hidden || isPauseOpen() || isSettingsOpen() ? undefined : hostInput,
      now - match.guestAt < 250 ? match.guestInput : undefined,
    ]);
  }
  if (match.live && !match.finished && now >= match.nextSnapshot) {
    match.nextSnapshot = now + 1000 / 30 - 1;
    match.peer.send({ type: 'state', live: match.live, view: snapshot(runner.sim.data) }, true);
  }
}

/** which robot index each local player drives */
function playerInputs(all: DriverInput[]): (DriverInput | undefined)[] {
  if (!runner) return [];
  return runner.robots.map((rr) => (rr.slot.driver === 'player1' ? all[0] : rr.slot.driver === 'player2' ? all[1] : undefined));
}

const previewCamera = new THREE.PerspectiveCamera(40, 4 / 3, 0.01, 50);
previewCamera.position.set(2.05, -2.4, 3.25);
previewCamera.up.set(0, 0, 1);
previewCamera.lookAt(0, 0, 0);
let preview: { runner: MatchRunner; view: MatchView; ready: boolean } | undefined;

function renderAutonomousPreview(active: MatchRunner | undefined, target: HTMLCanvasElement) {
  if (active !== preview?.runner) {
    if (preview?.ready) preview.view.dispose();
    preview = undefined;
    if (active) {
      const next = { runner: active, view: new MatchView(), ready: false };
      preview = next;
      void next.view.build(describeMatchView(active)).then(() => {
        if (preview !== next) { next.view.dispose(); return; }
        next.ready = true;
        scene.add(next.view.group);
      }).catch(error => {
        console.error('Could not load the 3D autonomous field', error);
        next.view.dispose();
      });
    }
  }
  if (!active || !preview?.ready) return false;
  preview.view.sync(active.sim.data);
  const width = Math.min(target.clientWidth || target.previousElementSibling?.clientWidth || innerWidth, innerHeight * 4 / 3);
  const height = width * 3 / 4;
  renderer.setViewport(0, 0, width, height);
  renderer.setScissor(0, 0, width, height);
  renderer.setScissorTest(true);
  const previous = view?.group;
  const wasVisible = previous?.visible;
  const shadows = renderer.shadowMap.enabled;
  if (previous) previous.visible = false;
  // The replay uses the contact shadows from MatchView and skips the arena's full shadow pass.
  renderer.shadowMap.enabled = false;
  try {
    renderer.render(scene, previewCamera);
    const ratio = renderer.getPixelRatio();
    const pixelsX = Math.floor(width * ratio), pixelsY = Math.floor(height * ratio);
    if (target.width !== pixelsX) target.width = pixelsX;
    if (target.height !== pixelsY) target.height = pixelsY;
    target.getContext('2d')?.drawImage(canvas, 0, canvas.height - pixelsY, pixelsX, pixelsY, 0, 0, pixelsX, pixelsY);
  } finally {
    if (previous && wasVisible !== undefined) previous.visible = wasVisible;
    renderer.shadowMap.enabled = shadows;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, innerWidth, innerHeight);
  }
  return true;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
applySettings(getSettings());

// ---- pause overlay ----
function pauseMatch() {
  if (!runner || runner.phase === 'ended' || runner.phase === 'settling') return;
  runner.pause();
  stopSounds();
  input.keyboard.clear();
  mouse.release();
  showPause({
    onResume: () => runner?.resume(getSettings().resumeCountdown && runner.phase === 'running'),
    onRestart: online ? undefined : () => void startMatch(lastSetup),
    onSettings: () => openSettings(),
    onMenu: () => openMenu(),
  });
}

// ---- hotkeys: Esc pause, H controls card, M mute, V camera, 1-4 / 0 arm presets ----
addEventListener('keydown', (e) => {
  if (replay || isMainMenuOpen() || isSettingsOpen() || isPauseOpen() || (!runner && online?.role !== 'guest') || e.repeat) return;
  if (runner?.phase === 'ended' || online?.finished) return;
  const code = e.code;
  if (code === 'Home') { e.preventDefault(); rig.set('overview'); status(CAMERA_LABEL.overview); return; }
  if (code === DEFAULT_HOTKEYS.pause) { if (online?.role === 'guest') hud.flash('The host controls match pause.'); else pauseMatch(); e.preventDefault(); return; }
  if (code === DEFAULT_HOTKEYS.toggleCard) { card.toggle(); return; }
  if (code === DEFAULT_HOTKEYS.mute) { setMuted(!isMuted()); hud.flash(isMuted() ? 'Sound off' : 'Sound on'); return; }
  if (code === DEFAULT_HOTKEYS.camera) { status(CAMERA_LABEL[rig.next()]); return; }
  for (const [action, preset] of Object.entries(PRESET_KEYS)) {
    if (code === DEFAULT_HOTKEYS[action as keyof typeof DEFAULT_HOTKEYS]) {
      if (online?.role === 'guest') { online.peer.send({ type: 'preset', preset }); return; }
      if (!runner) return;
      const i = runner.robots.findIndex((r) => r.slot.driver === 'player1');
      if (i >= 0 && runner.setArmPreset(i, preset)) playCue('click');
    }
  }
});
addEventListener('blur', () => { if (!online && !replay && runner?.phase === 'running' && !runner.paused) pauseMatch(); });

/** Stick shaping (response curve + top-speed cap) and mouse turning on player 1. */
function shapeInputs(all: DriverInput[], dt: number): DriverInput[] {
  const st = getSettings();
  return all.map((d, p) => {
    const turn = p === 0 ? mouse.read(dt) : 0;
    return { ...d, leftY: shapeAxis(d.leftY, st), leftX: shapeAxis(Math.max(-1, Math.min(1, d.leftX + turn)), st), rightX: shapeAxis(d.rightX, st), rightY: shapeAxis(d.rightY, st) };
  });
}

let last = performance.now(), fps = 60, fpsAcc = 0, fpsN = 0;
function frame(now: number) {
  const realDt = Math.max(0, (now - last) / 1000);
  const dt = Math.min(realDt, 0.05);
  last = now;
  if (workspace) {
    workspace.frame(dt, now);
    requestAnimationFrame(frame);
    return;
  }
  if (isMainMenuOpen() || (!online && runner?.phase === 'ended' && !replay)) { requestAnimationFrame(frame); return; }
  if (replay) { replay.tick(dt); requestAnimationFrame(frame); return; }
  const usb = getVexConnection();
  const polled = input.poll(usb && (usb.transport === 'hid' || usb.transport === 'native') ? usb.getInput(input.gamepad.overrides) : null);
  const all = shapeInputs(polled, dt);
  const menuOpen = isMainMenuOpen() || isSettingsOpen() || isPauseOpen();
  if (!menuOpen && input.pressed(0, 'cameraNext')) status(CAMERA_LABEL[rig.next()] + '  (Tab to change camera)');
  if (!online && !menuOpen && runner && input.pressed(0, 'reset')) void startMatch(lastSetup);
  if (online) {
    const match = online;
    if (match.role === 'host') {
      hostInput = all[0];
      if (!menuOpen && input.pressed(0, 'matchLoad')) runner?.requestLoad('red');
      tickHost(match);
      if (match.ready) view?.sync();
    } else if (match.ready && !match.finished) {
      if (now >= match.nextInput) {
        match.nextInput = now + 1000 / 60 - 1;
        match.peer.send({ type: 'input', input: menuOpen || document.hidden ? emptyInput() : all[0] }, true);
      }
      if (!menuOpen && input.pressed(0, 'matchLoad')) match.peer.send({ type: 'load' });
    }
    if (match.live && view && !match.finished) {
      hudUpdate(match.live);
      const slot = match.role === 'host' ? 0 : 1;
      rig.update(dt, view.robotPose(slot), slot === 0 ? 'red' : 'blue');
      stats.update({ held: !!match.live.held[slot], fps: realDt ? Math.round(1 / realDt) : 60,
        loads: `${match.live.loadsLeft.red} / ${match.live.loadsLeft.blue}`, input: match.role === 'host' ? 'Online host' : 'Online guest' });
    }
  } else if (runner && view && !menuOpen) {
    if (input.pressed(0, 'matchLoad')) runner.requestLoad('red' as Team);
    if (input.pressed(1, 'matchLoad')) runner.requestLoad('blue' as Team);
    const scale = runner.practice && slowPractice && runner.phase==='running' && !runner.resumeIn ? .5 : 1;
    const state = runner.frame(dt*scale, playerInputs(all));
    if (!recordedEnd && (state.phase === 'running' || state.phase === 'settling' || state.phase === 'ended')) {
      const data = runner.sim.data;
      if (recordOrigin < 0) recordOrigin = data.time;
      const info = state.training;
      const target = info && drillTarget(state.setup);
      const scored = target && state.score.perBag[target.bag]?.goal === target.goal;
      const path = scored ? 'Scored' : info?.cradle ? 'In cradle' : info?.shots ? 'Released'
        : state.setup.drill === 'l4' ? (info && info.heightIn > 12 ? 'In flight' : 'Intake')
        : state.mechanisms?.[0].slingshot;
      const phase = info ? 'Bag ' + info.heightIn.toFixed(1) + ' in · ' + path : MODE_INFO[state.setup.mode].name;
      recording.capture(data,data.time-recordOrigin,state.score.total,phase,state.phase==='ended');
      recordedEnd = state.phase === 'ended';
    }
    view.sync();
    hudUpdate(state);
    fpsAcc += realDt; fpsN++;
    if (fpsAcc >= 0.5) { fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
    const meIdx = runner.robots.findIndex((r) => r.slot.driver === 'player1');
    const loads = state.practice ? '∞' : `${state.loadsLeft.red}${MODE_INFO[state.setup.mode].teamwork ? ` / ${state.loadsLeft.blue}` : ''}`;
    stats.update({ held: !!state.held[Math.max(0, meIdx)], fps: Math.round(fps), loads, input: mouse.locked() ? 'Keyboard + mouse' : input.gamepad.pads().length ? 'Gamepad' : 'Keyboard' });
    const me = Math.max(0, meIdx);
    rig.update(dt, view.robotPose(me), runner.robots[me].slot.team);
  } else if (runner && view) {
    // paused / settings open: keep the frozen match on screen and the HUD state current
    hudUpdate(runner.live());
    view.sync();
  } else rig.update(dt, null, 'red');
  const showController = !!controllerLive && !menuOpen && controllerLive.phase !== 'ended' && !online?.finished;
  controllerPanel.setVisible(showController);
  if (showController) {
    const state = controllerLive!, slot = online?.role === 'guest' ? 1 : 0;
    const source = input.source(0);
    controllerPanel.update(polled[0] ?? emptyInput(), {
      robotId: state.setup.robots[slot].robot,
      robotName: robotEntry(state.setup.robots[slot].robot).name,
      sourceLabel: source === 'usb' ? 'VEX IQ · USB' : source === 'gamepad' ? 'Gamepad' : 'Keyboard',
      ...state.mechanisms?.[slot], held: state.held?.[slot], stm: state.stm?.[slot],
    });
  }
  const live = controllerLive;
  const slot = online?.role === 'guest' ? 1 : 0;
  const playing = live?.phase === 'running' && !live.paused && !live.resumeIn && !menuOpen && !online?.finished;
  robotSound(playing ? view?.audioPose(slot, live.elapsed, live.mechanisms?.[slot]?.shots) : undefined);
  renderer.render(scene, camera);
  void metalField?.update(now, view?.group);
  requestAnimationFrame(frame);
}

(window as any).cvs = { renderer, scene, camera, controls, rig, field: Field, startMatch, get runner() { return runner; }, get view() { return view; } };

// Boot: field in the background, mode menu on top.
status('');
const invite = new URLSearchParams(location.search).get('room');
if (invite && /^[0-9a-f]{6}$/i.test(invite)) promptJoin(invite.toUpperCase());
else openMenu();
addEventListener('pagehide', () => online?.peer.close());
requestAnimationFrame(frame);

export const __hooks = { setHud: (f: typeof hudUpdate) => { hudUpdate = f; }, setOnResult: (f: typeof onResult) => { onResult = f; } };
