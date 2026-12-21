// Match setup, the interactive robot viewer and the assembly workshop share a single selection.
import './ui.css';
import './lobby.css';
import {
  ArrowRight,
  BookOpen,
  Bot,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  CodeXml,
  Crosshair,
  Gamepad2,
  Globe,
  History,
  Infinity as Unlimited,
  Keyboard,
  Layers3,
  Mouse,
  Plus,
  Minus,
  RotateCcw,
  Settings2,
  SlidersHorizontal,
  Target,
  Timer,
  UserRound,
  Users,
  Volume2,
  VolumeX,
  Wrench,
  X,
  type IconNode,
} from 'lucide';
import {
  MODE_INFO,
  type MatchSetup,
  type ModeId,
  type LoaderMode,
  type AiDifficulty,
  type PracticeDrill,
} from '../modes/setup';
import { PRACTICE_DRILLS, supportsDrill } from '../modes/practice';
import { getSettings, onSettings } from '../settings';
import { GamepadDriver, mapGamepad } from '../input/gamepad';
import { isVexGamepadId } from '../input/vexController';
import { h, fill, isolateKeys } from './dom';
import { gamepadRows, keyLabel, keyboardRows, type ControlRow } from './controls';
import { isSkills, LEVELS, LEVEL_NAME } from './format';
import { POINTS } from '../types';
import { effectiveKeymap } from './settingsModel';
import { openSettings } from './settingsPanel';
import { playCue, setMuted, isMuted } from './sound';
import { loadLastSetup, mergeRobots, saveLastSetup, setupForMode, type MenuRobot, SETUP_KEY } from './setupStore';
import { teamPanel, parseTeam, TEAM_KEY } from './team';
import { resetSession, summary as skillsSummary } from './skillsRecord';
import { readKey, safeStorage } from './storage';
import { Showroom, type StudioContext } from '../render/showroom';
import { icon, tool } from './icons';
import { workshop } from './workshop';
import { historyPanel } from './history';

export type { MenuRobot } from './setupStore';
export interface MainMenuOptions {
  robots: MenuRobot[];
  studio: StudioContext;
  onStart(setup: MatchSetup, lan: boolean): void;
  onJoin(lan: boolean): void;
  onAutonomous?(): void;
}

let root: HTMLElement | null = null;
let padTimer: ReturnType<typeof setInterval> | null = null;
let padListener: (() => void) | null = null;
let unSettings: (() => void) | null = null;
let teardown: (() => void) | undefined;
const profiles: Record<string, [string, string]> = {
  robohive: ['RoboHive', 'Chain conveyor  /  Slingshot  /  L4 lift'],
  flop: ['Flop', 'Hero bot  /  Roller intake  /  Pivot arm'],
  xg: ['XG Bot', 'Pneumatic claw  /  Flip arm  /  Catapult'],
};
const modes: [ModeId, string, string, IconNode][] = [
  ['teamwork-solo', 'Solo', 'One driver with 16 match loads', UserRound],
  ['teamwork-ai', 'AI partner', 'Share a score with Flop', Bot],
  ['teamwork-local', '2 players', 'Two drivers on one device', Users],
  ['teamwork-online', 'Online', 'Join a friend or host a match', Globe],
  ['driving-skills', 'Driving Skills', 'One minute with eight loads', Timer],
  ['auto-skills', 'Autonomous Coding Skills', 'Program a 60-second run', CodeXml],
];
const drills: ['free' | PracticeDrill, string, string, IconNode][] = [
  ['free', 'Free drive', 'Open field with unlimited loads', Unlimited],
  ['stm', 'STM → L3', 'Pick up, reverse and launch', Crosshair],
  ['manual-l3', 'Manual catapult → L3', 'Line up and fire the slingshot', Target],
  ['l4', 'Yellow bag → L4', 'Lift and throw onto the platform', Layers3],
  ['xg-l3', PRACTICE_DRILLS['xg-l3'].name, 'Fire a preloaded yellow bag at the pyramid', Target],
];
const loaders: Record<LoaderMode, string> = {
  realistic: 'The loader waits about 1.2 seconds after the zone clears.',
  instant: 'A new bag appears as soon as the load zone clears.',
  manual: 'Call each load with the assigned key or the on-screen button.',
};
function watchIntro() {
  const movie = h('video', {
    src: import.meta.env.BASE_URL + 'level-up-intro.mp4',
    controls: true,
    playsinline: true,
    'aria-label': 'Level Up game introduction',
  });
  const dialog = h(
    'dialog',
    { class: 'cvs-intro', 'aria-label': 'Level Up game introduction' },
    movie,
    h('button', { class: 'cvs-btn', text: 'Back to menu', onclick: () => dialog.close() })
  );
  document.body.append(dialog);
  dialog.addEventListener(
    'close',
    () => {
      movie.pause();
      dialog.remove();
    },
    { once: true }
  );
  movie.addEventListener('ended', () => dialog.close());
  dialog.showModal();
  void movie.play().catch(() => {
    /* Native controls remain available. */
  });
}

