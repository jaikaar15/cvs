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
import { MODE_INFO, type MatchLiveState, type MatchSetup, type Team } from '../modes/setup';
import { PRACTICE_DRILLS, practiceDrill, drillTarget } from '../modes/practice';
import type { RuleWarning } from '../game/rules';
import { h, isolateKeys, noFocus, setText } from './dom';
import { RULE_TITLE, TEAM_NAME, WarningDeduper, cleanMessage, clockView, isPractice, isSkills, levelRows, loadTotals, ruleForCode } from './format';
import { playCue } from './sound';
import { DEFAULT_HOTKEYS, getSettings } from '../settings';
import { effectiveKeymap } from './settingsModel';
import { keyLabel } from './controls';

export interface Hud {
  update(state: MatchLiveState, onlineTeam?: Team): void;
  flash(text: string): void;
  setVisible(v: boolean): void;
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
    return { el, n, p, kind: r.kind };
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
  const dedupe = new WarningDeduper();
  let setupKey = '';
  let lastPhase: MatchLiveState['phase'] | '' = '';
  let lastCount = '';
  let totals: Record<Team, number> = { red: 8, blue: 8 };
  let skills = false, optIn = false, manual = false, practice = false;
  let previousScore: number | undefined, wasHeld = false, nextCheer = 0;
  let lastTime = Infinity, lastResume = false;
  let lastLeft: Record<Team, number> = { red: NaN, blue: NaN };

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
      const keys = effectiveKeymap(onlineTeam || team==='red' ? 0 : 1, getSettings().keys).buttons.matchLoad;
      setText(button.querySelector('kbd')!, (keys ?? []).map(keyLabel).join(' / ') || LOAD_KEY[team]);
    }
    root.classList.toggle('is-skills', skills);
    root.classList.toggle('is-practice', practice);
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
    playCue('warning');
    while (toasts.children.length > MAX_TOASTS) toasts.firstElementChild?.remove();
    setTimeout(() => el.classList.add('is-out'), TOAST_MS);
    setTimeout(() => el.remove(), TOAST_MS + 400);
  }

  function flash(text: string) {
    flashEl.textContent = text;
    flashEl.classList.remove('is-on');
    void flashEl.offsetWidth; // restart the animation
    flashEl.classList.add('is-on');
  }

  function update(s: MatchLiveState, onlineTeam?: Team) {
    const isPrac = !!s.practice || isPractice(s.setup.mode);
    const key = `${JSON.stringify(getSettings().keys)}|${s.setup.mode}|${s.setup.loader}|${s.setup.stopTimeOptIn ? 1 : 0}|${isPrac ? 1 : 0}|${onlineTeam ?? ''}|${s.setup.drill ?? ''}`;
    if (key !== setupKey) {
      setupKey = key;
      practice = isPrac;
      applySetup(s.setup, onlineTeam);
      for (const t of TEAMS) { zones[t].last = ''; zones[t].pipEls = []; } // pip colours depend on the mode
    }

    practicePanel.hidden = !practice;
    retryBtn.disabled = s.phase === 'idle';
    const drill = practiceDrill(s.setup), settings = getSettings();
    const hotkey = (key: 'preset3' | 'preset4' | 'stow') => keyLabel(DEFAULT_HOTKEYS[key]);
    const keyboard = effectiveKeymap(0,settings.keys);
    const stmKeys = keyboard.buttons.fUp?.map(keyLabel).join(' / ') || 'STM';
    const fireKeys = keyboard.buttons.eDown?.map(keyLabel).join(' / ') || 'Fire';
    setText(drillTitle, [s.setup.practiceTeam, drill ? PRACTICE_DRILLS[drill].name : 'Free practice'].filter(Boolean).join(' · '));
    replay.disabled = s.elapsed < .3;
    const target = drillTarget(s.setup);
    const success = !!target && s.score.perBag[target.bag]?.goal === target.goal;
    const state = s.mechanisms?.[0];
    const info = s.training;
    const armed = state?.slingshot === 'ready';
    const low = (state?.armAngleRad ?? 0) < .2;
    const drive = keyLabel(keyboard.leftY[1]);
    const pickup = 'Hold Shift + '+drive+' for a gentle pickup.';
    const hint = () => {
      if (success) return 'Scored! Retry to repeat the drill.';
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
    metrics.hidden = !info;
    if (info) {
      const phase = success ? 'Scored' : info.cradle ? 'In cradle' : info.shots ? 'Released' : armed ? 'Ready' :
        state?.slingshot === 'settling' ? 'On tray' : state?.slingshot === 'queued' ? 'Queued' :
        info.heightIn>1.5 ? 'Lifting' : 'On field';
      setText(metrics,phase+'  ·  Bag '+info.heightIn.toFixed(1)+' in  ·  Arm '+Math.round((state?.armAngleRad??0)*180/Math.PI)+'°');
    }
    const message = s.stm?.[onlineTeam === 'blue' ? 1 : 0] ?? '';
    setText(stmTitle, s.setup.robots[onlineTeam === 'blue' ? 1 : 0]?.robot === 'xg' ? 'Load' : 'STM');
    stmPanel.hidden = !message;
    setText(stmText, message);

    // phase transitions
    if (s.phase !== lastPhase) {
      if ((s.phase === 'countdown' || s.phase === 'idle') && (lastPhase === 'ended' || lastPhase === 'settling' || lastPhase === '')) {
        dedupe.reset();
        toasts.replaceChildren();
        lastTime = Infinity;
        lastLeft = { red: NaN, blue: NaN };
      }
      if (s.phase === 'running' && lastPhase === 'countdown') { flash('GO!'); playCue('go'); }
      if (s.phase === 'settling' && lastPhase === 'running') { flash(s.timeRemaining <= 0.05 ? 'TIME!' : 'STOPPED'); playCue('end'); }
      root.dataset.phase = s.phase;
      lastPhase = s.phase;
    }

    // clock
    const cv = clockView(s);
    setText(clockEl, cv.text);
    setText(clockSub, cv.sub);
    if (clockEl.dataset.tone !== cv.tone) clockEl.dataset.tone = cv.tone;
    const frac = practice ? 1 : s.phase === 'running' || s.phase === 'settling' || s.phase === 'ended' ? Math.max(0, Math.min(1, s.timeRemaining / 60)) : 1;
    const w = `${(frac * 100).toFixed(1)}%`;
    if (barFill.style.width !== w) barFill.style.width = w;

    // endgame cue at 0:15 left (Teamwork and Skills; Practice has no clock)
    if (s.phase === 'running' && !practice && !s.paused) {
      if (lastTime > 15 && s.timeRemaining <= 15 && s.timeRemaining > 0) playCue('endgame');
      lastTime = s.timeRemaining;
    }

    // big centre 3-2-1: match start countdown, or resuming from pause
    const resuming = (s.resumeIn ?? 0) > 0;
    const count = s.phase === 'countdown' ? cv.text : resuming ? String(Math.min(3, Math.max(1, Math.ceil(s.resumeIn - 1e-6)))) : '';
    if (count !== lastCount) {
      lastCount = count;
      countEl.textContent = count;
      countEl.classList.remove('is-on');
      if (count) { void countEl.offsetWidth; countEl.classList.add('is-on'); playCue('countdown'); }
    }
    if (lastResume && !resuming && !s.paused && s.phase === 'running') { flash('GO!'); playCue('go'); }
    lastResume = resuming;

    // paused: dim the view and say so (the pause menu, if open, sits on top)
    const paused = !!s.paused && !resuming;
    if (root.classList.contains('is-paused') !== paused) root.classList.toggle('is-paused', paused);

    // Celebrate a new live score, with a cooldown for bags settling on tier edges.
    const score = s.score?.total ?? 0, held = !!s.held?.[onlineTeam === 'blue' ? 1 : 0];
    if (s.phase === 'running' && !s.paused) {
      if (previousScore !== undefined && score > previousScore && s.elapsed >= nextCheer) {
        playCue('score'); nextCheer = s.elapsed+2;
      }
      if (previousScore !== undefined && held && !wasHeld) playCue('pickup');
      previousScore = score; wasHeld = held;
    } else { previousScore = undefined; nextCheer = 0; wasHeld = held; }
    // score
    setText(scoreVal, String(s.score?.total ?? 0));
    const rows = levelRows(s.score ?? { byKind: { floor: 0, L1: 0, L2: 0, L3: 0, L4: 0 } });
    rows.forEach((r, i) => {
      const c = chipEls[i];
      setText(c.n, String(r.count));
      setText(c.p, `${r.points}`);
      c.el.classList.toggle('is-zero', r.count === 0);
      const tip = `${r.name}: ${r.count} × ${r.each} = ${r.points} pts`;
      if (c.el.title !== tip) c.el.title = tip;
    });

    // load zones
    const running = s.phase === 'running';
    for (const team of TEAMS) {
      if (team === 'blue' && skills) continue;
      const left = Math.max(0, s.loadsLeft?.[team] ?? 0);
      const z = zones[team];
      if (practice || !Number.isFinite(left)) {
        if (z.last !== '∞') { z.last = '∞'; z.pips.replaceChildren(); z.pipEls = []; setText(z.count, '∞'); }
      } else {
        renderPips(team, Math.max(totals[team], left), left);
      }
      if (running && left < lastLeft[team]) playCue('load');
      lastLeft[team] = left;
      const busy = !!s.loaderBusy?.[team] && left > 0 && (running || s.phase === 'countdown');
      if (z.busy.hidden === busy) z.busy.hidden = !busy;
      const can = manual && running && !busy && left > 0;
      if (z.btn.disabled === can) z.btn.disabled = !can;
    }

    // GG11 banner (Teamwork) and Skills Done button
    const swap = !skills && !practice && !!s.driverSwapWindow;
    if (swapBanner.hidden === swap) swapBanner.hidden = !swap;
    const done = optIn && running;
    if (doneBtn.hidden === done) doneBtn.hidden = !done;

    // rule warnings
    for (const w of dedupe.next(s.warnings ?? [], performance.now())) toast(w);
  }

  const hud: Hud = {
    update,
    flash,
    resetSpeed() { speed.setAttribute('aria-pressed','false'); },
    setVisible(v) {
      if (!v) {
        nextCheer=0; previousScore=undefined; lastPhase=''; lastCount=''; setupKey=''; lastResume=false;
        delete root.dataset.phase;
        toasts.replaceChildren(); dedupe.reset();
        flashEl.classList.remove('is-on');
        countEl.classList.remove('is-on');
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
