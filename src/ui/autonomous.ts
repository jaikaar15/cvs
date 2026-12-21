import { recordFinish } from './history';
import './autonomous.css';
import { compileCode, formatCode } from '../autonomous/code';
import type { MatchSetup, MatchResult, LoaderMode } from '../modes/setup';
import { addAttempt, summary as skillsSummary } from './skillsRecord';
import { FIELD, IN } from '../types';
import { MatchRunner, scenarioBags, startPose } from '../modes/runner';
import { drawMap, mapPoint, routeFeedback } from '../autonomous/fieldMap';
import {
  COMMANDS, DEG, MAX_COMMANDS, PRESETS, SCENARIOS, compilePlan, exampleRoutine, numberIn,
  parseProject, parseEditableProject, planError, scenarioSetup, supports, type Action, type Command, type Outcome, type Plan,
  type Point, type Project, type Robot, type Routine, type Scenario, type Waypoint,
} from '../autonomous/model';
import { fill, h, isolateKeys, setText } from './dom';
import { readLibrary, saveProject, deleteProject } from '../autonomous/library';

const blankPlan: Plan = { version: 1, kind: 'plan', name: 'My route', robot: 'robohive', scenario: 'basic', outcome: 'motion', waypoints: [] };
const OUTCOMES: Record<Outcome, string> = { motion: 'Measured movement', possession: 'Pick up a bag', score: 'Score a bag' };
const ROBOTS: Record<Robot, string> = { robohive: 'RoboHive', flop: 'Flop' };
const actionKinds: Action['kind'][] = ['intake', 'arm', 'wait', 'possession', 'fire', 'wind', 'stm'];
const commandKinds = Object.keys(COMMANDS) as Command['kind'][];
const formatIn = (m: number) => (m / IN).toFixed(1);
const btn = (text: string, onclick: () => void, title?: string, primary = false) =>
  h('button', { type: 'button', class: 'cvs-btn' + (primary ? ' cvs-btn-primary' : ''), text, onclick, title });
const field = (label: string, control: HTMLElement) => {
  control.setAttribute('aria-label', label);
  return h('label', { class: 'auto-input' }, label, control);
};

function select<T extends string>(options: Partial<Record<T, string>>, value: T, change: (value: T) => void) {
  const input = h('select');
  for (const [key, label] of Object.entries(options)) input.append(h('option', { value: key, text: label }));
  input.value = value;
  input.addEventListener('change', () => change(input.value as T));
  return input;
}

function numeric(value: number, min: number, max: number, step: number, change: (value: number) => void) {
  const decimals = String(step).split('.')[1]?.length ?? 0;
  const display = Number(value.toFixed(decimals));
  const input = h('input', { type: 'number', value: display, min, max, step, required: true,
    'data-wide': max > 100_000 });
  input.addEventListener('change', () => {
    if (input.checkValidity()) change(input.valueAsNumber);
    else { input.reportValidity(); input.value = String(display); }
  });
  return input;
}

function defaults(kind: Command['kind']): Command {
  switch (kind) {
    case 'drive': return { kind, inches: 8, timeout: 5 };
    case 'turn': return { kind, degrees: 90, timeout: 5 };
    case 'speed': return { kind, fraction: 0.55 };
    case 'intake': return { kind, direction: 1 };
    case 'arm': return { kind, preset: 'stow', timeout: 5 };
    case 'wait': return { kind, seconds: 1 };
    case 'possession':
    case 'fire':
    case 'wind':
    case 'stm': return { kind, timeout: 5 };
  }
}

function commandFields(command: Command, change: (command: Command) => void): HTMLElement[] {
  const fields: HTMLElement[] = [];
  switch (command.kind) {
    case 'drive': fields.push(field('Distance (in)', numeric(command.inches, -144, 144, 0.1, inches => change({ ...command, inches })))); break;
    case 'turn': fields.push(field('Heading (°)', numeric(command.degrees, -360, 360, 0.1, degrees => change({ ...command, degrees })))); break;
    case 'speed': fields.push(field('Max drive (%)', numeric(Math.round(command.fraction * 100), 20, 100, 1, value => change({ ...command, fraction: value / 100 })))); break;
    case 'intake': fields.push(field('Direction', select({ '1': 'Inward', '0': 'Stopped', '-1': 'Outward' }, String(command.direction),
      value => change({ ...command, direction: Number(value) as -1 | 0 | 1 })))); break;
    case 'arm': fields.push(field('Preset', select(Object.fromEntries(PRESETS.map(p => [p, p === 'top' ? 'Top / L4' : p])), command.preset, preset => change({ ...command, preset })))); break;
    case 'wait': fields.push(field('Duration (s)', numeric(command.seconds, 0, 20, 0.01, seconds => change({ ...command, seconds })))); break;
  }
  if ('timeout' in command) fields.push(field('Timeout (s)', numeric(command.timeout, 0.1, 20, 0.01, timeout => change({ ...command, timeout }))));
  return fields;
}

type RunResult = { success: boolean; elapsed: number; reason: string };

