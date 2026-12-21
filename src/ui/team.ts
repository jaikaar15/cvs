import { defaultSetup, type MatchSetup, type PracticeDrill, type Team } from '../modes/setup';
import { PRACTICE_DRILLS, supportsDrill } from '../modes/practice';
import { h, fill } from './dom';
import { readKey, safeStorage, writeKey, type StorageLike } from './storage';
import type { MenuRobot } from './setupStore';

export const TEAM_KEY = 'cvs.practiceTeam.v1';
export interface PracticeTeam { version: 1; name: string; robot: string; drill?: PracticeDrill; drillSide?: Team }

export function parseTeam(raw: string | null): PracticeTeam | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw);
    if (t?.version !== 1 || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 50
      || typeof t.robot !== 'string' || (t.drill !== undefined && !supportsDrill(t.robot, t.drill))) return null;
    const team: PracticeTeam = { version: 1, name: t.name.trim(), robot: t.robot };
    if (t.drill) team.drill = t.drill;
    if (t.drill === 'xg-l3' && (t.drillSide === 'red' || t.drillSide === 'blue')) team.drillSide = t.drillSide;
    return team;
  } catch { return null; }
}

export function teamSetup(team: PracticeTeam): MatchSetup {
  const setup = defaultSetup('practice');
  setup.robots[0].robot = team.robot;
  setup.practiceTeam = team.name;
  if (supportsDrill(team.robot, team.drill)) {
    setup.drill = team.drill;
    if (team.drill === 'xg-l3' && team.drillSide) setup.drillSide = team.drillSide;
  }
  return setup;
}

export function saveTeam(team: PracticeTeam, storage: StorageLike | null = safeStorage()): PracticeTeam {
  const valid = parseTeam(JSON.stringify(team));
  if (!valid) throw new Error('Enter a team name of 1–50 characters and choose a practice start.');
  if (!writeKey(storage, TEAM_KEY, JSON.stringify(valid))) throw new Error('Could not save this team on this device. Check available storage and try again.');
  return valid;
}

/** A local practice identity, using the same robot, drills and Retry flow as ordinary practice. */
export function teamPanel(robots: MenuRobot[], start: (setup: MatchSetup) => void): HTMLElement {
  const storage = safeStorage(), panel = h('section', { class: 'cvs-panel', 'aria-label': 'Your practice team' });
  let team = parseTeam(readKey(storage, TEAM_KEY));
  const available = robots.filter(r => r.available);
  const message = h('p', { class: 'cvs-note', role: 'status' });
  function render() {
    const startName = team?.drill ? PRACTICE_DRILLS[team.drill].name : 'Free drive';
    const side = team?.drill === 'xg-l3' ? ' · ' + (team.drillSide ?? 'red') + ' side' : '';
    fill(panel, h('div', { class: 'cvs-panel-title', text: team ? team.name : 'Your practice team' }),
      h('p', { class: 'cvs-note', text: team
        ? `${robots.find(r => r.id === team!.robot)?.name ?? team.robot} · ${startName}${side} · Saved on this device`
        : 'Create a small team, choose a robot and practice. Your setup stays on this device.' }),
      team && h('button', { class: 'cvs-btn cvs-btn-primary', text: 'Practice with team', onclick: () => {
        if (!available.some(r => r.id === team!.robot)) { message.textContent = 'Choose an available robot in Edit team first.'; return; }
        start(teamSetup(team!));
      } }),
      h('button', { class: 'cvs-btn', text: team ? 'Edit team' : 'Create team', onclick: edit }), message);
  }
  function edit() {
    const name = h('input', { 'aria-label': 'Team name', value: team?.name ?? '', maxlength: 50, required: true });
    const robot = h('select', { 'aria-label': 'Team robot' }, ...available.map(r => h('option', { value: r.id, text: r.name })));
    robot.value = team?.robot ?? (available.some(r => r.id === 'robohive') ? 'robohive' : available[0]?.id ?? '');
    const drill = h('select', { 'aria-label': 'Team practice start' });
    const side = h('select', { 'aria-label': 'Team field side' },
      h('option', { value: 'red', text: 'Red' }), h('option', { value: 'blue', text: 'Blue' }));
    side.value = team?.drillSide ?? 'red';
    const sideField = h('div', null, h('label', { class: 'cvs-field' }, 'Field side', side));
    const showSide = () => { sideField.hidden = drill.value !== 'xg-l3'; };
    drill.onchange = showSide;
    const drills = () => {
      const options = Object.entries(PRACTICE_DRILLS).filter(([id]) => supportsDrill(robot.value, id));
      fill(drill, h('option', { value: '', text: 'Free drive' }),
        ...options.map(([id, value]) => h('option', { value: id, text: value.name })));
      drill.value = team?.robot === robot.value ? team.drill ?? '' : robot.value === 'robohive' ? 'stm' : '';
      showSide();
    };
    robot.onchange = drills; drills();
    const form = h('form', { 'aria-label': 'Team setup' },
      h('label', { class: 'cvs-field' }, 'Team name', name),
      h('label', { class: 'cvs-field' }, 'Robot', robot),
      h('label', { class: 'cvs-field' }, 'Practice start', drill),
      sideField,
      h('button', { type: 'submit', class: 'cvs-btn cvs-btn-primary', text: 'Save team' }),
      h('button', { type: 'button', class: 'cvs-btn', text: 'Cancel team edit', onclick: render }), message);
    form.onsubmit = event => {
      event.preventDefault();
      try {
        const next: PracticeTeam = { version: 1, name: name.value, robot: robot.value };
        if (supportsDrill(robot.value, drill.value)) next.drill = drill.value;
        if (next.drill === 'xg-l3') next.drillSide = side.value === 'blue' ? 'blue' : 'red';
        team = saveTeam(next, storage);
        message.textContent = 'Team saved. Ready to practice.';
        render();
      } catch (error) { message.textContent = (error as Error).message; }
    };
    fill(panel, h('div', { class: 'cvs-panel-title', text: team ? 'Edit team' : 'Create team' }), form);
    name.focus();
  }
  render(); return panel;
}
