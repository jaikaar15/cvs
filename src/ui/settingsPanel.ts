import { hasMetalField } from '../render/metalField';
// Settings screen (General / Controls). Everything writes through updateSettings() from src/settings.ts.
// Controls: driving feel, keyboard remapping per player ("click a row, then press a key"), gamepad mapping
// ("click a row, press a gamepad button"), hotkeys (fixed), and the experimental VEX IQ Controller connect +
// raw-byte diagnostics panel.
import './ui.css';
import { getSettings, onSettings, resetSettings, updateSettings, type CvsSettings } from '../settings';
import { connectVexController, type VexConnection } from '../input/vexController';
import { DEFAULT_HOTKEYS } from '../settings';
import { h, fill, isolateKeys } from './dom';
import { keyLabel } from './controls';
import {
  CAMERA_INFO, GRAPHICS_INFO, HOTKEY_ACTIONS, SPEED_CAPS, STICK_INFO,
  isBindableCode, keyRows, newPress, padRows, pressedButtons, pushLine, toHex, withKey, withPadButton,
  type KeyAction, type Player,
} from './settingsModel';
import { playCue } from './sound';
import type { PadAction } from '../settings';

export interface SettingsOptions { tab?: Tab; onClose?(): void }
type Tab = 'general' | 'controls';

let root: HTMLElement | null = null;
let onCloseCb: (() => void) | undefined;
let lastTab: Tab = 'general';
let returnFocus: HTMLElement | null = null;
let teardown: (() => void)[] = [];

// The VEX connection outlives the Settings screen (the engine can read it via getVexConnection()).
let vex: VexConnection | null = null;
let vexLines: string[] = [];
export const getVexConnection = (): VexConnection | null => vex;

export const isSettingsOpen = (): boolean => !!root;