export class AutonomousWorkspace {
  private readonly root = h('main', { class: 'auto-workspace', 'aria-label': 'CVS autonomous programming sandbox' });
  private readonly heading = h('h1');
  private readonly notice = h('p', { class: 'auto-notice', role: 'status' });
  private readonly map = h('canvas', { 'aria-label': 'Top-down field with bag positions, intended route and actual path' });
  private readonly replay = h('canvas', { 'aria-label': '3D view of the simulated field', hidden: true });
  private readonly inspector = h('section', { class: 'auto-inspector', 'aria-label': 'Editor' });
  private readonly transport = h('div', { class: 'auto-transport' });
  private readonly telemetry = h('p', { class: 'auto-telemetry' });
  private readonly result = h('p', { class: 'auto-result', role: 'status' });
  private readonly warnings = h('div', { class: 'auto-warning' });
  private readonly toolbar = h('div', { class: 'auto-toolbar' });
  private readonly tabs = h('div', { class: 'auto-toolbar', 'aria-label': 'Workspace view' });
  private readonly importInput = h('input', { type: 'file', accept: '.json,application/json', hidden: true, 'aria-label': 'Import JSON' });
  private plan = structuredClone(blankPlan);
  private routine = exampleRoutine('basic');
  private routineDirty = false;
  private codeDraft?: string;
  private skillsResult?: MatchResult;
  private skillsStopTime = false;
  private skillsLoader: LoaderMode = 'realistic';
  private tab: 'plan' | 'routine' = 'plan';
  private selected = -1;
  private past: Plan[] = [];
  private future: Plan[] = [];
  private saved: Project[] = [];
  private selectedSave = '';
  private routineFromPlan?: Plan;
  private runner?: MatchRunner;
  private loadedRoutine?: Routine;
  private originalScore = 0;
  private preparation?: AbortController;
  private busy = false;
  private closed = false;
  private batch?: { count: number; seed: number; vary: boolean; results: RunResult[]; routine: Routine };
  private drag?: { index: number; before: Plan };
  private lastPaint = 0;
  private nextReplay = 0;
  private showReplay = false;
  private replayReady = false;
  private lastIndex = -1;
  private lastState = '';
  private resultShown = false;
  private readonly cleanup: () => void;

  constructor(onExit: () => void,
    private readonly preview: (runner: MatchRunner | undefined, canvas: HTMLCanvasElement) => boolean, skillsSetup?: MatchSetup) {
    this.cleanup = onExit;
    isolateKeys(this.root);
    const legend = h('div', { class: 'auto-legend' },
      h('span', { class: 'auto-intended' }, 'Intended route'),
      h('span', { class: 'auto-actual' }, 'Actual path / robot'));
    this.root.append(
      h('header', { class: 'auto-header' }, h('div', null, h('p', { class: 'auto-brand' }, 'CVS'), this.heading),
        this.tabs, btn('Main menu', () => this.close())),
      this.toolbar, this.notice,
      h('div', { class: 'auto-layout' },
        h('section', { class: 'auto-field', 'aria-label': 'Field and simulation' }, this.map, this.replay, legend,
          this.transport, this.telemetry, this.result, this.warnings),
        this.inspector),
      this.importInput,
    );
    this.importInput.addEventListener('change', () => void this.importFile());
    this.map.addEventListener('pointerdown', e => this.pointerDown(e));
    this.map.addEventListener('pointermove', e => this.pointerMove(e));
    this.map.addEventListener('pointerup', () => this.endDrag());
    this.map.addEventListener('pointercancel', () => this.endDrag());
    this.map.addEventListener('lostpointercapture', () => this.endDrag());
    document.addEventListener('visibilitychange', this.onVisibility);
    document.body.append(this.root);
    this.restore();
    if (skillsSetup) {
      this.tab = 'routine';
      this.routine = { ...exampleRoutine('skills'), robot: skillsSetup.robots[0].robot as Robot };
      this.skillsStopTime = !!skillsSetup.stopTimeOptIn;
      this.skillsLoader = skillsSetup.loader;
    }
    this.refresh();
    this.heading.tabIndex = -1;
    this.heading.focus();
  }

  private onVisibility = () => { if (document.hidden && !this.batch) { this.runner?.pause(); this.refreshTransport(); } };

  private close() {
    this.closed = true;
    this.reset();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.root.remove();
    this.cleanup();
  }

  private project() { return this.tab === 'plan' ? this.plan : this.routine; }

  private initial(project: Project) {
    const setup = scenarioSetup(project);
    const pose = startPose(setup, setup.robots[0].team, project.scenario);
    return { ...pose, heading: pose.yawDeg * DEG };
  }

  private reset(clearResult = true) {
    this.preparation?.abort();
    this.preparation = undefined;
    this.busy = false;
    this.skillsResult = undefined;
    this.batch = undefined;
    this.runner?.stopRoutine();
    this.runner?.sim.dispose();
    this.runner = undefined;
    this.preview(undefined, this.replay);
    this.replayReady = false;
    this.showReplay = false;
    this.loadedRoutine = undefined;
    this.resultShown = false;
    if (clearResult) setText(this.result, '');
  }

  private message(message: string) { setText(this.notice, message); }

  private updatePlan(plan: Plan) {
    this.past.push(this.plan);
    if (this.past.length > 80) this.past.shift();
    this.future = [];
    this.plan = plan;
    this.reset();
    this.refresh();
  }

