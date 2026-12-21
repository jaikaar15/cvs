// In-match HUD over the 3D view: match clock (3-2-1, 1:00 → 0:00, "Judging…"; Practice "∞ m:ss" counting up),
// alliance score with per-level chips, match loads left per Load Zone (∞ in Practice), loader activity, GG11
// driver-swap banner, rule-warning toasts, the Skills "Done – stop now" button (RSC8 opt-in), manual Load buttons,
// a Menu button, the paused state and the 3-2-1 resume countdown. It also plays the countdown / go / endgame (0:15) /
// end-buzzer / load / warning sound cues from state changes. update() is cheap enough to call every frame: it only
// touches the DOM when something changed.
import './ui.css';
import './match.css';
import { Pause, Camera, Keyboard, History } from 'lucide';
import { icon, tool } from './icons';
import { MODE_INFO, type MatchLiveState, type MatchSetup, type RobotLiveState, type Team } from '../modes/setup';
import { PRACTICE_DRILLS, practiceDrill, drillTarget } from '../modes/practice';
import type { RuleWarning } from '../game/rules';
import { h, isolateKeys, noFocus, setText } from './dom';
import { RULE_TITLE, TEAM_NAME, cleanMessage, clockView, isPractice, isSkills, levelRows, loadTotals, ruleForCode } from './format';
import { playCue } from './sound';
import { HudFeedback } from './hudFeedback';
import { DEFAULT_HOTKEYS, getSettings } from '../settings';
import { effectiveKeymap } from './settingsModel';
import { keyLabel } from './controls';

export interface Hud {
  update(state: MatchLiveState, onlineTeam?: Team): void;
  flash(text: string): void;
  setVisible(v: boolean, preserveState?: boolean): void;
  resetSpeed(): void;
  onEndEarly(cb: () => void): void;
  onLoad(cb: (team: Team) => void): void;
  onMenu(cb: () => void): void;
  onRetry(cb: () => void): void;
  /** remove the HUD from the page */
  destroy(): void;
}

const TEAMS: Team[] = ['red', 'blue'];
const LOAD_KEY: Record<Team, string> = { red: 'Space', blue: 'Enter' };
const TOAST_MS = 4500, MAX_TOASTS = 4;

let current: Hud | null = null;

