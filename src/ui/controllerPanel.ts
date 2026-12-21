// Live, read-only IQ-style input monitor. Values come from the same input and
// physics state used by the match; this panel never sends robot commands.
import './controllerPanel.css';
import type { DriverInput } from '../types';
import { h, isolateKeys, setText } from './dom';

export type SlingshotState = 'ready' | 'settling' | 'queued' | 'winding' | 'released' | 'empty' | 'unavailable';
export interface ControllerPanelState {
  robotName: string;
  robotId?: string;
  /** The actual active input source, e.g. Keyboard, Gamepad, or VEX IQ · USB. */
  sourceLabel: string;
  armAngleRad?: number;
  armRangeRad?: readonly [number, number];
  held?: boolean;
  intake?: number;
  slingshot?: SlingshotState;
  stm?: string;
}
export interface ControllerPanel {
  update(input: DriverInput, state: ControllerPanelState): void;
  setVisible(visible: boolean): void;
  setExpanded(expanded: boolean): void;
  /** Show/hide the monitor; expanding it is a separate action. */
  toggle(): void;
  destroy(): void;
}

const BUTTONS = [
  ['lUp', 'L▲', 72, 18], ['lDown', 'L▼', 72, 38],
  ['rUp', 'R▲', 248, 18], ['rDown', 'R▼', 248, 38],
  ['eUp', 'E▲', 120, 123], ['eDown', 'E▼', 139, 149],
  ['fUp', 'F▲', 200, 123], ['fDown', 'F▼', 181, 149],
] as const;
const SLINGSHOT_LABEL: Record<SlingshotState, string> = {
  ready: 'Loaded · ready', settling: 'Bag settling · wait', queued: 'Shot queued', winding: 'Winding', released: 'Released',
  empty: 'Wound · no bag', unavailable: 'Not fitted',
};
const axis = (value: number) => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
let current: ControllerPanel | undefined;
let sequence = 0;