  private updateRoutine(routine: Routine, preserveRoute = false) {
    this.reset();
    if (!preserveRoute && this.routineFromPlan) {
      this.message('Routine edited. The source plan is preserved and these edits stay in the routine.');
      this.routineFromPlan = undefined;
    }
    this.routine = routine;
    this.codeDraft = undefined;
    this.routineDirty = !preserveRoute;
    this.refresh();
  }

  private editMetadata(patch: Partial<Pick<Project, 'robot' | 'scenario' | 'name' | 'outcome'>>) {
    const project: Project = { ...this.project(), ...patch };
    try {
      this.replace(parseEditableProject(JSON.stringify(project)));
    } catch (error) {
      this.message((error as Error).message);
      this.refreshInspector();
    }
  }

  private replace(project: Project) {
    if (project.kind === 'plan') this.updatePlan(project);
    else this.updateRoutine(project);
    this.selected = -1;
    this.tab = project.kind;
    this.refresh();
  }

  private guard(callback: () => void) {
    try { callback(); }
    catch (error) { this.message((error as Error).message); }
  }

  private setTab(tab: 'plan' | 'routine') {
    if (this.tab === tab) return;
    if (this.batch || this.busy) this.reset();
    else this.runner?.pause();
    this.tab = tab;
    this.showReplay = false;
    this.message('');
    this.refresh();
  }

  private generate(run: boolean) {
    this.guard(() => {
      const error = planError(this.plan);
      if (error) throw new Error(error);
      if (!this.plan.waypoints.length) throw new Error('Add a waypoint before generating a routine.');
      const next = compilePlan(this.plan, this.initial(this.plan));
      let backup = '';
      if (this.routineDirty) {
        const name = this.copyName(this.routine);
        this.store({ ...this.routine, name });
        backup = ` Previous draft saved as “${name}”.`;
      }
      this.routineFromPlan = this.plan;
      this.tab = 'routine';
      this.updateRoutine(next, true);
      this.message('Generated from the Strategy Board. Return to the board to edit waypoints.' + backup);
      if (run) void this.launch(next, 'run');
    });
  }

  private restore() {
    try {
      const library = readLibrary(localStorage);
      this.saved = library.projects;
      if (library.unreadable) this.message(`${library.unreadable} unreadable saved item(s) are preserved on this device.`);
    } catch { this.message('The saved library could not be read. Saving is blocked to protect it.'); }
  }

  private store(project: Project) {
    this.saved = saveProject(localStorage, project).projects;
    this.selectedSave = `${project.kind}/${project.name}`;
  }

  private copyName(project: Project) {
    let index = 1;
    const prefix = project.name.slice(0, 65);
    let name: string;
    do { name = `${prefix} copy ${index++}`; } while (this.saved.some(p => p.kind === project.kind && p.name === name));
    return name;
  }

  private save(copy = false) {
    this.guard(() => {
      if (this.tab === 'routine' && this.unappliedCode()) throw new Error('Apply your code before saving.');
      let project = this.project();
      if (copy) project = { ...structuredClone(project), name: this.copyName(project) };
      this.store(project);
      if (copy) this.replace(project);
      if (project.kind === 'routine') this.routineDirty = false;
      this.refreshToolbar();
      this.message(`Saved “${project.name}” on this device.`);
    });
  }

  private exportProject() {
    this.guard(() => {
      if (this.tab === 'routine' && this.unappliedCode()) throw new Error('Apply your code before exporting.');
      const project = parseEditableProject(JSON.stringify(this.project()));
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = h('a', { href: url, download: `${project.name.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 64)}.json` });
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      this.message(`Exported “${project.name}”.`);
    });
  }

  private async importFile() {
    const file = this.importInput.files?.[0];
    this.importInput.value = '';
    if (!file) return;
    try {
      if (file.size > 64_000) throw new Error('File exceeds the 64 KB limit.');
      const project = parseProject(await file.text());
      if (this.closed) return;
      this.replace(project);
      this.message(`Imported “${project.name}”.`);
    } catch (error) { this.message(`Import failed. ${(error as Error).message}`); }
  }

  private refreshToolbar() {
    const options: Record<string, string> = { '': 'Saved plans and routines' };
    for (const p of this.saved) options[`${p.kind}/${p.name}`] = `${p.name} · ${p.kind}`;
    const currentSave = () => this.saved.find(p => `${p.kind}/${p.name}` === this.selectedSave);
    fill(this.toolbar,
      btn('Save', () => this.save()), btn('Duplicate', () => this.save(true)),
      field('Local library', select(options, this.selectedSave, value => { this.selectedSave = value; })),
      btn('Load', () => {
        const saved = currentSave();
        if (!saved) return this.message('Select a saved plan or routine first.');
        this.replace(structuredClone(saved));
        this.message(`Loaded “${saved.name}”.`);
      }),
      btn('Delete saved', () => this.guard(() => {
        const saved = currentSave();
        if (!saved) return this.message('Select a saved plan or routine first.');
        this.saved = deleteProject(localStorage, saved).projects;
        this.selectedSave = '';
        this.refreshToolbar();
        this.message(`Removed “${saved.name}” from the library.`);
      })),
      btn('Export JSON', () => this.exportProject()), btn('Import JSON', () => this.importInput.click()));
  }