export function openSettings(opts: SettingsOptions = {}): void {
  if (root) { onCloseCb = opts.onClose; return; }
  onCloseCb = opts.onClose;
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;

  let tab: Tab = opts.tab ?? lastTab;
  let writing = false;
  const write = (patch: Partial<CvsSettings>) => { writing = true; try { updateSettings(patch); } finally { writing = false; } };

  const body = h('div', { class: 'cvs-set-body' });
  const tabBtns = (['general', 'controls'] as Tab[]).map((t) => h('button', {
    class: 'cvs-tab', type: 'button', role: 'tab', 'data-tab': t, text: t === 'general' ? 'General' : 'Controls',
    onclick: () => { tab = lastTab = t; stopCapture(); render(); },
  }));

  // ---------- capture (keyboard / gamepad) ----------
  type Capture = { kind: 'key'; player: Player; action: KeyAction; focus: string } | { kind: 'pad'; action: PadAction; focus: string };
  let capture: Capture | null = null;
  let padRaf = 0, padTimeout: ReturnType<typeof setTimeout> | null = null;

  const onCaptureKey = (e: KeyboardEvent) => {
    if (!capture) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.code === 'Escape') { const f = capture.focus; stopCapture(); render(f); return; }
    if (capture.kind !== 'key' || !isBindableCode(e.code)) return;
    const { player, action, focus } = capture;
    stopCapture();
    write({ keys: withKey(getSettings().keys, player, action, e.code) });
    playCue('click');
    render(focus);
  };

  function stopCapture() {
    capture = null;
    removeEventListener('keydown', onCaptureKey, true);
    if (padRaf) cancelAnimationFrame(padRaf);
    padRaf = 0;
    if (padTimeout) clearTimeout(padTimeout);
    padTimeout = null;
  }

  function startKeyCapture(player: Player, action: KeyAction, focus: string) {
    const same = capture?.kind === 'key' && capture.player === player && capture.action === action;
    stopCapture();
    if (same) { render(focus); return; }
    capture = { kind: 'key', player, action, focus };
    addEventListener('keydown', onCaptureKey, true);
    render(focus);
  }

  function startPadCapture(action: PadAction, focus: string) {
    const same = capture?.kind === 'pad' && capture.action === action;
    stopCapture();
    if (same) { render(focus); return; }
    const pads = () => (navigator.getGamepads ? Array.from(navigator.getGamepads()) : []);
    const held = pressedButtons(pads());
    capture = { kind: 'pad', action, focus };
    addEventListener('keydown', onCaptureKey, true); // Esc cancels
    const poll = () => {
      if (capture?.kind !== 'pad') return;
      const b = newPress(pads(), held);
      if (b != null) {
        stopCapture();
        write({ padButtons: withPadButton(getSettings().padButtons, action, b) });
        playCue('click');
        render(focus);
        return;
      }
      padRaf = requestAnimationFrame(poll);
    };
    padRaf = requestAnimationFrame(poll);
    padTimeout = setTimeout(() => { if (capture?.kind === 'pad') { stopCapture(); render(focus); } }, 10000);
    render(focus);
  }

  // ---------- building blocks ----------
  const section = (title: string, ...kids: (Node | false | null)[]) =>
    h('section', { class: 'cvs-set-section' }, h('h3', { text: title }), ...kids);

  function toggle(key: keyof Pick<CvsSettings, 'sound' | 'endgameCue' | 'resumeCountdown' | 'showControlsCard' | 'showStats' | 'mouseTurn'>, name: string, line: string, after?: () => void) {
    const input = h('input', { type: 'checkbox', role: 'switch', 'data-focus': key, checked: !!getSettings()[key], onchange: () => { write({ [key]: input.checked } as Partial<CvsSettings>); after?.(); } });
    return h('label', { class: 'cvs-switch' }, input, h('span', { class: 'cvs-switch-track', 'aria-hidden': 'true' }),
      h('span', { class: 'cvs-switch-text' }, h('span', { class: 'cvs-choice-name', text: name }), line && h('span', { class: 'cvs-choice-line', text: line })));
  }

  let groupSeq = 0;
  function choice<T extends string | number>(values: readonly T[], current: T, item: (v: T) => { name: string; line?: string }, onPick: (v: T) => void, cols = values.length) {
    const name = `cvs-set-r${++groupSeq}`;
    return h('div', { class: 'cvs-choices', style: { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }, role: 'radiogroup' },
      ...values.map((v) => {
        const it = item(v);
        return h('label', { class: 'cvs-choice' },
          h('input', { type: 'radio', name, value: String(v), checked: v === current, onchange: () => onPick(v) }),
          h('span', { class: 'cvs-choice-body' }, h('span', { class: 'cvs-choice-name', text: it.name }), it.line && h('span', { class: 'cvs-choice-line', text: it.line })));
      }));
  }

  function slider(name: string, min: number, max: number, step: number, value: number, fmt: (v: number) => string, onInput: (v: number) => void, disabled = false) {
    const out = h('output', { class: 'cvs-range-val', text: fmt(value) });
    const input = h('input', {
      type: 'range', min: String(min), max: String(max), step: String(step), value: String(value), disabled,
      'aria-label': name,
      oninput: () => { const v = Number(input.value); out.textContent = fmt(v); onInput(v); },
    });
    return h('label', { class: `cvs-range${disabled ? ' is-disabled' : ''}` }, h('span', { class: 'cvs-choice-name', text: name }), input, out);
  }

  // ---------- General ----------
  function general(): HTMLElement[] {
    const s = getSettings();
    const volume = (key: 'masterVolume' | 'robotVolume' | 'fieldVolume', name: string) =>
      slider(name, 0, 100, 1, s[key], v => v + '%', v => write({ [key]: v }), !s.sound);
    const preview = (cue: 'fire' | 'score', text: string) => h('button', {
      class: 'cvs-btn cvs-btn-sm', type: 'button', text, disabled: !s.sound, onclick: () => playCue(cue),
    });
    return [
      section('Sound',
        h('div', { class: 'cvs-switches' },
          toggle('sound', 'Sound effects', 'Press M during a match to switch sound on or off.', () => render('sound')),
          toggle('endgameCue', 'Endgame cue', 'Three taps at 15 seconds left.')),
        h('div', { class: 'cvs-mixer' },
          volume('masterVolume', 'Overall volume'), volume('robotVolume', 'Robot volume'), volume('fieldVolume', 'Field volume')),
        h('div', { class: 'cvs-audition' }, preview('fire', 'Test launch'), preview('score', 'Test score'))),
      section('Match',
        h('div', { class: 'cvs-switches' },
          toggle('resumeCountdown', 'Resume countdown', '3-2-1 before play continues after a pause.'),
          toggle('showControlsCard', 'Controls card', 'Key reminder card during a match (H toggles it).'),
          toggle('showStats', 'Stats panel', 'Bag held, FPS, loads left and active input.'))),
      section('Camera',
        h('p', { class: 'cvs-note cvs-set-lead', text: 'Starting view. V or Tab cycles views during a match.' }),
        choice(['overview', 'chase', 'driver', 'fpv', 'top'] as const, s.camera, (v) => CAMERA_INFO[v], (v) => write({ camera: v }), 5),
        slider('Camera angle', 15, 75, 1, s.cameraAngle, (v) => `${v}°`, (v) => write({ cameraAngle: v }))),
      section('Graphics',
        choice(hasMetalField() ? ['low', 'fast', 'nice', 'ultra', 'max'] as const : ['low', 'fast', 'nice', 'ultra'] as const, s.graphics, (v) => GRAPHICS_INFO[v], (v) => write({ graphics: v }), 4)),
    ];
  }

  // ---------- Controls ----------
  function controls(): HTMLElement[] {
    const s = getSettings();
    const capKey = (p: Player, a: KeyAction) => capture?.kind === 'key' && capture.player === p && capture.action === a;
    const rows1 = keyRows(0, s.keys), rows2 = keyRows(1, s.keys);
    const keyCell = (p: Player, r: (typeof rows1)[number]) => {
      const id = `k${p}:${r.action}`;
      const capturing = capKey(p, r.action);
      return h('td', null, h('button', {
        class: `cvs-bind${capturing ? ' is-capturing' : ''}${r.isDefault ? '' : ' is-custom'}`, type: 'button', 'data-focus': id,
        title: r.conflicts.length ? `Also used by: ${r.conflicts.join(', ')}` : r.isDefault ? 'Default key. Click, then press a key.' : 'Custom key. Click, then press a key.',
        onclick: () => startKeyCapture(p, r.action, id),
      }, capturing ? h('span', { class: 'cvs-bind-wait', text: 'Press a key… (Esc cancels)' }) : h('kbd', { text: r.label }),
      !capturing && r.conflicts.length > 0 && h('span', { class: 'cvs-bind-warn', 'aria-label': 'conflict', text: '!' })));
    };
    const keyTable = h('div', { class: 'cvs-table-wrap' }, h('table', { class: 'cvs-table cvs-bindtable' },
      h('thead', null, h('tr', null, h('th', { text: 'Action' }), h('th', { text: 'Player 1' }), h('th', { text: 'Player 2' }))),
      h('tbody', null, ...rows1.map((r, i) => h('tr', null,
        h('th', { scope: 'row' }, r.name, r.hint && h('span', { class: 'cvs-hint', text: r.hint })),
        keyCell(0, r), keyCell(1, rows2[i]))))));

    const hotTable = h('div', { class: 'cvs-hotkeys' }, ...HOTKEY_ACTIONS.map((a) =>
      h('span', { class: 'cvs-hotkey' }, h('kbd', { text: keyLabel(DEFAULT_HOTKEYS[a.action]) }), h('span', { text: a.name }))));

    const padList = padRows(s.padButtons);
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => !!p && p.connected) : [];
    const padTable = h('div', { class: 'cvs-table-wrap' }, h('table', { class: 'cvs-table cvs-bindtable' },
      h('thead', null, h('tr', null, h('th', { text: 'Action' }), h('th', { text: 'Gamepad button' }))),
      h('tbody', null, ...padList.map((r) => {
        const id = `p:${r.action}`;
        const capturing = capture?.kind === 'pad' && capture.action === r.action;
        return h('tr', null,
          h('th', { scope: 'row' }, r.name, r.hint && h('span', { class: 'cvs-hint', text: r.hint })),
          h('td', null, h('button', {
            class: `cvs-bind${capturing ? ' is-capturing' : ''}${r.isDefault ? '' : ' is-custom'}`, type: 'button', 'data-focus': id,
            title: r.conflicts.length ? `Also used by: ${r.conflicts.join(', ')}` : 'Click, then press a button on the controller.',
            onclick: () => startPadCapture(r.action, id),
          }, capturing ? h('span', { class: 'cvs-bind-wait', text: 'Press a gamepad button… (Esc cancels)' }) : h('kbd', { text: r.label }),
          !capturing && r.conflicts.length > 0 && h('span', { class: 'cvs-bind-warn', 'aria-label': 'conflict', text: '!' }))));
      }))));

    return [
      section('Driving feel',
        h('div', { class: 'cvs-set-sub', text: 'Stick response' }),
        choice(['normal', 'precise'] as const, s.stickResponse, (v) => STICK_INFO[v], (v) => write({ stickResponse: v }), 2),
        h('div', { class: 'cvs-set-sub', text: 'Top speed' }),
        choice(SPEED_CAPS, s.speedCap, (v) => ({ name: `${Math.round(v * 100)} %`, line: v === 1 ? 'Full motor speed.' : v === 0.75 ? 'A little calmer.' : 'For learning the controls.' }), (v) => write({ speedCap: v }), 3),
        h('div', { class: 'cvs-switches cvs-set-gap' },
          toggle('mouseTurn', 'Mouse turning', 'Move the mouse left/right to turn while driving (click the field to capture the mouse).', () => render('mouseTurn'))),
        slider('Mouse sensitivity', 0.2, 3, 0.1, s.mouseSensitivity, (v) => `×${v.toFixed(1)}`, (v) => write({ mouseSensitivity: v }), !s.mouseTurn)),
      section('Keyboard',
        h('p', { class: 'cvs-note cvs-set-lead', text: 'Click a key, then press the new one. A ! marks a key that is used twice.' }),
        keyTable,
        h('div', { class: 'cvs-set-sub', text: 'Hotkeys (fixed)' }),
        hotTable,
        h('div', { class: 'cvs-set-actions' },
          h('button', { class: 'cvs-btn cvs-btn-sm', type: 'button', text: 'Reset keyboard', onclick: () => { stopCapture(); write({ keys: { p1: {}, p2: {} } }); render(); } }))),
      section('Gamepad',
        h('p', { class: 'cvs-note cvs-set-lead', text: pads.length
          ? `Click an action, then press a button. Connected: ${pads.map((p) => p.id.replace(/\s*\(.*\)\s*$/, '')).join(', ')}.`
          : 'No gamepad detected. Plug one in and press a button, then click an action and press the new button.' }),
        padTable,
        h('div', { class: 'cvs-set-actions' },
          h('button', { class: 'cvs-btn cvs-btn-sm', type: 'button', text: 'Reset gamepad', onclick: () => { stopCapture(); write({ padButtons: {} }); render(); } }))),
      vexSection(),
    ];
  }

  // ---------- VEX IQ Controller ----------
  let diag: HTMLPreElement | null = null;
  let unRaw: (() => void) | null = null;
  let diagTimer: ReturnType<typeof setInterval> | null = null;
  let diagDirty = false;
  let nativeStatus: HTMLElement | null = null;

  function attachVex() {
    unRaw?.();
    unRaw = null;
    if (diagTimer) clearInterval(diagTimer);
    diagTimer = null;
    if (!vex) return;
    unRaw = vex.onRaw((bytes, src) => {
      const t = new Date();
      const stamp = `${String(t.getMinutes()).padStart(2, '0')}:${String(t.getSeconds()).padStart(2, '0')}.${String(t.getMilliseconds()).padStart(3, '0')}`;
      vexLines = pushLine(vexLines, `${stamp} ${src} [${bytes.length}] ${toHex(bytes)}`);
      diagDirty = true;
    });
    diagTimer = setInterval(() => {
      if (nativeStatus && vex?.transport === 'native') nativeStatus.textContent = vex.description;
      if (vex?.transport === 'gamepad' || vex?.transport === 'native') {
        const inp = vex.getInput();
        if (inp) {
          const on = Object.entries(inp).filter(([, v]) => v === true).map(([k]) => k).join(' ');
          const line = `LX ${inp.leftX.toFixed(2)} LY ${inp.leftY.toFixed(2)} RX ${inp.rightX.toFixed(2)} RY ${inp.rightY.toFixed(2)}${on ? ` · ${on}` : ''}`;
          if (line !== vexLines[vexLines.length - 1]) { vexLines = pushLine(vexLines, line); diagDirty = true; }
        }
      }
      if (diagDirty && diag) { diag.textContent = vexLines.join('\n') || 'Waiting for data…'; diag.scrollTop = diag.scrollHeight; }
      diagDirty = false;
    }, 100);
  }
  teardown.push(() => { unRaw?.(); if (diagTimer) clearInterval(diagTimer); });

  function vexSection(): HTMLElement {
    const status = h('div', { class: 'cvs-vex-status' });
    const connect = h('button', { class: 'cvs-btn cvs-btn-primary cvs-btn-sm', type: 'button', 'data-focus': 'vex', text: vex && vex.transport !== 'unsupported' ? 'Reconnect' : 'Connect controller' });
    const disconnect = h('button', { class: 'cvs-btn cvs-btn-sm', type: 'button', text: 'Disconnect', hidden: !vex || vex.transport === 'unsupported' });
    const clear = h('button', { class: 'cvs-btn cvs-btn-ghost cvs-btn-sm', type: 'button', text: 'Clear', onclick: () => { vexLines = []; diagDirty = true; if (diag) diag.textContent = 'Waiting for data…'; } });
    diag = h('pre', { class: 'cvs-vex-diag', 'aria-label': 'Raw controller data', text: vexLines.join('\n') || (vex ? 'Waiting for data…' : 'Not connected.') });

    nativeStatus = vex?.transport === 'native' ? h('span', {class:'cvs-dim',text:vex.description}) : null;
    const showStatus = () => fill(status, vex
      ? h('span', null,
        h('span', { class: `cvs-vex-dot${vex.transport === 'unsupported' ? ' is-bad' : ''}` }),
        h('b', { text: vex.transport === 'unsupported' ? 'Not connected' : `Connected via ${vex.transport === 'native' ? 'CVS USB' : vex.transport === 'hid' ? 'WebHID' : vex.transport === 'serial' ? 'Web Serial' : 'Gamepad API'}` }),
        nativeStatus ?? h('span', { class: 'cvs-dim', text: ` · ${vex.description}` }),
        vex.error && h('span', { class: 'cvs-vex-err', text: vex.error }))
      : h('span', { class: 'cvs-dim', text: 'Not connected.' }));
    showStatus();

    connect.onclick = async () => {
      connect.disabled = true;
      fill(status, h('span', { class: 'cvs-dim', text: 'Looking for the USB controller…' }));
      try {
        if (vex) { try { await vex.disconnect(); } catch { /* ignore */ } }
        vex = await connectVexController(); // must run inside this click (WebHID / Web Serial need a user gesture)
        vexLines = [];
      } catch (err) {
        vex = null;
        fill(status, h('span', { class: 'cvs-vex-err', text: `Couldn’t connect: ${String((err as Error)?.message ?? err)}` }));
        connect.disabled = false;
        return;
      }
      connect.disabled = false;
      render('vex');
    };
    disconnect.onclick = async () => {
      try { await vex?.disconnect(); } catch { /* ignore */ }
      vex = null;
      vexLines = [];
      render('vex');
    };
    attachVex();

    const calibration = h('div', {class:'cvs-set-actions'});
    if (vex?.transport === 'native') {
      const message = h('span',{text:vex.calibrated ? 'Mapping saved. Move a stick to test.' : 'Hold each indicated control steady, then capture.'});
      const button = h('button',{class:'cvs-btn cvs-btn-sm',type:'button',text:vex.prompt});
      button.onclick = () => {
        try { vex?.capture?.(); message.textContent = vex?.calibrated && vex.prompt?.startsWith('Release') ? 'Mapping saved. Move a stick to test.' : 'Release the previous control, then hold the next.'; }
        catch(err){message.textContent=String((err as Error).message);}
        button.textContent=vex?.prompt??'Capture';
      };
      calibration.append(button,message);
    }
    return section('VEX IQ Controller (experimental)',
      h('p', { class: 'cvs-note cvs-set-lead', text: 'Power on the 2nd-gen VEX IQ controller and connect it with a USB-C data cable. CVS.app reads the controller through macOS. Player 1 can drive through the Gamepad API or a USB HID joystick report. Vendor-specific HID and serial data appear in Diagnostics for mapping.' }),
      h('div', { class: 'cvs-vex-row' }, connect, disconnect, status),
      h('div', { class: 'cvs-set-sub cvs-vex-diaghead' }, h('span', { text: 'Diagnostics (last 20 messages)' }), clear),
      calibration, diag);
  }

  // ---------- render ----------
  const overlay = h('div', { class: 'cvs-overlay cvs-settings', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Settings' });
  function render(focusId?: string) {
    const scroll = overlay.scrollTop;
    for (const b of tabBtns) { const on = b.dataset.tab === tab; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); }
    fill(body, ...(tab === 'general' ? general() : controls()));
    overlay.scrollTop = scroll;
    if (focusId) body.querySelector<HTMLElement>(`[data-focus="${CSS.escape(focusId)}"]`)?.focus({ preventScroll: true });
  }

  const done = h('button', { class: 'cvs-btn cvs-btn-primary', type: 'button', text: 'Done', onclick: () => closeSettings() });
  // two-step confirm (no native dialog): first click arms it for 4 s
  let armed: ReturnType<typeof setTimeout> | null = null;
  const resetAll: HTMLButtonElement = h('button', {
    class: 'cvs-btn cvs-btn-ghost', type: 'button', text: 'Reset all settings',
    onclick: () => {
      if (!armed) {
        resetAll.textContent = 'Click again to reset everything';
        resetAll.classList.add('is-armed');
        armed = setTimeout(() => { armed = null; resetAll.textContent = 'Reset all settings'; resetAll.classList.remove('is-armed'); }, 4000);
        return;
      }
      clearTimeout(armed);
      armed = null;
      resetAll.textContent = 'Reset all settings';
      resetAll.classList.remove('is-armed');
      stopCapture();
      writing = true;
      try { resetSettings(); } finally { writing = false; }
      render();
    },
  });
  teardown.push(() => { if (armed) clearTimeout(armed); });
  overlay.append(h('div', { class: 'cvs-set-panel' },
    h('header', { class: 'cvs-set-head' },
      h('h2', { text: 'Settings' }),
      h('div', { class: 'cvs-tabs', role: 'tablist' }, ...tabBtns),
      h('button', { class: 'cvs-btn cvs-btn-ghost cvs-set-close', type: 'button', 'aria-label': 'Close settings', text: '✕', onclick: () => closeSettings() })),
    body,
    h('footer', { class: 'cvs-set-foot' }, resetAll, done)));
  isolateKeys(overlay);
  overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !capture) closeSettings(); });

  const unSub = onSettings(() => { if (!writing && !capture) render(); });
  teardown.push(unSub, stopCapture);

  root = overlay;
  document.body.append(overlay);
  render();
  done.focus({ preventScroll: true });
}

export function closeSettings(): void {
  if (!root) return;
  for (const f of teardown) f();
  teardown = [];
  if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  root.remove();
  root = null;
  const cb = onCloseCb;
  onCloseCb = undefined;
  if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
  returnFocus = null;
  cb?.();
}