export function createControllerPanel(): ControllerPanel {
  current?.destroy();
  const id = `cvs-controller-details-${++sequence}`;
  const title = h('span', { class: 'cvs-controller-title', text: 'Controller & robot' });
  const source = h('span', { class: 'cvs-controller-source', text: 'Input unavailable' });
  const chevron = h('span', { class: 'cvs-controller-chevron', text: '⌃', 'aria-hidden': 'true' });
  const toggle = h('button', {
    type: 'button', class: 'cvs-controller-toggle', 'aria-controls': id,
    'aria-expanded': 'false', 'aria-label': 'Expand controller and robot status',
  }, title, source, chevron);
  // Keep mouse clicks from stealing driving focus, while retaining Tab/Enter
  // accessibility. Space on this button is isolated from the driving hotkeys.
  toggle.addEventListener('mousedown', event => event.preventDefault());
  toggle.addEventListener('keydown', event => {
    if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault();
  });

  const diagram = h('div', { class: 'cvs-controller-diagram' });
  // Only static, source-owned SVG markup is interpolated here. Player/device
  // names and telemetry are always assigned with textContent/setAttribute.
  diagram.innerHTML = `<svg viewBox="0 0 320 182" role="img" aria-label="Live controller inputs">
    <path class="cvs-iq-body" d="M69 46 C44 45 32 59 27 87 L17 149 Q13 175 31 175 Q48 176 64 150 L84 128 L236 128 L256 150 Q272 176 289 175 Q307 175 303 149 L293 87 C288 59 276 45 251 46 Z"/>
    <path class="cvs-iq-face" d="M111 51 H209 L223 80 L212 112 H108 L97 80 Z"/>
    <text class="cvs-iq-mark" x="160" y="77">IQ</text>
    <rect class="cvs-iq-indicator" x="148" y="89" width="24" height="5" rx="2.5"/>
    <circle class="cvs-iq-well" cx="73" cy="85" r="28"/>
    <circle class="cvs-iq-well" cx="247" cy="85" r="28"/>
    <path class="cvs-iq-cross" d="M73 61 V109 M49 85 H97 M247 61 V109 M223 85 H271"/>
    <g data-stick="left"><circle class="cvs-iq-thumb" cx="73" cy="85" r="16"/><circle class="cvs-iq-thumb-ring" cx="73" cy="85" r="10"/></g>
    <g data-stick="right"><circle class="cvs-iq-thumb" cx="247" cy="85" r="16"/><circle class="cvs-iq-thumb-ring" cx="247" cy="85" r="10"/></g>
    ${BUTTONS.map(([key, label, x, y]) => `<g class="cvs-iq-button" data-button="${key}"><rect x="${x - 19}" y="${y - 8}" width="38" height="17" rx="7"/><text x="${x}" y="${y + 4}">${label}</text></g>`).join('')}
    <text class="cvs-iq-stick-label" x="73" y="124">LEFT</text><text class="cvs-iq-stick-label" x="247" y="124">RIGHT</text>
  </svg>`;
  const svg = diagram.querySelector('svg')!;
  const sticks = { left: diagram.querySelector('[data-stick="left"]')!, right: diagram.querySelector('[data-stick="right"]')! };
  const buttonEls = BUTTONS.map(([key]) => ({ key, el: diagram.querySelector(`[data-button="${key}"]`)! }));

  const robot = h('div', { class: 'cvs-controller-robot', text: 'Robot status' });
  const metric = (label: string) => {
    const value = h('b', { text: '—' });
    const title = h('span', { text: label });
    const el = h('div', { class: 'cvs-controller-metric' }, title, value);
    return { el, title, value };
  };
  const arm = metric('Arm'), bag = metric('Bag'), intake = metric('Intake'), slingshot = metric('Slingshot');
  const travel = h('div', { class: 'cvs-controller-travel', hidden: true });
  const travelFill = h('i');
  travel.append(travelFill);
  arm.el.append(travel);
  const metrics = h('div', { class: 'cvs-controller-metrics' }, arm.el, bag.el, intake.el, slingshot.el);
  const stm = h('p', { class: 'cvs-controller-stm', hidden: true });
  const note = h('p', { class: 'cvs-controller-note', text: 'Live inputs · highlights show pressed controls' });
  const details = h('div', { id, class: 'cvs-controller-details', hidden: true }, diagram, robot, metrics, stm, note);
  const root = h('section', { class: 'cvs-controller-panel', hidden: true, 'aria-label': 'Controller and robot monitor' }, toggle, details);
  isolateKeys(root);
  document.body.append(root);
  let expanded = false;
  let latestInput: DriverInput | undefined;
  let latestState: ControllerPanelState | undefined;
  let lastTravel: number | undefined;

  function syncVisibility() {
    document.body.classList.toggle('cvs-controller-on', !root.hidden);
    document.body.classList.toggle('cvs-controller-expanded', !root.hidden && expanded);
    // Paint the latest controls immediately on opening, even while paused.
    if (!root.hidden && expanded && latestInput && latestState) panel.update(latestInput, latestState);
  }
  function setExpanded(value: boolean) {
    if (expanded === value) return;
    expanded = value;
    details.hidden = !value;
    toggle.setAttribute('aria-expanded', String(value));
    toggle.setAttribute('aria-label', `${value ? 'Collapse' : 'Expand'} controller and robot status`);
    chevron.textContent = value ? '⌄' : '⌃';
    syncVisibility();
  }
  toggle.addEventListener('click', () => setExpanded(!expanded));

  const panel: ControllerPanel = {
    update(input, state) {
      const label = state.sourceLabel || 'Input unavailable';
      if (source.title !== label) {
        setText(source, label);
        source.title = label;
      }
      latestInput = input;
      latestState = state;
      if (!expanded || root.hidden) return;

      setText(robot, state.robotName || 'Robot status');
      const leftX = axis(input.leftX), leftY = axis(input.leftY), rightX = axis(input.rightX), rightY = axis(input.rightY);
      for (const [side, x, y] of [['left', leftX, leftY], ['right', rightX, rightY]] as const) {
        const transform = `translate(${(x * 12).toFixed(1)} ${(-y * 12).toFixed(1)})`;
        if (sticks[side].getAttribute('transform') !== transform) sticks[side].setAttribute('transform', transform);
        sticks[side].classList.toggle('is-active', Math.hypot(x, y) > 0.05);
      }
      for (const { key, el } of buttonEls) el.classList.toggle('is-active', !!input[key]);
      const pressed = BUTTONS.filter(([key]) => input[key]).map(([, label]) => label).join(', ');
      const description = `Live inputs. Left stick ${Math.round(leftX * 100)}, ${Math.round(leftY * 100)} percent; right stick ${Math.round(rightX * 100)}, ${Math.round(rightY * 100)} percent. ${pressed ? `Pressed: ${pressed}.` : 'No buttons pressed.'}`;
      if (svg.getAttribute('aria-label') !== description) svg.setAttribute('aria-label', description);

      const angle = state.armAngleRad;
      setText(arm.value, typeof angle === 'number' && Number.isFinite(angle) ? `${Math.round(angle * 180 / Math.PI)}°` : '—');
      const range = state.armRangeRad;
      const hasTravel = typeof angle === 'number' && Number.isFinite(angle) && range && range.every(Number.isFinite) && range[1] > range[0];
      const percent = hasTravel ? Math.round(Math.max(0, Math.min(1, (angle! - range[0]) / (range[1] - range[0]))) * 100) : undefined;
      if (percent !== lastTravel) {
        lastTravel = percent;
        if (travel.hidden !== !hasTravel) travel.hidden = !hasTravel;
        if (percent === undefined) arm.el.removeAttribute('title');
        else {
          travelFill.style.width = `${percent}%`;
          arm.el.title = `Arm at ${percent}% of its travel`;
        }
      }
      setText(bag.value, state.held === undefined ? '—' : state.held ? 'Held' : 'None');
      bag.el.classList.toggle('is-active', state.held === true);
      const xg = state.robotId === 'xg';
      setText(slingshot.title, xg ? 'Catapult' : 'Slingshot');
      setText(intake.title, xg ? 'Claw' : 'Intake');
      const amount = state.intake;
      setText(intake.value, typeof amount !== 'number' || !Number.isFinite(amount) ? '—' : amount > 0.05 ? (xg ? 'Close' : 'In') : amount < -0.05 ? (xg ? 'Open' : 'Reverse') : (xg ? 'Hold' : 'Stopped'));
      intake.el.classList.toggle('is-warning', typeof amount === 'number' && amount < -0.05);
      setText(slingshot.value, state.slingshot ? SLINGSHOT_LABEL[state.slingshot] ?? '—' : '—');
      slingshot.el.classList.toggle('is-active', state.slingshot === 'ready');
      if (stm.hidden !== !state.stm) stm.hidden = !state.stm;
      setText(stm, state.stm ? `${xg ? 'XG' : 'STM'} · ${state.stm}` : '');
    },
    setVisible(value) {
      if (root.hidden === !value) return;
      root.hidden = !value;
      syncVisibility();
    },
    setExpanded,
    toggle() { root.hidden = !root.hidden; syncVisibility(); },
    destroy() {
      root.remove();
      document.body.classList.remove('cvs-controller-on', 'cvs-controller-expanded');
      if (current === panel) current = undefined;
    },
  };
  current = panel;
  return panel;
}