  private refresh() {
    this.heading.textContent = this.tab === 'plan' ? 'Strategy Board' : 'Autonomous Lab';
    const plan = btn('Strategy Board', () => this.setTab('plan'));
    const routine = btn('Autonomous Lab', () => this.setTab('routine'));
    plan.setAttribute('aria-pressed', String(this.tab === 'plan'));
    routine.setAttribute('aria-pressed', String(this.tab === 'routine'));
    fill(this.tabs, plan, routine);
    this.refreshToolbar();
    this.refreshInspector();
    this.refreshTransport();
    this.paint();
  }

  private refreshInspector() {
    const project = this.project();
    const scenarios: Partial<Record<Scenario, string>> = project.robot === 'robohive' ? SCENARIOS : {
      skills: SCENARIOS.skills, basic: SCENARIOS.basic, pickup: SCENARIOS.pickup,
    };
    const chosenRobot = (robot: Robot) => this.editMetadata({
      robot, scenario: robot === 'flop' && ['stm', 'l4'].includes(project.scenario) ? 'basic' : project.scenario,
    });
    const controls = h('div', { class: 'auto-settings' },
      field('Name', h('input', { value: project.name, maxlength: 80, onchange: (e: Event) => this.editMetadata({ name: (e.target as HTMLInputElement).value }) })),
      field('Robot', select(ROBOTS, project.robot, chosenRobot)),
      field('Starting scenario', select(scenarios, project.scenario, scenario => this.editMetadata({ scenario }))),
      field('Success condition', select(OUTCOMES, project.outcome, outcome => this.editMetadata({ outcome }))));
    if (project.scenario === 'skills') {
      const stopTime = h('input', { type: 'checkbox', checked: this.skillsStopTime, disabled: !!this.runner, onchange: () => { this.skillsStopTime = stopTime.checked; } });
      controls.append(h('label', null, stopTime, ' Record a Stop Time'),
        field('Skills loader', select({ realistic: 'Realistic', instant: 'Instant', manual: 'Manual' }, this.skillsLoader, value => { this.skillsLoader = value; this.reset(); })),
        h('p', { class: 'auto-muted' }, '60 seconds on the Skills field. Commands own the robot; after commands finish the clock and physics continue. Stop ends the attempt. The first three attempts count in your local event record.'));
    }
    fill(this.inspector, controls, this.tab === 'plan' ? this.planEditor() : this.routineEditor());
  }

  private pushWaypoint(point: Point, index = this.plan.waypoints.length) {
    if (this.plan.waypoints.length >= 32) return this.message('A plan can contain up to 32 waypoints.');
    const waypoints = [...this.plan.waypoints];
    waypoints.splice(index, 0, {
      x: Math.max(-FIELD.length / 2, Math.min(FIELD.length / 2, Math.round(point.x / IN * 10) * IN / 10)),
      y: Math.max(-FIELD.width / 2, Math.min(FIELD.width / 2, Math.round(point.y / IN * 10) * IN / 10)), actions: [],
    });
    this.selected = index;
    this.updatePlan({ ...this.plan, waypoints });
  }

  private editWaypoint(i: number, update: Partial<Waypoint>) {
    this.updatePlan({ ...this.plan, waypoints: this.plan.waypoints.map((p, j) => i === j ? { ...p, ...update } : p) });
  }

  private pointerDown(event: PointerEvent) {
    if (event.button !== 0 || this.tab !== 'plan' || this.drag) return;
    const point = mapPoint(this.map, event);
    const near = this.plan.waypoints.findIndex(p => Math.hypot(p.x - point.x, p.y - point.y) < FIELD.length * 18 / this.map.clientWidth);
    if (near < 0) {
      this.pushWaypoint(point, event.shiftKey && this.selected >= 0 ? this.selected + 1 : undefined);
      return;
    }
    this.reset();
    this.selected = near;
    this.drag = { index: near, before: this.plan };
    this.map.setPointerCapture(event.pointerId);
    this.refreshInspector();
    this.paint();
  }

  private pointerMove(event: PointerEvent) {
    if (!this.drag) return;
    const p = mapPoint(this.map, event);
    const round = (m: number, limit: number) => Math.min(limit, Math.max(-limit, Math.round(m / IN * 10) * IN / 10));
    this.plan = { ...this.plan, waypoints: this.plan.waypoints.map((waypoint, i) => this.drag?.index === i ? {
      ...waypoint, x: round(p.x, FIELD.length / 2), y: round(p.y, FIELD.width / 2),
    } : waypoint) };
    this.paint();
  }

  private endDrag() {
    if (!this.drag) return;
    const before = this.drag.before;
    const after = this.plan;
    this.drag = undefined;
    this.plan = before;
    if (before !== after) this.updatePlan(after);
  }

  private ordering(undo: boolean) {
    const input = undo ? this.past : this.future;
    const other = undo ? this.future : this.past;
    const plan = input.pop();
    if (!plan) return;
    other.push(this.plan);
    this.plan = plan;
    this.selected = -1;
    this.reset();
    this.refresh();
  }

  private generateButton(label: string, run: boolean) {
    const button = btn(label, () => this.generate(run), undefined, run);
    button.dataset.generate = 'true';
    button.disabled = !!planError(this.plan) || !this.plan.waypoints.length;
    return button;
  }