function reference() {
  const intro = h('button', { class: 'cvs-btn', text: 'Watch intro', hidden: true, onclick: watchIntro });
  if (import.meta.env.MODE !== 'shared') {
    void fetch(import.meta.env.BASE_URL + 'level-up-intro.mp4', { method: 'HEAD' })
      .then((r) => {
        intro.hidden = !r.ok || !r.headers.get('content-type')?.includes('video');
      })
      .catch(() => {});
  }
  return h(
    'div',
    null,
    h('p', {
      text: 'Score bags on your color pyramid or in a floor goal. Yellow bags can score on either pyramid and are the only bags that score on L4.',
    }),
    h(
      'div',
      { class: 'cv-points' },
      ...LEVELS.map((k) =>
        h(
          'div',
          null,
          h('span', { class: 'cvs-lbl', text: LEVEL_NAME[k] }),
          h('b', { text: POINTS[k] + ' pt' + (POINTS[k] === 1 ? '' : 's') })
        )
      )
    ),
    h('p', {
      text: 'Only the highest eligible level counts. A bag still touching a robot cannot score. The referee judges the final position after the field settles.',
    }),
    h('h3', { text: 'RoboHive scoring routes' }),
    h('p', {
      text: 'For L3, press 3 before pickup. The raised cradle clears the conveyor exit and the winch draws the tray down. Drive slowly into the bag. Aim the rear at the pyramid, wait for Ready and tap X to fire. From the load zone, C starts the automatic reverse shot.',
    }),
    h('p', {
      text: 'For L4, keep the arm stowed during pickup. Face the post, stop, press 4 to swing the loaded cradle forward, then 0 to lower it clear.',
    }),
    intro
  );
}

