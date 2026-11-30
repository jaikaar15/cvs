// In-match controls card (bottom-right): the current key bindings (with the player's overrides), arm presets 1–4
// and 0 stow, and the hotkeys. H toggles it (the engine calls toggle()). Re-renders when key bindings change.
import './ui.css';
import { getSettings, onSettings } from '../settings';
import { h, fill } from './dom';
import { controlsCardRows, type RobotControlLabels } from './settingsModel';

export interface ControlsCard {
  /** Set the robot name and show the card if settings.showControlsCard is on. */
  show(robotName: string, labels?: RobotControlLabels, online?: 'host' | 'guest'): void;
  toggle(): void;
  setVisible(v: boolean): void;
  destroy(): void;
}

let current: ControlsCard | null = null;

export function createControlsCard(): ControlsCard {
  current?.destroy();
  const title = h('div', { class: 'cvs-card-title' });
  const list = h('div', { class: 'cvs-card-rows' });
  const root = h('div', { class: 'cvs-ctrlcard', hidden: true, 'aria-label': 'Controls' }, title, list);
  document.body.append(root);

  let robot = '';
  let labels: RobotControlLabels = {};
  let keysSig = '';
  let seat: 'host' | 'guest' | undefined;
  const render = () => {
    const keys = getSettings().keys;
    const sig = JSON.stringify(keys) + JSON.stringify(labels) + (seat ?? '');
    if (sig === keysSig) return;
    keysSig = sig;
    fill(list, ...controlsCardRows(keys, labels, seat).map((r) => h('div', { class: 'cvs-card-row' },
      h('span', { class: 'cvs-card-label', text: r.label }),
      h('span', { class: 'cvs-keys' }, ...r.keys.flatMap((g, gi) => [
        gi ? h('span', { class: 'cvs-dim', text: '/' }) : null,
        ...g.map((k) => h('kbd', { text: k })),
      ])))));
  };
  const setTitle = () => { title.textContent = robot ? `${robot} · controls` : 'Controls'; };
  render();
  setTitle();

  let lastShowSetting = getSettings().showControlsCard;
  const unSub = onSettings((s) => {
    render();
    if (s.showControlsCard !== lastShowSetting) { lastShowSetting = s.showControlsCard; root.hidden = !s.showControlsCard; }
  });

  const card: ControlsCard = {
    show(name, l = {}, online) { robot = name; labels = l; seat = online; setTitle(); render(); root.hidden = !getSettings().showControlsCard; },
    toggle() { root.hidden = !root.hidden; },
    setVisible(v) { root.hidden = !v; },
    destroy() { unSub(); root.remove(); if (current === card) current = null; },
  };
  current = card;
  return card;
}