  private coordinateInput(axis: 'x' | 'y', value: number, limit: number) {
    const input = h('input', { type: 'number', value: formatIn(value), min: -limit / IN,
      max: limit / IN, step: 'any', required: true });
    let before = this.plan;
    input.addEventListener('focus', () => { before = this.plan; });
    input.addEventListener('input', () => {
      // Keep the typed draft visible, including invalid/empty values. Never run a stale valid value.
      this.plan = { ...this.plan, waypoints: this.plan.waypoints.map((p, i) =>
        i === this.selected ? { ...p, [axis]: input.valueAsNumber * IN } : p) };
      this.reset();
      for (const button of this.root.querySelectorAll<HTMLButtonElement>('[data-generate]')) {
        button.disabled = !!planError(this.plan);
      }
      this.paint();
    });
    input.addEventListener('change', () => {
      this.past.push(before);
      if (this.past.length > 80) this.past.shift();
      this.future = [];
    });
    return input;
  }

  private planEditor() {
    const start = this.initial(this.plan);
    const p = this.plan.waypoints[this.selected];
    const insert = () => {
      const previous = p ?? this.plan.waypoints.at(-1) ?? start;
      const following = this.plan.waypoints[this.selected + 1];
      const point = p && following ? { x: (previous.x + following.x) / 2, y: (previous.y + following.y) / 2 } :
        { x: previous.x + 6 * IN * Math.cos(start.heading), y: previous.y + 6 * IN * Math.sin(start.heading) };
      this.pushWaypoint(point, p ? this.selected + 1 : undefined);
    };
    const undo = btn('Undo', () => this.ordering(true));
    const redo = btn('Redo', () => this.ordering(false));
    undo.disabled = !this.past.length;
    redo.disabled = !this.future.length;
    const list = h('ol', { class: 'auto-list', 'aria-label': 'Route waypoints' });
    this.plan.waypoints.forEach((point, i) => {
      const from = this.plan.waypoints[i - 1] ?? start;
      const length = Math.hypot(point.x - from.x, point.y - from.y);
      const selectPoint = btn(`Waypoint ${i + 1} · ${formatIn(length)} in`, () => {
        this.selected = i;
        this.refreshInspector();
        this.inspector.querySelector<HTMLInputElement>('.auto-waypoint input')?.focus();
        this.paint();
      });
      selectPoint.setAttribute('aria-pressed', String(i === this.selected));
      list.append(h('li', null, selectPoint));
    });
    const edit = p && h('section', { class: 'auto-card auto-waypoint' },
      h('h3', { text: `Waypoint ${this.selected + 1}` }),
      h('div', { class: 'auto-row' },
        field('X (in)', this.coordinateInput('x', p.x, FIELD.length / 2)),
        field('Y (in)', this.coordinateInput('y', p.y, FIELD.width / 2)),
        btn('Delete waypoint', () => {
          const waypoints = this.plan.waypoints.filter((_, i) => i !== this.selected);
          this.selected = Math.min(this.selected, waypoints.length - 1);
          this.updatePlan({ ...this.plan, waypoints });
        })),
      this.commandList(p.actions, commands => this.editWaypoint(this.selected, { actions: commands as Action[] }), true));
    return h('div', { class: 'auto-editor' }, h('h2', { text: 'Route' }),
      h('p', { class: 'auto-muted' }, 'Click the field to add a waypoint. Drag to move it. Use Insert waypoint or Shift-click to add after the selected point. Heading 0° faces +X.'),
      h('div', { class: 'auto-row' }, undo, redo, btn('Insert waypoint', insert),
        btn('Clear plan', () => { this.selected = -1; this.updatePlan({ ...this.plan, waypoints: [] }); })),
      list, edit,
      this.generateButton('Generate routine', false));
  }

  private moveCommand(commands: Command[], i: number, offset: number, edit: (commands: Command[]) => void) {
    const next = [...commands];
    [next[i], next[i + offset]] = [next[i + offset], next[i]];
    edit(next);
  }

  private commandList(commands: Command[], edit: (commands: Command[]) => void, actionOnly: boolean) {
    const robot = this.project().robot;
    const kinds = (actionOnly ? actionKinds : commandKinds).filter(kind => supports(kind, robot));
    let choice = kinds[0];
    const picker = select(Object.fromEntries(kinds.map(kind => [kind, COMMANDS[kind]])), choice, kind => { choice = kind; });
    const list = h('ol', { class: 'auto-commands', 'aria-label': actionOnly ? 'Waypoint actions' : 'Routine commands' });
    commands.forEach((command, i) => {
      const up = btn('↑', () => this.moveCommand(commands, i, -1, edit), 'Move earlier');
      const down = btn('↓', () => this.moveCommand(commands, i, 1, edit), 'Move later');
      up.disabled = i === 0;
      down.disabled = i === commands.length - 1;
      list.append(h('li', { class: 'auto-card', 'data-command': !actionOnly ? String(i) : undefined },
        h('div', { class: 'auto-command-title' },
          h('h3', { text: `${i + 1}. ${COMMANDS[command.kind]}` }),
          up, down, btn('Remove', () => edit(commands.filter((_, j) => j !== i)))),
        h('div', { class: 'auto-row' }, ...commandFields(command, replacement =>
          edit(commands.map((other, j) => i === j ? replacement : other))))));
    });
    return h('div', null, list, h('div', { class: 'auto-row' }, field(actionOnly ? 'Action type' : 'Command type', picker),
      btn(actionOnly ? 'Add action' : 'Add command', () => {
        if (commands.length >= (actionOnly ? 8 : MAX_COMMANDS)) return this.message('This list is full.');
        edit([...commands, defaults(choice)]);
      })));
  }

