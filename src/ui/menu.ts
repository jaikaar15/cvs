// Main menu: mode picker, robot per slot, loader setting, AI difficulty, Skills Stop Time opt-in, Controls panel
// (keyboard maps for players 1 and 2 + live gamepad list) and a Skills record peek. Remembers the last setup.
import './ui.css';
import { MODE_INFO, type AiDifficulty, type DriverKind, type LoaderMode, type MatchSetup, type ModeId, type RobotSlot } from '../modes/setup';
import { DEFAULT_HOTKEYS, getSettings, onSettings } from '../settings';
import { GamepadDriver, mapGamepad } from '../input/gamepad';
import { isVexGamepadId } from '../input/vexController';
import { h, fill, isolateKeys } from './dom';
import { gamepadRows, keyLabel, keyboardRows, type ControlRow } from './controls';
import { isPractice, isSkills, modeHasAi, TEAM_NAME } from './format';
import { effectiveKeymap } from './settingsModel';
import { openSettings } from './settingsPanel';
import { playCue } from './sound';
import { MODE_IDS, loadLastSetup, mergeRobots, saveLastSetup, setupForMode, type MenuRobot } from './setupStore';
import { PRACTICE_DRILLS } from '../modes/practice';
import { teamPanel } from './team';
import { resetSession, summary as skillsSummary } from './skillsRecord';

export type { MenuRobot } from './setupStore';
export interface MainMenuOptions {
  robots: MenuRobot[];
  onStart(setup: MatchSetup, lan: boolean): void;
  onJoin(lan: boolean): void;
  onAutonomous?(): void;
}

const LOADER_INFO: Record<LoaderMode, { name: string; line: (skills: boolean) => string }> = {
  realistic: { name: 'Realistic', line: () => 'A field loader places the next bag about 1.2 s after the Load Zone clears.' },
  instant: { name: 'Instant', line: () => 'The next bag goes in the moment the Load Zone is clear.' },
  manual: {
    name: 'Manual',
    line: (skills) => (skills ? 'You call each load: Load button or Space (red zone).' : 'You call each load: Load button, or Space = red zone, Enter = blue zone.'),
  },
};

const AI_INFO: Record<AiDifficulty, { name: string; line: string }> = {
  rookie: { name: 'Rookie', line: 'Moves slower and considers fewer bags.' },
  regular: { name: 'Regular', line: 'A steady teammate.' },
  world: { name: 'World-class', line: 'Fast, sharp and decisive.' },
};

const DRIVER_NAME: Record<DriverKind, string> = { player1: 'You · Player 1', player2: 'Player 2', ai: 'AI', remote: 'Online friend' };

let root: HTMLElement | null = null;
let padTimer: ReturnType<typeof setInterval> | null = null;
let padListener: (() => void) | null = null;
let unSettings: (() => void) | null = null;

/** Display order: Practice first, then Teamwork, then Skills. */
const MENU_MODES: ModeId[] = ['practice', ...MODE_IDS.filter((m) => m !== 'practice')];

/** Open the main menu over the 3D view. Calling it again re-opens it with fresh options. */
function watchIntro() {
  const movie = h('video', { src: import.meta.env.BASE_URL + 'level-up-intro.mp4', controls: true, playsinline: true, 'aria-label': 'Level Up game introduction' });
  const dialog = h('dialog', { class: 'cvs-intro', 'aria-label': 'Level Up game introduction' },
    movie, h('button', { class: 'cvs-btn', text: 'Back to menu', onclick: () => dialog.close() }));
  document.body.append(dialog);
  dialog.addEventListener('close', () => { movie.pause(); dialog.remove(); }, { once: true });
  movie.addEventListener('ended', () => dialog.close());
  dialog.showModal();
  void movie.play().catch(() => { /* Native controls remain available. */ });
}