export function showMainMenu(opts: MainMenuOptions) {
  hideMainMenu();
  const robots = mergeRobots(opts.robots)
    .filter((r) => r.available)
    .sort((a, b) => Number(b.id === 'robohive') - Number(a.id === 'robohive'));
  let setup = loadLastSetup(robots);
  if (!readKey(safeStorage(), SETUP_KEY)) {
    setup = setupForMode('practice', null, robots);
    setup.robots[0].robot = robots[0].id;
  }
  const canvas = h('canvas', { class: 'cv-model', 'aria-label': '3D robot preview. Drag to orbit and scroll to zoom.' });
  const studio = new Showroom(opts.studio, canvas);
  const title = h('h1');
  const profile = h('div', { class: 'cv-profile' });
  const badge = h('div', { class: 'cv-kicker' });
  const loading = h('div', { class: 'cv-model-status', role: 'status' });
  const roster = h('div', { class: 'cv-roster', role: 'radiogroup', 'aria-label': 'Your robot' });
  const side = h('aside', { class: 'cv-sidebar' });
  const body = h('div', { class: 'cv-config' });
  const lan = h('input', { type: 'checkbox', checked: true });
  const join = h('button', { class: 'cvs-btn', text: 'Join', onclick: () => opts.onJoin(lan.checked) });
  const launch = h('button', {
    class: 'cvs-start cv-launch',
    type: 'button',
    onclick: () => {
      playCue('click');
      saveLastSetup(setup);
      hideMainMenu();
      opts.onStart(structuredClone(setup), lan.checked);
    },
  });
  const actions = h('div', { class: 'cv-startrow' }, join, launch);
  const groupTabs = h('div', { class: 'cv-segment', role: 'radiogroup', 'aria-label': 'Match type' });
  const setupPanel = h(
    'section',
    { class: 'cv-setup' },
    h('div', { class: 'cv-panel-title' }, h('h2', { text: 'Match setup' }), icon(SlidersHorizontal, 21)),
    groupTabs,
    body,
    actions
  );
  const padList = h('div', { class: 'cvs-pads' });
  const table = h('div');
  let build: ReturnType<typeof workshop> | undefined;
  let displayed = '';
  const selected = () => setup.robots[0].robot;
  const heading = (name: string) => h('div', { class: 'cv-label', text: name });
  function dialog(name: string, content: HTMLElement) {
    const modal = h(
      'dialog',
      { class: 'cv-modal', 'aria-label': name },
      h(
        'header',
        null,
        h('h2', { text: name }),
        tool('Close', X, () => modal.close())
      ),
      content
    );
    isolateKeys(modal);
    modal.onclose = () => {
      modal.remove();
      syncTeam();
    };
    modal.onclick = (e) => {
      if (e.target === modal) {
        const r = modal.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
      }
    };
    root!.append(modal);
    modal.showModal();
    return modal;
  }
  function showControls() {
    fill(table, controlsTable(selected()));
    const modal = dialog(
      'Controls',
      h(
        'section',
        { class: 'cvs-controls' },
        table,
        h('p', {
          class: 'cvs-note',
          text: selected() === 'xg'
            ? 'Hold Shift for precision drive. Press 1 to lower the claw or 4 to fold it. Aim the rear at the pyramid and stop for a green L3 ring. The gate switches automatically unless you override it for the shot.'
            : 'Hold Shift for precision drive. Use 3 for the sling, 4 for the lift and 0 to stow. Press H for the driving card, M for sound, V for cameras and Esc to pause.',
        }),
        h('h3', { text: 'Connected controllers' }),
        padList,
        h('br'),
        h('button', {
          class: 'cvs-btn',
          text: 'Change keys',
          onclick: () => {
            modal.close();
            openSettings({ tab: 'controls' });
          },
        })
      )
    );
  }
  function selectMode(mode: ModeId) {
    if (build) return;
    setup = setupForMode(mode, setup, robots);
    refresh();
  }
  function selectRobot(id: string) {
    if (build || selected() === id) return;
    setup.robots[0].robot = id;
    delete setup.drill;
    delete setup.drillSide;
    delete setup.floorPickup;
    refresh();
  }
  function move(delta: number) {
    selectRobot(robots[(robots.findIndex((r) => r.id === selected()) + delta + robots.length) % robots.length].id);
  }
  function preview(id: string) {
    const index = robots.findIndex((r) => r.id === id);
    const [name, features] = profiles[id] ?? [id, ''];
    title.textContent = name;
    profile.textContent = build ? 'Assembly viewer  /  258 steps' : features;
    badge.textContent = build
      ? 'Workshop'
      : 'Robot ' + String(index + 1).padStart(2, '0') + ' / ' + String(robots.length).padStart(2, '0');
    if (id === displayed) return;
    displayed = id;
    loading.textContent = 'Building ' + name + '…';
    studio
      .show(id)
      .then(() => {
        if (displayed === id) loading.textContent = '';
      })
      .catch((error) => {
        if (displayed !== id) return;
        console.warn('Model preview failed', error);
        displayed = '';
        fill(loading, h('button', { class: 'cvs-btn', text: 'Reload preview', onclick: () => preview(id) }));
      });
  }
  for (const robot of robots) {
    const radio = h('input', {
      type: 'radio',
      name: 'player-one',
      value: robot.id,
      'aria-label': robot.name,
      onchange: () => selectRobot(robot.id),
    });
    roster.append(
      h(
        'label',
        { class: 'cv-robot' },
        radio,
        import.meta.env.MODE !== 'shared'
          ? h('img', { src: import.meta.env.BASE_URL + 'previews/' + robot.id + '.webp', alt: '' })
          : icon(Bot, 30),
        h('b', { text: profiles[robot.id]?.[0] ?? robot.name }),
        icon(Check, 16)
      )
    );
  }
  for (const [label, id] of [
    ['Practice', 'practice'],
    ['Teamwork', 'teamwork-solo'],
    ['Skills', 'driving-skills'],
  ] as const) {
    groupTabs.append(
      h(
        'label',
        null,
        h('input', {
          type: 'radio',
          name: 'category',
          value: id,
          'data-mode': id,
          'aria-label': label === 'Practice' ? 'Practice ∞' : label,
          onchange: () => selectMode(id),
        }),
        h('span', { text: label })
      )
    );
  }
  function row(group: string, id: string, label: string, sub: string, node: IconNode, active: boolean, choose: () => void) {
    return h(
      'label',
      { class: 'cv-row' },
      h('input', { type: 'radio', name: group, value: id, checked: active, 'aria-label': label, onchange: choose }),
      icon(node, 21),
      h('div', null, h('b', { text: label }), h('small', { text: sub })),
      h('i', null, icon(Check, 13))
    );
  }
  function segment<T extends string>(label: string, entries: [T, string][], current: T, choose: (v: T) => void) {
    return h(
      'div',
      null,
      heading(label),
      h(
        'div',
        { class: 'cv-segment cv-small', role: 'radiogroup', 'aria-label': label },
        ...entries.map(([id, name]) =>
          h(
            'label',
            null,
            h('input', { type: 'radio', name: label, value: id, checked: id === current, onchange: () => choose(id) }),
            h('span', { text: name })
          )
        )
      )
    );
  }
  function refresh() {
    const { mode } = setup;
    const practice = mode === 'practice',
      skills = isSkills(mode),
      online = mode === 'teamwork-online';
    const category = practice ? mode : skills ? 'driving-skills' : 'teamwork-solo';
    const focus = document.activeElement;
    const focused = focus instanceof HTMLInputElement && body.contains(focus) ? [focus.name, focus.value] : null;
    for (const item of groupTabs.querySelectorAll('input')) item.checked = item.value === category;
    for (const item of roster.querySelectorAll('input')) item.checked = item.value === selected();
    const rows = h('div', { class: 'cv-rows', role: 'radiogroup', 'aria-label': practice ? 'Practice start' : 'Game mode' });
    fill(body, heading(practice ? 'Practice start' : skills ? 'Skills challenge' : 'Team setup'), rows);
    if (practice) {
      for (const [id, label, sub, node] of drills) {
        if (id !== 'free' && !supportsDrill(selected(), id)) continue;
        rows.append(
          row('drill', id, label, sub, node, id === (setup.drill ?? 'free'), () => {
            setup.drill = id === 'free' ? undefined : id;
            if (id !== 'l4') delete setup.floorPickup;
            if (id === 'free') delete setup.drillSide;
            refresh();
          })
        );
      }
      if (selected() !== 'robohive' && selected() !== 'xg')
        body.append(
          h('p', {
            class: 'cvs-note',
            text: 'Drive without a clock and retry as often as you like. Choose XG for L3 or RoboHive for L3 and L4 drills.',
          })
        );
    } else {
      for (const [id, label, sub, node] of modes.filter(([id]) => isSkills(id) === skills)) {
        rows.append(row('mode', id, label, sub, node, mode === id, () => selectMode(id)));
      }
    }
    if (mode === 'teamwork-ai')
      body.append(
        segment<AiDifficulty>(
          'Flop difficulty',
          [
            ['rookie', 'Rookie'],
            ['regular', 'Regular'],
            ['world', 'World-class'],
          ],
          setup.aiDifficulty ?? 'regular',
          (v) => {
            setup.aiDifficulty = v;
            saveLastSetup(setup);
          }
        )
      );
    else if (setup.robots.length > 1)
      body.append(
        segment(
          online ? 'Guest robot' : 'Player 2 robot',
          robots.map((r) => [r.id, r.name]),
          setup.robots[1].robot,
          (v) => {
            setup.robots[1].robot = v;
            saveLastSetup(setup);
          }
        )
      );
    if (online) body.append(h('label', { class: 'cv-check' }, lan, 'Local network'));
    if (setup.drill) {
      const fields = h(
        'div',
        { class: 'cv-drill-settings' },
        segment<'red' | 'blue'>(
          'Field side',
          [
            ['red', 'Red'],
            ['blue', 'Blue'],
          ],
          setup.drillSide ?? 'red',
          (side) => {
            setup.drillSide = side;
            saveLastSetup(setup);
          }
        )
      );
      if (setup.drill === 'l4')
        fields.append(
          segment<'preload' | 'floor'>(
            'Bag start',
            [
              ['preload', 'Preload'],
              ['floor', 'Floor'],
            ],
            setup.floorPickup ? 'floor' : 'preload',
            (v) => {
              setup.floorPickup = v === 'floor';
              saveLastSetup(setup);
            }
          )
        );
      const fire = effectiveKeymap(0, getSettings().keys).buttons.eDown?.map(keyLabel).join(' / ') || 'E-Down';
      const note = setup.drill === 'xg-l3'
        ? `The rear starts aimed at L3. Hold still and tap ${fire} when the ring turns green.`
        : 'Manual loads keep the field the same on each retry.';
      body.append(fields, h('p', { class: 'cv-rule-note', text: note }));
    } else {
      const help = h('p', { class: 'cv-rule-note', text: loaders[setup.loader] });
      body.append(
        segment<LoaderMode>(
          'Match loads',
          [
            ['realistic', 'Realistic'],
            ['instant', 'Instant'],
            ['manual', 'Manual'],
          ],
          setup.loader,
          (v) => {
            setup.loader = v;
            help.textContent = loaders[v];
            saveLastSetup(setup);
          }
        ),
        help
      );
    }
    if (skills) {
      const opt = h('input', {
        type: 'checkbox',
        checked: setup.stopTimeOptIn,
        onchange: () => {
          setup.stopTimeOptIn = opt.checked;
          saveLastSetup(setup);
        },
      });
      const s = skillsSummary();
      body.append(
        h('label', { class: 'cv-check' }, opt, 'Record a Stop Time'),
        h(
          'div',
          { class: 'cvs-record-peek' },
          heading('Skills record · this event'),
          h(
            'div',
            { class: 'cvs-record-stats' },
            stat('Driving', String(s.bestDriving?.score ?? '–'), s.attemptsLeft.driving + ' of 3 left'),
            stat('Auto', String(s.bestAuto?.score ?? '–'), s.attemptsLeft.auto + ' of 3 left'),
            stat('Combined', String(s.combined), 'Best scores')
          ),
          h('button', {
            class: 'cvs-btn cvs-btn-sm',
            text: 'New event (reset attempts)',
            onclick: () => {
              resetSession();
              refresh();
            },
          })
        )
      );
    }
    if (focused)
      Array.from(body.querySelectorAll('input'))
        .find((i) => i.name === focused[0] && i.value === focused[1])
        ?.focus({ preventScroll: true });
    const label = online
      ? 'Host'
      : skills
        ? 'Start ' + MODE_INFO[mode].name + ' run'
        : practice
          ? 'Start practice'
          : 'Start match';
    join.hidden = !online;
    launch.setAttribute('aria-label', label);
    fill(launch, skills && mode === 'auto-skills' ? 'Open coding skills' : label, icon(ArrowRight, 22));
    preview(selected());
    saveLastSetup(setup);
  }

  function showPlay() {
    build?.stop();
    build = undefined;
    root!.classList.remove('in-workshop');
    play.setAttribute('aria-current', 'page');
    guide.removeAttribute('aria-current');
    studio.displayStep(258);
    studio.reset();
    fill(side, setupPanel);
    refresh();
  }
  function openGuide() {
    if (build) return;
    root!.classList.add('in-workshop');
    play.removeAttribute('aria-current');
    guide.setAttribute('aria-current', 'page');
    build = workshop(studio, showPlay);
    fill(side, build.panel);
    preview('robohive');
  }
  const play = h('button', { onclick: showPlay }, icon(Gamepad2), 'Play');
  const guide = h('button', { onclick: openGuide }, icon(Wrench), 'Workshop');
  const team = h('button', {
    class: 'cv-team',
    'aria-label': 'My team',
    onclick: () => {
      dialog(
        'Practice team',
        teamPanel(robots, (chosen) => {
          saveLastSetup(chosen);
          hideMainMenu();
          opts.onStart(chosen, false);
        })
      );
    },
  });
  function syncTeam() {
    const saved = parseTeam(readKey(safeStorage(), TEAM_KEY));
    fill(team, icon(Users, 17), h('span', { text: saved?.name ?? 'My team' }));
  }
  const sound = tool('Mute sound', Volume2, () => {
    setMuted(!isMuted());
  });
  function syncSound() {
    const on = !isMuted();
    sound.setAttribute('aria-label', (sound.title = on ? 'Mute sound' : 'Enable sound'));
    fill(sound, icon(on ? Volume2 : VolumeX, 19));
  }
  const settings = tool('Settings', Settings2, () => openSettings());
  settings.classList.add('cvs-settings-btn');
  const controls = h('button', { onclick: showControls }, icon(Keyboard), 'Controls');
  const previous = tool('Previous robot', ChevronLeft, () => move(-1)),
    next = tool('Next robot', ChevronRight, () => move(1));
  const header = h(
    'header',
    { class: 'cv-header' },
    h(
      'div',
      { class: 'cv-brand', title: 'Crappy Vex Simulator' },
      h('b', { text: 'CVS' }),
      h('span', null, 'VEX IQ', h('strong', { text: 'Level Up' }))
    ),
    h(
      'nav',
      { 'aria-label': 'Simulator' },
      play,
      guide,
      opts.onAutonomous &&
        h('button', { 'aria-label': 'Strategy & autonomous', onclick: opts.onAutonomous }, icon(CodeXml), 'Strategy Lab'),
      h('button', { onclick: () => dialog('Match history', historyPanel()) }, icon(History), 'History')
    ),
    h('div', { class: 'cv-user' }, team, sound, settings)
  );
  const scene = h(
    'section',
    { class: 'cv-scene' },
    h('div', { class: 'cv-grid' }),
    canvas,
    loading,
    h('div', { class: 'cv-identity' }, badge, title, profile),
    h('div', { class: 'cv-cycle' }, previous, next),
    h(
      'div',
      { class: 'cv-zoom' },
      tool('Zoom in', Plus, () => studio.zoom(0.81)),
      tool('Zoom out', Minus, () => studio.zoom(1.23)),
      tool('Reset view', RotateCcw, studio.reset)
    ),
    h('div', { class: 'cv-hint' }, icon(Mouse, 15), 'Drag to rotate', h('i'), 'Scroll to zoom')
  );
  root = h(
    'div',
    { class: 'cvs-menu cv-lobby', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'CVS main menu' },
    header,
    h('main', { class: 'cv-layout' }, h('div', { class: 'cv-left' }, scene, roster), side),
    h(
      'footer',
      { class: 'cv-footer' },
      h(
        'div',
        null,
        controls,
        h('button', { onclick: () => dialog('How to play', reference()) }, icon(CircleHelp), 'How to play')
      ),
      h('span', null, icon(BookOpen, 15), 'Game Manual v2.1', h('i'), '2026–27 season')
    )
  );
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && build && !root?.querySelector('dialog[open]')) showPlay();
  });
  isolateKeys(root);
  document.body.append(root);
  syncTeam();
  syncSound();
  showPlay();
  startPadWatch(padList);
  let previousSettings = getSettings();
  unSettings = onSettings((next) => {
    if (previousSettings.keys !== next.keys || previousSettings.padButtons !== next.padButtons) fill(table, controlsTable(selected()));
    if (previousSettings.sound !== next.sound) syncSound();
    previousSettings = next;
  });
  teardown = () => {
    build?.stop();
    studio.destroy();
  };
  // Let Enter launch on the first visit without painting a focus ring on pointer entry.
  root.tabIndex = -1;
  root.addEventListener('keydown', (e) => {
    if (e.target === root && e.key === 'Enter' && !build) launch.click();
  });
  root.focus({ preventScroll: true });
}
export function hideMainMenu(): void {
  teardown?.();
  teardown = undefined;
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

export function isMainMenuOpen(): boolean {
  return !!root;
}

function stat(label: string, value: string, sub: string) {
  return h(
    'div',
    { class: 'cvs-stat' },
    h('span', { class: 'cvs-stat-label', text: label }),
    h('b', { text: value }),
    h('span', { class: 'cvs-stat-sub', text: sub })
  );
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

function controlsTable(robot: string): HTMLElement {
  const s = getSettings();
  const p1 = keyboardRows(effectiveKeymap(0, s.keys), 'red zone'),
    p2 = keyboardRows(effectiveKeymap(1, s.keys), 'blue zone'),
    pad = gamepadRows(s.padButtons);
  if (robot === 'xg') {
    const hints: Record<string, string> = {
      'L-Up / L-Down': 'Grab and load / open claw',
      'R-Up / R-Down': 'Lift / lower claw',
      'E-Up / E-Down': 'Wind / fire catapult',
      'F-Up / F-Down': 'Load / override L3 or L4 gate',
    };
    for (const row of p1) row.hint = hints[row.action] ?? row.hint;
  }
  const byAction = (rows: ControlRow[]) => new Map(rows.map((r) => [r.action, r]));
  const m2 = byAction(p2),
    mp = byAction(pad);
  const cell = (r?: ControlRow, zone?: 'red' | 'blue') =>
    h(
      'td',
      null,
      r ? keycaps(r.keys) : h('span', { class: 'cvs-dim', text: '–' }),
      r && zone && r.action === 'Match load' && h('span', { class: `cvs-zone-tag is-${zone}`, text: zone })
    );
  return h(
    'div',
    { class: 'cvs-table-wrap' },
    h(
      'table',
      { class: 'cvs-keytable' },
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h('th', null),
          h('th', { text: 'Player 1' }),
          h('th', { text: 'Player 2' }),
          h('th', { text: 'Gamepad' })
        )
      ),
      h(
        'tbody',
        null,
        ...p1.map((r) =>
          h(
            'tr',
            null,
            h(
              'th',
              { scope: 'row' },
              r.action,
              r.hint && h('span', { class: 'cvs-hint', text: r.action === 'Match load' ? 'manual loader' : r.hint })
            ),
            cell(r, 'red'),
            cell(m2.get(r.action), 'blue'),
            cell(mp.get(r.action))
          )
        )
      )
    )
  );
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
        fill(
          list,
          h('div', { class: 'cvs-pad-empty', text: 'No controllers detected. Plug one in and press any button on it.' })
        );
      } else {
        fill(
          list,
          ...pads.map((p, i) => {
            const dot = h('span', { class: 'cvs-pad-dot', title: 'Lights up while you press something' });
            dots.push(dot);
            const vex = isVexGamepadId(p.id);
            return h(
              'div',
              { class: 'cvs-pad' },
              h('span', { class: 'cvs-pad-player', text: i < 2 ? `P${i + 1}` : `#${i + 1}` }),
              dot,
              h('span', { class: 'cvs-pad-name', title: p.id, text: prettyPadName(p.id) }),
              h('span', {
                class: `cvs-pad-tag${p.mapping === 'standard' || vex ? '' : ' is-warn'}`,
                text: vex ? 'VEX IQ' : p.mapping === 'standard' ? 'standard' : 'non-standard mapping',
              })
            );
          })
        );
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
  const s = id
    .replace(/\s*\((?:STANDARD GAMEPAD\s*)?Vendor:.*\)\s*$/i, '')
    .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, '')
    .trim();
  return s || id;
}