  private routineEditor() {
    const examples = h('select', { 'aria-label': 'Example routine' },
      ...Object.entries(SCENARIOS).map(([key, label]) => h('option', { value: key, text: label })));
    examples.value = this.routine.scenario;
    return h('div', { class: 'auto-editor' },
      h('h2', { text: 'Commands' }),
      h('p', { class: 'auto-muted' }, this.routineFromPlan ? 'Generated from the board. Routine edits are independent of the route.' :
        'Positive distance drives forward. Heading 0° faces +X and positive angles turn counterclockwise.'),
      !supports('fire', this.routine.robot) && h('p', { class: 'auto-muted' }, 'Slingshot commands are unavailable on Flop.'),
      h('div', { class: 'auto-row' }, field('Example routine', examples),
        btn('Load example', () => {
          this.updateRoutine(exampleRoutine(examples.value as Scenario));
          this.routineDirty = false;
          this.message(`Loaded example “${this.routine.name}”.`);
        })),
      this.commandList(this.routine.commands, commands => this.updateRoutine({ ...this.routine, commands }), false),
      this.codeEditor(), this.routine.scenario !== 'skills' && this.batchEditor());
  }

  private unappliedCode() { return this.codeDraft !== undefined && this.codeDraft !== formatCode(this.routine.commands); }

  private codeEditor() {
    const editor = h('textarea', { 'aria-label': 'Routine code', rows: 10, spellcheck: false,
      value: this.codeDraft ?? formatCode(this.routine.commands) });
    editor.oninput = () => { this.codeDraft = editor.value; this.refreshTransport(); };
    return h('details', { class: 'auto-card', open: this.codeDraft !== undefined }, h('summary', null, 'Edit code'),
      h('p', { class: 'auto-muted' }, 'One call per line: drive_for(inches), turn_to(degrees), set_speed(0.2–1), intake(-1/0/1), arm_to("L3"), wait(seconds), wait_for_bag(), wind(), fire(), stm(). Optional second timeout for drive/turn/arm; optional timeout for bag/wind/fire/stm. Use # comments. This is a command language, not Python or JavaScript.'),
      editor, btn('Apply code', () => this.guard(() => {
        const routine = compileCode(editor.value, this.routine);
        this.updateRoutine(routine); this.message('Code applied. Ready to run or save.');
      })));
  }

  private batchEditor() {
    let count = 3, seed = 42;
    const variation = h('input', { type: 'checkbox' });
    return h('details', { class: 'auto-card' }, h('summary', null, 'Reliability test'),
      h('p', { class: 'auto-muted' }, 'Repeats the saved starting conditions. Seeded variation adds up to ±0.4 in and ±2° to the robot start.'),
      h('div', { class: 'auto-row' }, field('Runs', numeric(count, 1, 5, 1, v => { count = v; })),
        field('Seed', numeric(seed, 0, 4294967295, 1, v => { seed = v; })),
        h('label', null, variation, ' Vary starts'),
        btn('Start batch', () => this.startBatch(count, seed, variation.checked))));
  }

  private startBatch(count: number, seed: number, vary: boolean) {
    this.guard(() => {
      numberIn(count, 1, 5, 'Run count');
      numberIn(seed, 0, 4294967295, 'Seed');
      if (this.busy || this.batch) return;
      const routine = this.validateRoutine();
      this.reset();
      this.batch = { count, seed, vary, results: [], routine };
      void this.launch(routine, 'run', vary ? seed : undefined);
    });
  }

  private validateRoutine() {
    if (this.unappliedCode()) throw new Error('Apply your code before running.');
    const routine = parseProject(JSON.stringify(this.routine)) as Routine;
    if (!routine.commands.length) throw new Error('Add at least one command before running.');
    return routine;
  }

