// Pause menu (Esc). Resume (Esc again or the button), Restart, Settings, Main menu.
import './ui.css';
import { getSettings } from '../settings';
import { DEFAULT_HOTKEYS } from '../settings';
import { h, isolateKeys } from './dom';
import { keyLabel } from './controls';
import { playCue } from './sound';

export interface PauseOptions { onResume(): void; onRestart?(): void; onSettings(): void; onMenu(): void }

let root: HTMLElement | null = null;

export const isPauseOpen = (): boolean => !!root;

/** Show the pause menu. Each button hides it first, then calls its callback (Settings keeps it open underneath). */
export function showPause(opts: PauseOptions): void {
  hidePause();
  const act = (fn: () => void, keepOpen = false) => () => { playCue('click'); if (!keepOpen) hidePause(); fn(); };
  const resume = h('button', { class: 'cvs-btn cvs-btn-primary', type: 'button', onclick: act(opts.onResume) }, 'Resume', h('kbd', { text: keyLabel(DEFAULT_HOTKEYS.pause) }));
  const key = keyLabel(DEFAULT_HOTKEYS.pause);
  root = h('div', { class: 'cvs-overlay cvs-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Paused' },
    h('div', { class: 'cvs-pause-panel' },
      h('div', { class: 'cvs-lbl', text: 'Match paused' }),
      h('h2', { class: 'cvs-pause-title', text: 'Paused' }),
      h('p', { class: 'cvs-dim cvs-pause-hint', text: getSettings().resumeCountdown ? `${key} resumes with a 3-2-1 countdown.` : `${key} resumes straight away.` }),
      h('div', { class: 'cvs-pause-btns' },
        resume,
        opts.onRestart && h('button', { class: 'cvs-btn', type: 'button', text: 'Restart match', onclick: act(opts.onRestart) }),
        h('button', { class: 'cvs-btn', type: 'button', text: 'Settings', onclick: act(opts.onSettings, true) }),
        h('button', { class: 'cvs-btn cvs-btn-ghost', type: 'button', text: 'Main menu', onclick: act(opts.onMenu) }))));
  isolateKeys(root);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat) { e.preventDefault(); resume.click(); } });
  document.body.append(root);
  resume.focus({ preventScroll: true });
}

export function hidePause(): void {
  if (!root) return;
  if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  root.remove();
  root = null;
}
