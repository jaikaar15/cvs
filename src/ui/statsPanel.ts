// Small bottom-left stats card: bag held, FPS, loads left, active input. Shown only while settings.showStats is on
// (and setVisible(true)); follows the setting live.
import './ui.css';
import { getSettings, onSettings } from '../settings';
import { h, setText } from './dom';

export interface StatsPanel {
  update(s: { held: boolean; fps: number; loads: string; input: string }): void;
  setVisible(v: boolean): void;
  destroy(): void;
}

let current: StatsPanel | null = null;

export function createStatsPanel(): StatsPanel {
  current?.destroy();
  const held = h('b', { class: 'cvs-stat-held', text: 'No' });
  const fps = h('b', { text: '–' });
  const loads = h('b', { text: '–' });
  const input = h('b', { text: '–' });
  const row = (label: string, val: HTMLElement) => h('div', { class: 'cvs-statrow' }, h('span', { text: label }), val);
  const root = h('div', { class: 'cvs-statspanel', 'aria-label': 'Stats' },
    row('Held', held), row('FPS', fps), row('Loads', loads), row('Input', input));
  // sits in the bottom-left corner stack (above the status line) when index.html provides one
  const corner = document.getElementById('cvs-bl');
  if (corner) corner.prepend(root); else document.body.append(root);

  let wanted = true;
  const apply = () => { root.hidden = !(wanted && getSettings().showStats); };
  apply();
  const unSub = onSettings(apply);
  let lastHeld: boolean | null = null;

  const panel: StatsPanel = {
    update(s) {
      if (s.held !== lastHeld) {
        lastHeld = s.held;
        held.textContent = s.held ? 'Yes' : 'No';
        held.classList.toggle('is-on', s.held);
      }
      setText(fps, Number.isFinite(s.fps) ? String(Math.round(s.fps)) : '–');
      setText(loads, s.loads || '–');
      setText(input, s.input || '–');
    },
    setVisible(v) { wanted = v; apply(); },
    destroy() {
      unSub();
      root.remove();
      if (current === panel) current = null;
    },
  };
  current = panel;
  return panel;
}