interface MatchTools {
  pause(): void;
  camera(): void;
  controls(): void;
  replay(): void;
  slow(active: boolean): void;
}
export function createHud(tools?: MatchTools): Hud {
  current?.destroy();

  const endEarlyCbs: (() => void)[] = [], loadCbs: ((t: Team) => void)[] = [], menuCbs: (() => void)[] = [], retryCbs: (() => void)[] = [];

  // ---- left: menu + score ----
  const menuBtn = noFocus(h('button', { class: 'cvs-btn cvs-hud-menu', type: 'button', title: 'Back to the menu', onclick: () => menuCbs.forEach((f) => f()) },
    h('span', { class: 'cvs-burger', 'aria-hidden': 'true' }), 'Menu'));
  const scoreLbl = h('span', { class: 'cvs-lbl', text: 'Alliance score' });
  const scoreVal = h('b', { class: 'cvs-hud-scoreval', text: '0' });
  const chipEls = levelRows({ byKind: { floor: 0, L1: 0, L2: 0, L3: 0, L4: 0 } }).map((r) => {
    const n = h('b', { text: '0' }), p = h('span', { class: 'cvs-chip-p', text: '0' });
    const el = h('div', { class: 'cvs-chip is-zero', 'data-kind': r.kind }, h('span', { class: 'cvs-chip-k', text: r.name }), n, p);
    return { el, n, p, row: r, last: -1 };
  });
  const scorePanel = h('div', { class: 'cvs-hud-panel cvs-hud-score' },
    h('div', { class: 'cvs-hud-scorehead' }, scoreLbl, scoreVal),
    h('div', { class: 'cvs-chips' }, ...chipEls.map((c) => c.el)));

  const retryBtn = noFocus(h('button', { class: 'cvs-btn cvs-btn-sm', type: 'button', text: 'Retry',
    onclick: () => retryCbs.forEach(f => f()) }));
  const drillTitle = h('b'), drillHint = h('p');
  const speed = noFocus(h('button', { class:'cvs-btn cvs-btn-sm', 'aria-pressed':'false', title:'Half-speed practice', text:'0.5×', onclick:()=>{
    const slow = speed.getAttribute('aria-pressed')!=='true';
    speed.setAttribute('aria-pressed',String(slow));
    tools?.slow(slow);
  }}));
  const replay = noFocus(h('button',{class:'cvs-btn cvs-btn-sm',onclick:()=>tools?.replay()},icon(History,14),'Replay'));
  const metrics = h('div',{class:'cv-measured'});
  const practicePanel = h('div', { class: 'cvs-hud-panel cvs-hud-practice', hidden: true }, drillTitle, drillHint,
    metrics, h('div',{class:'cv-practice-tools'},retryBtn,tools&&speed,tools&&replay));
  const pause = noFocus(tool('Pause',Pause,()=>tools?.pause()));
  const controlBar = h('div',{class:'cvs-hud-bar'},menuBtn,
    tools && pause,tools && noFocus(tool('Change camera',Camera,tools.camera)),tools && noFocus(tool('Toggle controls',Keyboard,tools.controls)));
  const stmText = h('span');
  const stmTitle = h('b', { text: 'STM' });
  const stmPanel = h('div', { class: 'cvs-hud-panel cvs-hud-stm', hidden: true, role: 'status' }, stmTitle, stmText);

  // ---- centre: clock ----
  const modeLbl = h('div', { class: 'cvs-lbl cvs-hud-mode' });
  const clockEl = h('div', { class: 'cvs-hud-time', text: '1:00' });
  const barFill = h('i');
  const clockSub = h('div', { class: 'cvs-hud-clocksub' });
  const clockPanel = h('div', { class: 'cvs-hud-panel cvs-hud-clock' }, modeLbl, clockEl, h('div', { class: 'cvs-hud-timebar' }, barFill), clockSub);
  const swapBanner = h('div', { class: 'cvs-hud-swap', hidden: true, role: 'status' },
    h('b', { text: 'Driver swap' }), h('span', { text: 'Window open 0:35–0:25 (GG11): hand over the controls.' }));
  const doneBtn = noFocus(h('button', { class: 'cvs-btn cvs-btn-primary cvs-hud-done', type: 'button', hidden: true, onclick: () => endEarlyCbs.forEach((f) => f()) },
    'Done – stop now', h('small', { text: 'records your Stop Time (RSC8)' })));

  // ---- right: load zones ----
  interface Zone { el: HTMLElement; count: HTMLElement; pips: HTMLElement; busy: HTMLElement; btn: HTMLButtonElement; pipEls: HTMLElement[]; last: string }
  const makeZone = (team: Team): Zone => {
    const count = h('b', { class: 'cvs-zone-count', text: '0' });
    const pips = h('div', { class: 'cvs-pips' });
    const busy = h('span', { class: 'cvs-zone-busy', hidden: true, text: 'occupied' });
    const btn = noFocus(h('button', { class: 'cvs-btn cvs-btn-sm cvs-zone-load', type: 'button', hidden: true, onclick: () => loadCbs.forEach((f) => f(team)) },
      'Load', h('kbd', { text: LOAD_KEY[team] })));
    const el = h('div', { class: `cvs-zone is-${team}` },
      h('div', { class: 'cvs-zone-head' }, h('span', { class: 'cvs-lbl', text: `${TEAM_NAME[team]} zone` }), busy, h('span', { class: 'cvs-zone-left' }, count, ' left')),
      pips, btn);
    return { el, count, pips, busy, btn, pipEls: [], last: '' };
  };
  const zones: Record<Team, Zone> = { red: makeZone('red'), blue: makeZone('blue') };
  const loadsPanel = h('div', { class: 'cvs-hud-panel cvs-hud-loads' },
    h('div', { class: 'cvs-lbl', text: 'Match loads' }), zones.red.el, zones.blue.el);

  // ---- overlays ----
  const countEl = h('div', { class: 'cvs-hud-count', 'aria-live': 'assertive' });
  const flashEl = h('div', { class: 'cvs-hud-flash', 'aria-live': 'polite' });
  const pausedEl = h('div', { class: 'cvs-hud-paused', 'aria-live': 'polite' }, h('b', { text: 'Paused' }));
  const toasts = h('div', { class: 'cvs-hud-toasts', 'aria-live': 'polite' });

  const root = h('div', { class: 'cvs-hud' },
    h('div', { class: 'cvs-hud-top' },
      h('div', { class: 'cvs-hud-left' }, controlBar, scorePanel, practicePanel, stmPanel),
      h('div', { class: 'cvs-hud-center' }, clockPanel, swapBanner, doneBtn),
      h('div', { class: 'cvs-hud-right' }, loadsPanel)),
    pausedEl, countEl, flashEl, toasts);
  isolateKeys(root);
  document.body.append(root);
  document.body.classList.add('cvs-hud-on');

  // ---- state ----
  const output = { cue: playCue, flash, count: showCount, toast };
  let feedback = new HudFeedback(output);
  let activeSetup: MatchSetup | undefined;
  let activeTeam: Team | undefined;
  let keymap = getSettings().keys;
  let lastWidth = -1;
  let drill: ReturnType<typeof practiceDrill>;
  let target: ReturnType<typeof drillTarget>;
  let stmKeys = '', fireKeys = '', gateKeys = '', loadKeys = '', pickup = '';
  const hotkey = (key: 'preset1' | 'preset3' | 'preset4' | 'stow') => keyLabel(DEFAULT_HOTKEYS[key]);
  let totals: Record<Team, number> = { red: 8, blue: 8 };
  let skills = false, optIn = false, manual = false, practice = false;

  function applySetup(setup: MatchSetup, onlineTeam?: Team) {
    const info = MODE_INFO[setup.mode];
    pause.hidden = onlineTeam === 'blue';
    skills = isSkills(setup.mode);
    optIn = skills && !!setup.stopTimeOptIn;
    manual = setup.loader === 'manual';
    totals = loadTotals(setup.mode);
    setText(modeLbl, info.name);
    setText(scoreLbl, practice ? 'Practice score' : skills ? 'Skills score' : 'Alliance score');
    zones.blue.el.hidden = skills; // Skills: everything goes through the red zone (RSC3)
    for (const team of TEAMS) {
      const button = zones[team].btn;
      button.hidden = !manual || (!!onlineTeam && onlineTeam !== team);
      const keys = effectiveKeymap(onlineTeam || team==='red' ? 0 : 1, keymap).buttons.matchLoad;
      setText(button.querySelector('kbd')!, (keys ?? []).map(keyLabel).join(' / ') || LOAD_KEY[team]);
    }
    root.classList.toggle('is-skills', skills);
    root.classList.toggle('is-practice', practice);
    practicePanel.hidden = !practice;
    drill = practiceDrill(setup);
    target = drillTarget(setup);
    const keyboard = effectiveKeymap(0, keymap);
    fireKeys = keyboard.buttons.eDown?.map(keyLabel).join(' / ') || 'Fire';
    if (practice) {
      stmKeys = keyboard.buttons.fUp?.map(keyLabel).join(' / ') || 'STM';
      gateKeys = keyboard.buttons.fDown?.map(keyLabel).join(' / ') || 'F-Down';
      loadKeys = keyboard.buttons.lUp?.map(keyLabel).join(' / ') || 'L-Up';
      pickup = 'Hold Shift + '+keyLabel(keyboard.leftY[1])+' for a gentle pickup.';
      setText(drillTitle, [setup.practiceTeam, drill ? PRACTICE_DRILLS[drill].name : 'Free practice'].filter(Boolean).join(' · '));
    }
  }

  function renderPips(team: Team, total: number, left: number) {
    const z = zones[team];
    const key = `${total}/${left}`;
    if (z.last === key) return;
    z.last = key;
    if (z.pipEls.length !== total) {
      z.pips.replaceChildren();
      z.pipEls = Array.from({ length: total }, (_, i) => {
        // Skills loads alternate red/blue through the red zone (RSC3); Teamwork zones hold their own colour.
        const colour = skills ? (i % 2 ? 'blue' : 'red') : team;
        const p = h('i', { class: `cvs-pip is-${colour}` });
        z.pips.append(p);
        return p;
      });
    }
    const used = total - left;
    z.pipEls.forEach((p, i) => p.classList.toggle('is-used', i < used));
    setText(z.count, String(left));
  }

  function toast(w: RuleWarning) {
    const rule = ruleForCode(w.code);
    const el = h('div', { class: 'cvs-toast' },
      h('span', { class: 'cvs-rule', text: rule ?? 'Rule' }),
      h('span', { class: 'cvs-toast-text' }, h('b', { text: (rule && RULE_TITLE[rule]) || 'Rule warning' }), h('span', { text: cleanMessage(w.message, rule) })));
    toasts.append(el);
    while (toasts.children.length > MAX_TOASTS) toasts.firstElementChild?.remove();
    setTimeout(() => el.classList.add('is-out'), TOAST_MS);
    setTimeout(() => el.remove(), TOAST_MS + 400);
  }

  function animate(el: HTMLElement, text: string) {
    setText(el, text);
    if (!text) el.classList.remove('is-on');
    else if (el.classList.contains('is-on')) {
      // Rewind the CSS animation without forcing a synchronous layout.
      for (const animation of el.getAnimations()) {
        animation.currentTime = 0;
        animation.play();
      }
    } else el.classList.add('is-on');
  }

  function flash(text: string) { animate(flashEl, text); }
  function showCount(text: string) { animate(countEl, text); }

  function shotGuide(gate: NonNullable<RobotLiveState['xg']>) {
    const aim = gate.aim;
    if (!aim) {
      if (gate.level === 'L4' && gate.color && gate.color !== 'yellow') {
        return 'Press '+hotkey('preset3')+' for L3. This '+gate.color+' bag cannot score on L4.';
      }
      if (gate.level === 'L4') return 'Aim the rear at an L4 post. Press '+hotkey('preset3')+' for L3.';
      const target = gate.color === 'yellow' ? 'either pyramid' : 'the '+gate.color+' pyramid';
      return 'Aim the rear at '+target+' from about 35 in away.';
    }
    if (aim.moving) return 'Release drive and steering, then check your aim.';
    if (aim.good) return 'On target. Hold still and tap '+fireKeys+' to shoot.';
    const turn = Math.round(Math.abs(aim.turnDeg));
    const range = Math.round(Math.abs(aim.rangeErrorIn));
    if (turn >= 4 || !range) return 'Turn '+(aim.turnDeg > 0 ? 'left' : 'right')+' about '+turn+'° to line up the rear.';
    return (aim.rangeErrorIn > 0 ? 'Back up' : 'Drive forward')+' about '+range+' in, then stop.';
  }

  function updatePractice(s: MatchLiveState) {
    if (retryBtn.disabled !== (s.phase === 'idle')) retryBtn.disabled = s.phase === 'idle';
    if (replay.disabled !== (s.elapsed < .3)) replay.disabled = s.elapsed < .3;
    const success = feedback.scored;
    const state = s.mechanisms?.[0];
    const info = s.training;
    const armed = state?.slingshot === 'ready';
    const low = (state?.armAngleRad ?? 0) < .2;
    const hint = () => {
      if (success) return 'Scored! Retry to repeat the drill.';
      if (s.setup.robots[0].robot === 'xg') {
        if (s.phase === 'countdown') return drill === 'xg-l3' ? 'Wait for GO, then tap '+fireKeys+' once.' : 'Controls unlock at GO.';
        if (state?.slingshot === 'queued') return 'Shot queued. The catapult fires once the claw clears and the winch is wound.';
        if (armed && state?.xg) return shotGuide(state.xg);
        if (armed) return 'Aim the rear and tap '+fireKeys+' to fire.';
        if (drill === 'xg-l3' && info?.shots) return 'Watch the landing. Retry resets the shot.';
        if (state?.slingshot === 'released' || state?.slingshot === 'winding') return 'Rewinding automatically. Lower the claw with '+hotkey('preset1')+' for the next bag.';
        return 'Press '+hotkey('preset1')+' to lower the claw. Center a bag between the jaws and tap '+loadKeys+' to load.';
      }
      if (!drill || !info) {
        if (s.setup.robots[0].robot !== 'robohive') return 'Retry restores the starting field.';
        if (armed) return 'Aim the rear at L3. Tap '+fireKeys+' to launch.';
        if (state?.slingshot === 'settling') return 'Brake and let the bag settle into the tray.';
        return 'L4 pickup · Keep the arm down. L3 pickup · Press '+hotkey('preset3')+' before driving in.';
      }
      if (drill === 'l4') {
        if (!low && (state?.armAngleRad ?? 0) < 1.5 && info.cradle) return 'Hold still as the arm swings toward the platform.';
        if (!low) return 'Press '+hotkey('stow')+' to lower the arm clear of the platform.';
        if (!info.cradle) return pickup+' Keep the arm down until the bag reaches the cradle.';
        return info.toStopIn > .25 ? 'Drive slowly toward the post until the front reaches the base.'
          : 'Stop driving. Press '+hotkey('preset4')+' to throw, then '+hotkey('stow')+' to lower the arm.';
      }
      if (info.shots) return 'Check the flight in Replay. The bag must settle clear of the robot.';
      if ((state?.armAngleRad ?? 0) < .85) return s.elapsed < 1.5 ? 'Preparing the tray. Wait for the cradle to clear the conveyor.' : 'Press '+hotkey('preset3')+' to lift the cradle and wind the tray before pickup.';
      if (info.reversing) return 'Keep the sticks centered while STM lines up the rear shot.';
      if (drill === 'stm' && info.toStopIn < .65) return armed ? 'Release drive and tap '+stmKeys+' to reverse and fire.' : 'Stop driving. Wait for the bag to settle on the tray.';
      if (info.toStopIn > .65) return pickup+' '+info.toStopIn.toFixed(1)+' in to the stop mark.';
      if (info.toStopIn < -2) return 'Reverse slowly by '+(-info.toStopIn).toFixed(1)+' in to line up the shot.';
      if (state?.slingshot==='queued') return 'Shot queued. Keep still while the bag settles.';
      if (armed) return 'Ready. Aim the rear at L3 and tap '+fireKeys+' to launch.';
      if (state?.slingshot==='settling') return 'Stop driving. Let the bag settle on the tray.';
      return 'Stop driving. Let the conveyor move the bag onto the tray.';
    };
    setText(drillHint, hint());
    drillHint.classList.toggle('is-scored',success);
    if (metrics.hidden === !!info) metrics.hidden = !info;
    if (info) {
      const phase = success ? 'Scored' : info.cradle ? 'In cradle' : info.shots ? 'Released' : armed ? 'Ready' :
        state?.slingshot === 'settling' ? 'On tray' : state?.slingshot === 'queued' ? 'Queued' :
        info.heightIn>1.5 ? 'Lifting' : 'On field';
      setText(metrics,phase+'  ·  Bag '+info.heightIn.toFixed(1)+' in  ·  Arm '+Math.round((state?.armAngleRad??0)*180/Math.PI)+'°');
    }
  }

  function update(s: MatchLiveState, onlineTeam?: Team) {
    if (root.hidden) return;
    const { setup } = s;
    const keys = getSettings().keys;
    const isPrac = !!s.practice || isPractice(setup.mode);
    // Local setup is constant for a match. Online snapshots reconstruct it,
    // but only mode, loader and opt-in affect those controls.
    const changed = !activeSetup || activeTeam !== onlineTeam || practice !== isPrac ||
      (setup !== activeSetup && (!onlineTeam || setup.mode !== activeSetup.mode ||
        setup.loader !== activeSetup.loader || setup.stopTimeOptIn !== activeSetup.stopTimeOptIn));
    if (changed || keys !== keymap) {
      if (changed) {
        for (const t of TEAMS) { zones[t].last = ''; zones[t].pipEls = []; }
      }
      keymap = keys;
      activeSetup = setup;
      activeTeam = onlineTeam;
      practice = isPrac;
      applySetup(setup, onlineTeam);
    }

    const cv = clockView(s);
    const slot = onlineTeam === 'blue' ? 1 : 0;
    feedback.update(s, slot, cv.text, !!target && s.score.perBag[target.bag]?.goal === target.goal);
    if (root.dataset.phase !== s.phase) root.dataset.phase = s.phase;
    if (practice) updatePractice(s);
    const mechanism = s.mechanisms?.[slot], gate = mechanism?.xg;
    const loaded = gate && mechanism.slingshot === 'ready';
    const gateLabel = gate ? 'XG · '+gate.level+(gate.manual ? ' · Manual' : ' · Auto') : 'XG';
    let message = s.stm?.[slot] ?? '';
    if (loaded && gate) {
      if (s.phase === 'countdown') message = 'Ready at GO';
      else message = practice ? fireKeys+' to fire · '+gateKeys+' to change gate' : shotGuide(gate);
    }
    setText(stmTitle, setup.robots[slot]?.robot === 'xg' ? gateLabel : 'STM');
    if (stmPanel.hidden === !!message) stmPanel.hidden = !message;
    setText(stmText, message);

    // clock
    setText(clockEl, cv.text);
    setText(clockSub, cv.sub);
    if (clockEl.dataset.tone !== cv.tone) clockEl.dataset.tone = cv.tone;
    const frac = practice ? 1 : s.phase === 'running' || s.phase === 'settling' || s.phase === 'ended' ? Math.max(0, Math.min(1, s.timeRemaining / 60)) : 1;
    const width = Math.round(frac * 1000);
    if (lastWidth !== width) {
      lastWidth = width;
      barFill.style.width = `${width / 10}%`;
    }
    root.classList.toggle('is-paused', !!s.paused);

    // Keep the live scoreboard immediate. Celebration waits for a stable score.
    setText(scoreVal, String(s.score?.total ?? 0));
    for (const c of chipEls) {
      const { kind, name, each } = c.row;
      const points = s.score?.byKind?.[kind] ?? 0;
      if (points === c.last) continue;
      c.last = points;
      const count = Math.round(points / each);
      setText(c.n, String(count));
      setText(c.p, String(points));
      c.el.classList.toggle('is-zero', count === 0);
      c.el.title = `${name}: ${count} × ${each} = ${points} pts`;
    }

    // load zones
    const running = s.phase === 'running';
    const canDrive = running && !s.paused && !s.resumeIn;
    for (const team of TEAMS) {
      if (team === 'blue' && skills) continue;
      const left = Math.max(0, s.loadsLeft?.[team] ?? 0);
      const z = zones[team];
      if (practice || !Number.isFinite(left)) {
        if (z.last !== '∞') { z.last = '∞'; z.pips.replaceChildren(); z.pipEls = []; setText(z.count, '∞'); }
      } else {
        renderPips(team, Math.max(totals[team], left), left);
      }
      const busy = !!s.loaderBusy?.[team] && left > 0 && (running || s.phase === 'countdown');
      if (z.busy.hidden === busy) z.busy.hidden = !busy;
      const can = manual && canDrive && !busy && left > 0;
      if (z.btn.disabled === can) z.btn.disabled = !can;
    }

    // GG11 banner (Teamwork) and Skills Done button
    const swap = !skills && !practice && !!s.driverSwapWindow;
    if (swapBanner.hidden === swap) swapBanner.hidden = !swap;
    const done = optIn && running;
    if (doneBtn.disabled === canDrive) doneBtn.disabled = !canDrive;
    if (doneBtn.hidden === done) doneBtn.hidden = !done;
  }

  const hud: Hud = {
    update,
    flash,
    resetSpeed() { speed.setAttribute('aria-pressed','false'); },
    setVisible(v, preserveState = false) {
      if (!v) {
        if (!preserveState) {
          feedback = new HudFeedback(output);
          activeSetup = undefined;
          delete root.dataset.phase;
        }
        toasts.replaceChildren();
        animate(flashEl, '');
        animate(countEl, '');
      }
      root.hidden = !v;
      document.body.classList.toggle('cvs-hud-on', v);
    },
    onEndEarly: (cb) => { endEarlyCbs.push(cb); },
    onLoad: (cb) => { loadCbs.push(cb); },
    onMenu: (cb) => { menuCbs.push(cb); },
    onRetry: cb => { retryCbs.push(cb); },
    destroy() {
      root.remove();
      document.body.classList.remove('cvs-hud-on');
      if (current === hud) current = null;
    },
  };
  current = hud;
  return hud;
}