  private refreshTransport() {
    if (this.tab === 'plan') {
      fill(this.transport, this.generateButton('Test plan', true));
      return;
    }
    const exec = this.runner?.execution;
    const skills = this.routine.scenario === 'skills';
    const activeSkills = !!this.runner?.codingSkills && this.runner.phase !== 'ended' && (!!this.runner.elapsed || exec?.state === 'running');
    const run = btn(exec?.state === 'paused' || this.runner?.paused ? 'Resume' : 'Run', () => this.run(false), undefined, true);
    const pause = btn('Pause', () => { this.runner?.pause(); this.refreshTransport(); this.paint(false); });
    const stop = btn(this.batch ? 'Cancel batch' : 'Stop', () => {
      if (this.batch) {
        const done = this.batch.results;
        this.reset(false);
        setText(this.result, `Batch cancelled after ${done.length} completed runs.`);
      } else if (skills) this.runner?.endEarly();
      else this.runner?.stopRoutine();
      this.refreshTransport();
      this.paint();
    });
    const reset = btn('Reset scenario', () => this.guard(() => void this.launch(this.validateRoutine(), 'ready')));
    const step = btn('Execute next command', () => this.run(true), 'Finish the current command or run the next one, then freeze physics.');
    run.disabled = step.disabled = this.busy || !!this.batch || exec?.state === 'running';
    if (this.unappliedCode()) run.disabled = step.disabled = true;
    if (skills) {
      step.disabled = true;
      if (this.runner?.paused) run.disabled = this.busy || this.unappliedCode();
      if (activeSkills && !this.runner?.paused && exec?.state !== 'paused') run.disabled = true;
    }
    pause.disabled = (skills ? !activeSkills || !!this.runner?.paused : exec?.state !== 'running') || !!this.batch;
    stop.disabled = !this.batch && (this.busy || !exec || exec.terminal);
    if (skills) stop.disabled = !activeSkills || this.runner?.phase !== 'running';
    reset.disabled = this.busy || !!this.batch;
    const replay = btn(this.showReplay ? 'Show route map' : 'Show 3D field', () => {
      this.showReplay = !this.showReplay;
      this.nextReplay = 0;
      this.refreshTransport();
      this.paint();
    });
    replay.disabled = !this.runner;
    const handReset = btn('Reset robot (RSC5)', () => {
      if (this.runner?.resetSkillsRobot()) this.message('Robot reset; possessed bags removed. The match clock continues and code restarts.');
    });
    handReset.disabled = !activeSkills || this.runner?.phase !== 'running';
    const load = btn('Load red zone', () => this.runner?.requestLoad('red'));
    load.disabled = !activeSkills || this.runner?.phase !== 'running';
    fill(this.transport, run, pause, stop, reset, !skills && step, replay, skills && handReset, skills && load);
  }

  private run(single: boolean) {
    this.guard(() => {
      const exec = this.runner?.execution;
      if (this.runner?.codingSkills && this.runner.paused) { this.runner.resume(false); this.refreshTransport(); return; }
      if (exec && !exec.terminal) {
        exec.run(single);
        this.refreshTransport();
      } else void this.launch(this.validateRoutine(), single ? 'step' : 'run');
    });
  }

  private async launch(routine: Routine, mode: 'ready' | 'run' | 'step', seed?: number) {
    this.runner?.stopRoutine();
    this.runner?.sim.dispose();
    this.runner = undefined;
    this.preview(undefined, this.replay);
    this.replayReady = false;
    this.resultShown = false;
    this.skillsResult = undefined;
    if (!this.batch) setText(this.result, '');
    const preparation = new AbortController();
    this.preparation = preparation;
    this.busy = true;
    this.refreshTransport();
    const runner = new MatchRunner();
    try {
      await runner.startRoutine(routine, seed, preparation.signal, this.skillsLoader);
      if (this.closed || this.preparation !== preparation) { runner.sim.dispose(); return; }
      this.runner = runner;
      if (runner.codingSkills) {
        runner.setup.stopTimeOptIn = this.skillsStopTime;
        runner.onEnd = result => { this.skillsResult = result; recordFinish(result); addAttempt(result); this.refreshTransport(); };
      }
      this.loadedRoutine = routine;
      this.originalScore = this.score(routine, runner);
      if (mode !== 'ready') runner.execution!.run(mode === 'step');
    } catch (error) {
      runner.sim.dispose();
      if (this.preparation !== preparation) return;
      this.batch = undefined;
      this.message(`Could not start the scenario. ${(error as Error).message}`);
    } finally {
      if (this.preparation === preparation && !this.closed) {
        this.preparation = undefined;
        this.busy = false;
        this.refreshTransport();
        this.paint();
      }
    }
  }

  private score(routine: Routine, runner: MatchRunner) {
    const score = runner.live().score;
    if (routine.scenario === 'stm') return score.byKind.L3;
    if (routine.scenario === 'l4') return score.byKind.L4;
    return score.total;
  }