export function showMainMenu(opts: MainMenuOptions): void {
  hideMainMenu();
  const robots = mergeRobots(opts.robots);
  let setup = loadLastSetup(robots);

  const modeGrid = h('div', { class: 'cvs-modes', role: 'radiogroup', 'aria-label': 'Game mode' });
  const options = h('div', { class: 'cvs-options' });
  const record = h('div', { class: 'cvs-record-peek' });
  const summaryLine = h('div', { class: 'cvs-menu-summary' });
  const startBtn = h('button', { class: 'cvs-btn cvs-btn-primary cvs-start', type: 'button', text: 'Start match' });
  const lan = h('input', { type: 'checkbox', checked: true });
  const lanLabel = h('label', null, lan, ' Local network');
  const joinBtn = h('button', { class: 'cvs-btn', type: 'button', text: 'Join', onclick: () => opts.onJoin(lan.checked) });
  const padList = h('div', { class: 'cvs-pads' });

  const remember = () => saveLastSetup(setup);
  const robotName = (id: string) => robots.find((r) => r.id === id)?.name ?? id;
  const playable = () => MODE_INFO[setup.mode].available && setup.robots.every((s) => robots.some((r) => r.id === s.robot && r.available));

  function refreshFooter() {
    const info = MODE_INFO[setup.mode];
    const bits = [info.name, setup.robots.map((s) => robotName(s.robot)).join(' + '),
      setup.mode === 'practice' && setup.drill ? `${PRACTICE_DRILLS[setup.drill].name} · Manual loader` : `${LOADER_INFO[setup.loader].name} loader`];
    if (setup.aiDifficulty && modeHasAi(setup.mode)) bits.push(`AI ${AI_INFO[setup.aiDifficulty].name}`);
    if (isSkills(setup.mode)) bits.push(setup.stopTimeOptIn ? 'Stop Time on' : 'Stop Time off');
    summaryLine.textContent = bits.join(' · ');
    startBtn.disabled = !playable();
    lanLabel.hidden = setup.mode !== 'teamwork-online';
    joinBtn.hidden = setup.mode !== 'teamwork-online';
    startBtn.textContent = setup.mode === 'teamwork-online' ? 'Host' : isSkills(setup.mode) ? `Start ${info.name} run` : isPractice(setup.mode) ? 'Start practice' : 'Start match';
  }

  function selectMode(mode: ModeId) {
    if (!MODE_INFO[mode].available) return;
    setup = setupForMode(mode, setup, robots);
    for (const card of modeGrid.querySelectorAll<HTMLButtonElement>('.cvs-mode')) {
      const on = card.dataset.mode === mode;
      card.classList.toggle('is-on', on);
      card.setAttribute('aria-checked', String(on));
    }
    renderOptions();
    renderRecord();
    refreshFooter();
    remember();
  }

  // ---- mode cards ----
  for (const id of MENU_MODES) {
    if (!MODE_INFO[id]) continue;
    const info = MODE_INFO[id];
    const slots = setupForMode(id).robots.length;
    const title = info.name.replace(/^Teamwork\s*[–-]\s*/, '');
    const card = h('button', {
      class: `cvs-mode${info.available ? '' : ' is-soon'}`, type: 'button', role: 'radio', 'data-mode': id,
      'aria-checked': 'false', disabled: !info.available, onclick: () => selectMode(id),
    },
      h('span', { class: 'cvs-mode-tag' },
        isPractice(id)
          ? h('span', { class: 'cvs-tag-practice', text: 'Practice' })
          : h('span', { class: info.teamwork ? 'cvs-tag-team' : 'cvs-tag-skills', text: info.teamwork ? 'Teamwork' : 'Skills' }),
        h('span', { class: 'cvs-dim', text: ` · ${slots} robot${slots > 1 ? 's' : ''}` })),
      h('span', { class: 'cvs-mode-name', text: title }),
      h('span', { class: 'cvs-mode-blurb', text: info.blurb }),
      !info.available && h('span', { class: 'cvs-soon', text: 'Coming soon' }),
    );
    modeGrid.append(card);
  }

  // ---- setup options (rebuilt when the mode changes) ----
  let groupSeq = 0;
  function radioGroup<T extends string>(label: string, values: readonly T[], current: T, item: (v: T) => { name: string; line: string; disabled?: boolean; soon?: boolean }, onPick: (v: T) => void) {
    const name = `cvs-r${++groupSeq}`;
    return h('fieldset', { class: 'cvs-field' },
      h('legend', { text: label }),
      h('div', { class: 'cvs-choices' }, ...values.map((v) => {
        const it = item(v);
        return h('label', { class: `cvs-choice${it.disabled ? ' is-disabled' : ''}` },
          h('input', { type: 'radio', name, value: v, checked: v === current, disabled: !!it.disabled, onchange: () => onPick(v) }),
          h('span', { class: 'cvs-choice-body' },
            h('span', { class: 'cvs-choice-name' }, it.name, it.soon && h('span', { class: 'cvs-soon', text: 'Coming soon' })),
            it.line && h('span', { class: 'cvs-choice-line', text: it.line })));
      })));
  }

  function slotTitle(slot: RobotSlot, i: number) {
    if (isSkills(setup.mode)) return 'Your robot';
    return `Team ${i + 1} · ${TEAM_NAME[slot.team]} station · ${DRIVER_NAME[slot.driver]}`;
  }

  function renderOptions() {
    const skills = isSkills(setup.mode);
    const parts: (HTMLElement | false)[] = [];
    setup.robots.forEach((slot, i) => {
      if (setup.mode === 'teamwork-ai' && slot.driver === 'ai') {
        parts.push(h('fieldset', { class: 'cvs-field' }, h('legend', { text: slotTitle(slot, i) }),
          h('p', { class: 'cvs-note', text: robotName(slot.robot) })));
        return;
      }
      const group = radioGroup(slotTitle(slot, i), robots.map((r) => r.id), slot.robot,
        (id) => { const r = robots.find((x) => x.id === id)!; return { name: r.name, line: r.description ?? '', disabled: !r.available, soon: !r.available }; },
        (id) => { setup.robots[i] = { ...setup.robots[i], robot: id }; if (id !== 'robohive') delete setup.drill; renderOptions(); refreshFooter(); remember(); });
      group.classList.add('cvs-robots');
      parts.push(group);
    });

    if (isPractice(setup.mode) && setup.robots[0].robot === 'robohive') {
      parts.push(radioGroup('Practice start', ['free', 'stm', 'manual-l3', 'l4'] as const, setup.drill ?? 'free',
        v => v === 'free' ? { name: 'Free drive', line: 'Standard field start with unlimited loads.' }
          : { name: PRACTICE_DRILLS[v].name, line: PRACTICE_DRILLS[v].description },
        v => { setup.drill = v === 'free' ? undefined : v; renderOptions(); refreshFooter(); remember(); }));
    }

    const loader = radioGroup('Match loads', ['realistic', 'instant', 'manual'] as const, setup.loader,
      (v) => ({ name: LOADER_INFO[v].name, line: LOADER_INFO[v].line(skills) }),
      (v) => { setup.loader = v; refreshFooter(); remember(); });
    loader.append(h('p', { class: 'cvs-note', text: isPractice(setup.mode)
      ? 'Practice: unlimited loads through both Load Zones, no clock, not ranked. Loads still wait for a clear zone (SG7).'
      : skills
      ? 'Skills: 4 red + 4 blue loads, all through the red Load Zone (RSC3). A load goes in only when no bag touches the zone and no robot is in it (SG7).'
      : 'A load goes in only when no bag touches that Load Zone and no robot is in it (SG7). Bags that leave the field stay out (SG4).' }));
    if (setup.drill && isPractice(setup.mode)) {
      parts.push(h('p', { class: 'cvs-note', text: 'Drills use manual loads. Retry restores the same starting position and bag.' }));
    } else parts.push(loader);

    if (modeHasAi(setup.mode)) {
      parts.push(radioGroup('AI partner', ['rookie', 'regular', 'world'] as const, setup.aiDifficulty ?? 'regular',
        (v) => ({ name: AI_INFO[v].name, line: AI_INFO[v].line }),
        (v) => { setup.aiDifficulty = v; refreshFooter(); remember(); }));
    }

    if (skills) {
      const box = h('input', { type: 'checkbox', checked: !!setup.stopTimeOptIn, onchange: () => { setup.stopTimeOptIn = box.checked; refreshFooter(); remember(); } });
      parts.push(h('fieldset', { class: 'cvs-field' },
        h('legend', { text: 'Stop Time (RSC8)' }),
        h('label', { class: 'cvs-check' }, box,
          h('span', null,
            h('span', { class: 'cvs-choice-name', text: 'Record a Stop Time' }),
            h('span', { class: 'cvs-choice-line', text: 'Adds a “Done – stop now” button. The time left when you stop is your Stop Time. It doesn’t change the score; it only breaks ties in the Skills rankings (T17). Opt in before the run.' })))));
    }
    fill(options, ...parts);
  }

  function renderRecord() {
    if (!isSkills(setup.mode)) { record.hidden = true; return; }
    record.hidden = false;
    const s = skillsSummary();
    const best = (n: number | undefined) => (n === undefined ? '–' : String(n));
    fill(record,
      h('div', { class: 'cvs-panel-title' }, 'Skills record', h('span', { class: 'cvs-dim', text: ' · this event' })),
      h('div', { class: 'cvs-record-stats' },
        stat('Driving', best(s.bestDriving?.score), `${s.attemptsLeft.driving} of 3 left`),
        stat('Auto', best(s.bestAuto?.score), `${s.attemptsLeft.auto} of 3 left`),
        stat('Combined', String(s.combined), 'ranks by this (T17)')),
      h('button', { class: 'cvs-btn cvs-btn-ghost cvs-btn-sm', type: 'button', text: 'New event (reset attempts)', onclick: () => { resetSession(); renderRecord(); } }));
  }

  // ---- controls ----
  const tableHolder = h('div', null, controlsTable());
  const hk = (a: keyof typeof DEFAULT_HOTKEYS) => keyLabel(DEFAULT_HOTKEYS[a]);
  const controls = h('section', { class: 'cvs-panel cvs-controls' },
    h('div', { class: 'cvs-panel-head' },
      h('div', { class: 'cvs-panel-title', text: 'Controls' }),
      h('button', { class: 'cvs-btn cvs-btn-ghost cvs-btn-sm', type: 'button', text: 'Change keys…', onclick: () => { playCue('click'); openSettings(); } })),
    tableHolder,
    h('p', { class: 'cvs-note cvs-hotline' },
      ...([['Shift', 'precision drive (hold)'], [hk('pause'), 'pause'], [hk('toggleCard'), 'controls card'], [hk('mute'), 'mute'], [hk('camera'), 'camera'],
        [`${hk('preset1')}–${hk('preset4')}`, 'arm presets L1–L4'], [hk('stow'), 'stow']] as [string, string][])
        .flatMap(([k, t], i) => [i ? ' · ' : '', h('kbd', { text: k }), ` ${t}`])),
    h('p', { class: 'cvs-note', text: 'Gamepad 1 drives player 1 and gamepad 2 drives player 2. While you use a gamepad, it overrides that player’s keys.' }),
    h('div', { class: 'cvs-panel-sub', text: 'Connected controllers' }),
    padList,
  );

  startBtn.onclick = () => {
    if (!playable()) return;
    remember();
    const chosen: MatchSetup = { ...setup, robots: setup.robots.map((r) => ({ ...r })) };
    playCue('click');
    hideMainMenu();
    opts.onStart(chosen, lan.checked);
  };

  root = h('div', { class: 'cvs-overlay cvs-menu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'CVS main menu' },
    h('div', { class: 'cvs-menu-panel' },
      h('header', { class: 'cvs-menu-head' },
        h('div', { class: 'cvs-brand' }, h('b', { text: 'CVS' }), h('span', { text: 'Crappy Vex Simulator' })),
        h('div', { class: 'cvs-menu-headright' },
          h('div', { class: 'cvs-dim cvs-menu-game', text: 'VEX IQ Level Up · Game Manual v2.1' }),
          h('button', { class: 'cvs-btn cvs-btn-sm', type: 'button', text: 'Watch intro', onclick: watchIntro }),
          h('button', { class: 'cvs-btn cvs-btn-sm cvs-settings-btn', type: 'button', onclick: () => { playCue('click'); openSettings(); } },
            h('span', { class: 'cvs-gear', 'aria-hidden': 'true', text: '⚙' }), 'Settings'))),
      teamPanel(robots, chosen => { saveLastSetup(chosen); hideMainMenu(); opts.onStart(chosen, false); }),
      h('section', { class: 'cvs-section' }, h('div', { class: 'cvs-section-title', text: 'Mode' }), modeGrid),
      h('div', { class: 'cvs-menu-cols' },
        h('section', { class: 'cvs-panel cvs-setup' }, h('div', { class: 'cvs-panel-title', text: 'Setup' }), options, record),
        controls),
      h('footer', { class: 'cvs-menu-foot' }, summaryLine,
        opts.onAutonomous && h('button', { class: 'cvs-btn', type: 'button', text: 'Strategy & autonomous', onclick: opts.onAutonomous }),
        lanLabel, joinBtn, startBtn)));
  isolateKeys(root);
  document.body.append(root);

  selectMode(setup.mode);
  startPadWatch(padList);
  // key / gamepad remaps made in Settings show up here straight away
  unSettings = onSettings(() => fill(tableHolder, controlsTable()));
  startBtn.focus({ preventScroll: true });
}

export function hideMainMenu(): void {
  unSettings?.();
  unSettings = null;
  if (padTimer) clearInterval(padTimer);
  padTimer = null;
  if (padListener) {
    removeEventListener('gamepadconnected', padListener);
    removeEventListener('gamepaddisconnected', padListener);
    padListener = null;
  }
  if (root) {
    if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    root.remove();
    root = null;
  }
}

export function isMainMenuOpen(): boolean { return !!root; }

function stat(label: string, value: string, sub: string) {
  return h('div', { class: 'cvs-stat' }, h('span', { class: 'cvs-stat-label', text: label }), h('b', { text: value }), h('span', { class: 'cvs-stat-sub', text: sub }));
}

function keycaps(groups: string[][]): HTMLElement {
  const out = h('span', { class: 'cvs-keys' });
  groups.forEach((g, gi) => {
    if (gi) out.append(h('span', { class: 'cvs-dim', text: ' / ' }));
    const nums = g.length === 4 && g.every((k) => k.startsWith('Num '));
    if (nums) out.append(h('span', { class: 'cvs-dim cvs-num', text: 'Num' }));
    for (const k of g) out.append(h('kbd', { text: nums ? k.slice(4) : k }));
  });
  return out;
}

function controlsTable(): HTMLElement {
  const s = getSettings();
  const p1 = keyboardRows(effectiveKeymap(0, s.keys), 'red zone'), p2 = keyboardRows(effectiveKeymap(1, s.keys), 'blue zone'), pad = gamepadRows(s.padButtons);
  const byAction = (rows: ControlRow[]) => new Map(rows.map((r) => [r.action, r]));
  const m2 = byAction(p2), mp = byAction(pad);
  const cell = (r?: ControlRow, zone?: 'red' | 'blue') => h('td', null,
    r ? keycaps(r.keys) : h('span', { class: 'cvs-dim', text: '–' }),
    r && zone && r.action === 'Match load' && h('span', { class: `cvs-zone-tag is-${zone}`, text: zone }));
  return h('div', { class: 'cvs-table-wrap' }, h('table', { class: 'cvs-keytable' },
    h('thead', null, h('tr', null, h('th', null), h('th', { text: 'Player 1' }), h('th', { text: 'Player 2' }), h('th', { text: 'Gamepad' }))),
    h('tbody', null, ...p1.map((r) => h('tr', null,
      h('th', { scope: 'row' }, r.action, r.hint && h('span', { class: 'cvs-hint', text: r.action === 'Match load' ? 'manual loader' : r.hint })),
      cell(r, 'red'), cell(m2.get(r.action), 'blue'), cell(mp.get(r.action)))))));
}

function startPadWatch(list: HTMLElement) {
  const driver = new GamepadDriver();
  let sig: string | null = null;
  const dots: HTMLElement[] = [];
  const tick = () => {
    const pads = driver.pads();
    const nextSig = pads.map((p) => `${p.index}:${p.id}:${p.mapping}`).join('|');
    if (nextSig !== sig) {
      sig = nextSig;
      dots.length = 0;
      if (!pads.length) {
        fill(list, h('div', { class: 'cvs-pad-empty', text: 'No controllers detected. Plug one in and press any button on it.' }));
      } else {
        fill(list, ...pads.map((p, i) => {
          const dot = h('span', { class: 'cvs-pad-dot', title: 'Lights up while you press something' });
          dots.push(dot);
          const vex = isVexGamepadId(p.id);
          return h('div', { class: 'cvs-pad' },
            h('span', { class: 'cvs-pad-player', text: i < 2 ? `P${i + 1}` : `#${i + 1}` }),
            dot,
            h('span', { class: 'cvs-pad-name', title: p.id, text: prettyPadName(p.id) }),
            h('span', { class: `cvs-pad-tag${p.mapping === 'standard' || vex ? '' : ' is-warn'}`, text: vex ? 'VEX IQ' : p.mapping === 'standard' ? 'standard' : 'non-standard mapping' }));
        }));
      }
    }
    pads.forEach((p, i) => {
      const inp = mapGamepad(p);
      const active = [inp.leftX, inp.leftY, inp.rightX, inp.rightY].some((v) => v !== 0) || p.buttons.some((b) => b.pressed);
      dots[i]?.classList.toggle('is-on', active);
    });
  };
  tick();
  padTimer = setInterval(tick, 150);
  padListener = tick;
  addEventListener('gamepadconnected', padListener);
  addEventListener('gamepaddisconnected', padListener);
}

function prettyPadName(id: string): string {
  // Chrome: "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)"
  const s = id.replace(/\s*\((?:STANDARD GAMEPAD\s*)?Vendor:.*\)\s*$/i, '').replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '').trim();
  return s || id;
}
