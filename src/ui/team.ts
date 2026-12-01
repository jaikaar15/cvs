import { defaultSetup, type MatchSetup, type PracticeDrill } from '../modes/setup';
import { PRACTICE_DRILLS } from '../modes/practice';
import { h, fill } from './dom';
import { readKey, safeStorage, writeKey, type StorageLike } from './storage';
import type { MenuRobot } from './setupStore';

export const TEAM_KEY = 'cvs.practiceTeam.v1';
export interface PracticeTeam { version: 1; name: string; robot: string; drill?: PracticeDrill }

export function parseTeam(raw: string | null): PracticeTeam | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw);
    if (t?.version !== 1 || typeof t.name !== 'string' || !t.name.trim() || t.name.length > 50
      || typeof t.robot !== 'string' || (t.drill !== undefined && !Object.hasOwn(PRACTICE_DRILLS, t.drill))) return null;
    return { version: 1, name: t.name.trim(), robot: t.robot, ...(t.drill ? { drill: t.drill } : {}) };
  } catch { return null; }
}

export function teamSetup(team: PracticeTeam): MatchSetup {
  const setup = defaultSetup('practice');
  setup.robots[0].robot = team.robot;
  setup.practiceTeam = team.name;
  if (team.robot === 'robohive') setup.drill = team.drill;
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
    fill(panel, h('div', { class: 'cvs-panel-title', text: team ? team.name : 'Your practice team' }),
      h('p', { class: 'cvs-note', text: team
        ? `${robots.find(r => r.id === team!.robot)?.name ?? team.robot} · ${team.drill ? PRACTICE_DRILLS[team.drill].name : 'Free drive'} · Saved on this device`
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
    const drills = () => {
      fill(drill, h('option', { value: '', text: 'Free drive' }), ...(robot.value === 'robohive'
        ? Object.entries(PRACTICE_DRILLS).map(([id, value]) => h('option', { value: id, text: value.name })) : []));
      drill.value = robot.value === 'robohive' ? team?.drill ?? 'stm' : '';
    };
    robot.onchange = drills; drills();
    const form = h('form', { 'aria-label': 'Team setup' },
      h('label', { class: 'cvs-field' }, 'Team name', name),
      h('label', { class: 'cvs-field' }, 'Robot', robot),
      h('label', { class: 'cvs-field' }, 'Practice start', drill),
      h('button', { type: 'submit', class: 'cvs-btn cvs-btn-primary', text: 'Save team' }),
      h('button', { type: 'button', class: 'cvs-btn', text: 'Cancel team edit', onclick: render }), message);
    form.onsubmit = event => {
      event.preventDefault();
      try {
        team = saveTeam({ version: 1, name: name.value, robot: robot.value, ...(drill.value ? { drill: drill.value as PracticeDrill } : {}) }, storage);
        message.textContent = 'Team saved. Ready to practice.';
        render();
      } catch (error) { message.textContent = (error as Error).message; }
    };
    fill(panel, h('div', { class: 'cvs-panel-title', text: team ? 'Edit team' : 'Create team' }), form);
    name.focus();
  }
  render(); return panel;
}