  private finish() {
    if (this.resultShown || !this.runner || !this.loadedRoutine) return;
    if (this.runner.codingSkills) {
      if (!this.skillsResult) return;
      this.resultShown = true;
      const record = skillsSummary();
      setText(this.result, `Skills result · Score ${this.skillsResult.score.total} · Stop Time ${this.skillsResult.stopTime} s · ${record.attemptsLeft.auto} of 3 counted attempts left. Run again or return to the menu to view your record.`);
      return;
    }
    this.resultShown = true;
    const exec = this.runner.execution!;
    const routeLength = exec.path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - exec.path[i].x, p.y - exec.path[i].y), 0);
    const rotation = exec.path.slice(1).reduce((sum, p, i) => {
      const angle = p.heading - exec.path[i].heading;
      return sum + Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    }, 0);
    const gained = this.score(this.loadedRoutine, this.runner) - this.originalScore;
    const { outcome } = this.loadedRoutine;
    const motion = routeLength > IN || rotation > 5 * DEG;
    const success = exec.state === 'complete' && (outcome === 'score' ? gained > 0 : outcome === 'motion' ? motion : true);
    const reason = exec.state !== 'complete' ? exec.message :
      outcome === 'score' ? (gained > 0 ? `Scored ${gained} new points.` : 'No new points in the target goal.') :
      outcome === 'possession' ? 'Bag pickup verified by physics contacts.' :
      motion ? `Measured ${formatIn(routeLength)} in of travel and ${Math.round(rotation / DEG)}° of rotation.` : 'No meaningful robot movement detected.';
    const result: RunResult = { success, elapsed: exec.elapsed, reason };
    if (!this.batch) {
      const label = exec.state === 'stopped' ? 'Stopped' : success ? 'Success' : 'Failed';
      setText(this.result, `${label} · ${exec.elapsed.toFixed(2)} s · ${reason}`);
      return;
    }
    const batch = this.batch;
    batch.results.push(result);
    const passes = batch.results.filter(r => r.success).length;
    setText(this.result, `${passes} passed, ${batch.results.length - passes} failed · ${batch.results.length}/${batch.count} runs · seed ${batch.seed}\n` +
      batch.results.map((r, i) => `${i + 1}. ${r.success ? 'Pass' : 'Fail'} · ${r.elapsed.toFixed(2)} s · ${r.reason}`).join('\n'));
    if (batch.results.length < batch.count) {
      const seed = batch.vary ? (batch.seed + batch.results.length) >>> 0 : undefined;
      requestAnimationFrame(() => { if (this.batch === batch) void this.launch(batch.routine, 'run', seed); });
    } else this.batch = undefined;
  }

  frame(dt: number, now: number) {
    const exec = this.runner?.execution;
    if (exec?.state === 'running' || (this.runner?.codingSkills && exec?.terminal)) this.runner?.frame(dt, []);
    if (exec?.terminal || this.runner?.phase === 'ended') this.finish();
    if (this.showReplay && this.runner && now >= this.nextReplay) {
      const started = performance.now();
      const ready = this.preview(this.runner, this.replay);
      const ended = performance.now();
      // Leave time for simulation and input between expensive software-rendered frames.
      this.nextReplay = ended + Math.max(42, (ended - started) * 3);
      if (ready && !this.replayReady) {
        this.replayReady = true;
        this.paint(false);
      }
    }
    const state = exec?.state ?? '';
    const stateChanged = state !== this.lastState;
    if (stateChanged) {
      this.lastState = state;
      this.refreshTransport();
    }
    if ((exec?.index ?? -1) !== this.lastIndex || stateChanged) {
      this.lastIndex = exec?.index ?? -1;
      this.highlight();
    }
    if (now - this.lastPaint > 80 && (this.runner || this.busy)) {
      this.lastPaint = now;
      this.paint(false);
    }
  }

  private highlight() {
    const exec = this.runner?.execution;
    for (const row of this.inspector.querySelectorAll<HTMLElement>('[data-command]')) {
      const active = !!exec && !exec.terminal && exec.index === Number(row.dataset.command);
      if (active) row.setAttribute('aria-current', 'step');
      else row.removeAttribute('aria-current');
    }
  }

  private paint(warn = true) {
    const project = this.project();
    const runner = this.tab === 'routine' || this.routineFromPlan === this.plan ? this.runner : undefined;
    const exec = runner?.execution;
    const live = runner?.live();
    const current = runner?.robotPose();
    const route = this.tab === 'plan' ? this.plan : this.routineFromPlan;
    const start = this.initial(project);
    this.map.hidden = this.showReplay && this.replayReady && !!runner;
    this.replay.hidden = !this.map.hidden;
    if (!this.map.hidden) drawMap(this.map, {
      robot: project.robot, start, current, bags: runner?.bagPositions() ?? scenarioBags(scenarioSetup(project), project.scenario),
      waypoints: route?.waypoints ?? [], path: exec?.path ?? [], selected: this.tab === 'plan' ? this.selected : -1,
    });
    const label = exec ? exec.state[0].toUpperCase() + exec.state.slice(1) : 'Ready';
    const active = exec?.routine.commands[exec.index];
    const arm = live?.mechanisms?.[0];
    setText(this.telemetry, this.busy ? 'Loading scenario…' : exec ?
      `${runner?.codingSkills ? `Skills · ${runner.timeRemaining.toFixed(1)} s left · ` : ''}${label} · ${exec.elapsed.toFixed(2)} s simulation · ${active && !exec.terminal ? `${exec.index + 1}. ${COMMANDS[active.kind]} · ` : ''}${!exec.terminal ? exec.progress : ''}\n` +
      `Pose ${formatIn(current!.x)}, ${formatIn(current!.y)} in · ${(current!.heading / DEG).toFixed(1)}° · ${formatIn(current!.speed)} in/s · Score ${live!.score.total}\n` +
      `Arm ${((arm?.armAngleRad ?? 0) / DEG).toFixed(0)}° · Intake ${arm?.intake ?? 0} · Bag ${runner?.routineHasBag() ? 'held' : 'clear'} · Slingshot ${arm?.slingshot ?? 'unavailable'}\nRoutine owns the robot. Manual controls are disabled in the workspace.` : '');
    if (warn) {
      this.highlight();
      const feedback = route && !planError(route) ? routeFeedback(route, start) : undefined;
      fill(this.warnings, route && planError(route) && h('p', { role: 'alert' }, planError(route)), feedback && h('p', null, `Estimated route and action time · ${feedback.seconds.toFixed(1)} s`),
        feedback?.warnings.length ? h('ul', null, ...feedback.warnings.map(line => h('li', null, line))) : null,
        route && h('p', { class: 'auto-muted' }, 'Geometric clearance alone cannot predict physical pickups or scores.'));
    }
  }
}
