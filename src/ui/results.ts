// Results screen: final score (judged at rest, SC1), per-level breakdown, rule warnings, loads used, and for Skills
// the Stop Time (RSC8) and the local Skills record (T15 attempts, T17 ranking). Skills results are recorded here
// automatically; recording the same MatchResult twice is a no-op, so callers may also call addAttempt() themselves.
import './ui.css';
import { recordFinish } from './history';
import { MODE_INFO, type MatchResult, type Team } from '../modes/setup';
import { h, fill, isolateKeys } from './dom';
import { TEAM_NAME, groupWarnings, isSkills, levelRows, loadTotals } from './format';
import { PLANNED_ROBOTS } from './setupStore';
import { addAttempt, resetSession, summary, type SkillsAttempt, type SkillsSummary } from './skillsRecord';

export interface ResultsOptions { onReplay?(): void; onRetry?(): void; onMenu(): void }

let root: HTMLElement | null = null;

const robotName = (id: string) => PLANNED_ROBOTS.find((r) => r.id === id)?.name ?? id;
const KIND_NAME = { driving: 'Driving', auto: 'Auto' } as const;

export function showResults(result: MatchResult, opts: ResultsOptions): void {
  hideResults();
  const info = MODE_INFO[result.setup.mode];
  const skills = isSkills(result.setup.mode);
  const rows = levelRows(result.score);
  const total = result.score?.total ?? 0;
  const note = recordFinish(result);
  const comparison = !note ? '' : !note.saved ? 'History unavailable on this device' : note.best === undefined
    ? 'First recorded run with this lineup' : total > note.best ? 'New local best  ·  +'+(total-note.best)+' pts'
    : 'Best with this lineup  ·  '+note.best+' pts';
  const warnings = groupWarnings(result.warnings ?? []);

  const retry = h('button', { class: 'cvs-btn cvs-btn-primary', type: 'button', text: skills ? 'Run again' : 'Retry', onclick: () => { hideResults(); opts.onRetry?.(); } });
  const menu = h('button', { class: 'cvs-btn', type: 'button', text: 'Menu', onclick: () => { hideResults(); opts.onMenu(); } });

  // ---- hero ----
  const facts = h('div', { class: 'cvs-res-facts' });
  const totals = loadTotals(result.setup.mode);
  for (const team of ['red', 'blue'] as Team[]) {
    if (!totals[team]) continue;
    const used = result.loadsUsed?.[team] ?? 0;
    const unlimited = !Number.isFinite(totals[team]);
    facts.append(fact(`${TEAM_NAME[team]} zone loads`, unlimited ? `${used} used` : `${used} / ${totals[team]}`,
      unlimited ? 'unlimited in Practice' : skills ? '4 red + 4 blue (RSC3)' : '', `is-${team}`));
  }
  if (skills) {
    const opted = !!result.setup.stopTimeOptIn;
    facts.append(fact('Stop Time', opted ? `${Math.max(0, Math.floor(result.stopTime || 0))} s` : 'Not recorded',
      opted ? (result.stopTime > 0 ? 'time left when you stopped (RSC8)' : 'ran the full minute') : 'opt in from the menu before a run (RSC8)'));
  }
  facts.append(fact('Rule warnings', String(warnings.length), warnings.length ? 'see below' : 'clean run'));

  const hero = h('div', { class: 'cvs-res-hero' },
    h('div', { class: 'cvs-res-score' },
      h('span', { class: 'cvs-lbl', text: 'Final score' }),
      h('b', { text: String(total) }),
      h('span', { class: 'cvs-dim', text: 'judged once everything came to rest (SC1)' })),
    facts);

  // ---- breakdown ----
  const breakdown = h('section', { class: 'cvs-panel' },
    h('div', { class: 'cvs-panel-title', text: 'Breakdown' }),
    h('table', { class: 'cvs-table cvs-breakdown' },
      h('thead', null, h('tr', null, h('th', { text: 'Level' }), h('th', { class: 'num', text: 'Bags' }), h('th', { class: 'num', text: 'Each' }), h('th', { class: 'num', text: 'Points' }))),
      h('tbody', null, ...rows.map((r) => h('tr', { class: r.count ? '' : 'is-zero' },
        h('td', null, h('span', { class: 'cvs-lvl', 'data-kind': r.kind, text: r.name })),
        h('td', { class: 'num', text: `${r.count} ×` }),
        h('td', { class: 'num', text: String(r.each) }),
        h('td', { class: 'num', text: String(r.points) })))),
      h('tfoot', null, h('tr', null, h('td', { text: 'Total' }), h('td', { class: 'num', text: String(rows.reduce((a, r) => a + r.count, 0)) }), h('td'), h('td', { class: 'num', text: String(total) })))));

  // ---- warnings ----
  const warnPanel = h('section', { class: 'cvs-panel' },
    h('div', { class: 'cvs-panel-title', text: 'Rule warnings' }),
    warnings.length
      ? h('ul', { class: 'cvs-warnlist' }, ...warnings.map((w) => h('li', null,
        h('span', { class: 'cvs-rule', text: w.rule ?? 'Rule' }),
        h('span', null, h('b', { text: w.title }), w.count > 1 && h('span', { class: 'cvs-dim', text: ` ×${w.count}` }), h('span', { class: 'cvs-warn-msg', text: w.message })))))
      : h('p', { class: 'cvs-dim', text: 'No rule warnings. Clean run.' }),
    h('p', { class: 'cvs-note', text: 'Warnings only: CVS doesn’t disqualify or remove points yet.' }));

  // ---- bag by bag ----
  const bags = Object.entries(result.score?.perBag ?? {}).filter(([, b]) => b.goal).sort((a, b) => b[1].points - a[1].points || a[0].localeCompare(b[0]));
  const perBag = bags.length ? h('details', { class: 'cvs-panel cvs-perbag' },
    h('summary', { text: `Bag by bag (${bags.length} scored)` }),
    h('div', { class: 'cvs-perbag-list' }, ...bags.map(([id, b]) => h('span', { class: 'cvs-perbag-item' }, h('span', { text: id }), h('span', { class: 'cvs-dim', text: b.goal ?? '' }), h('b', { text: String(b.points) }))))) : null;

  // ---- skills record ----
  let recordPanel: HTMLElement | null = null;
  if (skills) {
    const added = addAttempt(result);
    recordPanel = h('section', { class: 'cvs-panel cvs-res-record' });
    const render = (s: SkillsSummary) => fill(recordPanel!, ...skillsRecordView(s, added.attempt, () => render(resetSession())));
    render(summary());
  }

  root = h('div', { class: 'cvs-overlay cvs-results', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Match results' },
    h('div', { class: 'cvs-res-panel' },
      h('header', { class: 'cvs-res-head' },
        h('div', null,
          h('div', { class: 'cvs-lbl', text: skills ? 'Skills run complete' : 'Match complete' }),
          h('div', { class: 'cvs-res-title', text: info.name })),
        h('div', { class: 'cvs-dim', text: result.setup.robots.map((r) => robotName(r.robot)).join(' + ') })),
      hero,
      comparison && h('div',{class:'cv-comparison',text:comparison}),
      h('div', { class: 'cvs-res-cols' }, breakdown, warnPanel),
      recordPanel,
      perBag,
      h('footer', { class: 'cvs-res-foot' }, menu, opts.onReplay && h('button',{class:'cvs-btn',text:'Watch replay',onclick:opts.onReplay}), !!opts.onRetry && retry)));
  isolateKeys(root);
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') menu.click(); });
  document.body.append(root);
  (opts.onRetry ? retry : menu).focus({ preventScroll: true });
}

export function hideResults(): void {
  if (!root) return;
  if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  root.remove();
  root = null;
}

function fact(label: string, value: string, sub: string, cls = '') {
  return h('div', { class: `cvs-fact ${cls}` }, h('span', { class: 'cvs-lbl', text: label }), h('b', { text: value }), sub && h('span', { class: 'cvs-dim', text: sub }));
}

function skillsRecordView(s: SkillsSummary, current: SkillsAttempt | null, onReset: () => void): HTMLElement[] {
  const isCurrent = (a: SkillsAttempt) => !!current && a.at === current.at && a.kind === current.kind;
  const inSession = !!current && s.attempts.some(isCurrent);
  const status = !current ? ''
    : !inSession ? 'Recorded in the previous event.'
    : current.counted ? `${KIND_NAME[current.kind]} attempt ${current.n} of 3 at this event (T15).`
    : `Practice run: all 3 ${KIND_NAME[current.kind]} attempts are used at this event (T15). Start a new event to count runs again.`;
  const val = (a: SkillsAttempt | null) => (a ? String(a.score) : '–');
  const st = (a: SkillsAttempt | null) => (a ? `${a.stopTime} s Stop Time` : 'no attempt yet');
  return [
    h('div', { class: 'cvs-panel-title' }, 'Skills record', h('span', { class: 'cvs-dim', text: ' · this event' })),
    status ? h('p', { class: 'cvs-res-status', text: status }) : h('span'),
    h('div', { class: 'cvs-record-stats' },
      h('div', { class: 'cvs-stat' }, h('span', { class: 'cvs-stat-label', text: 'Best Driving' }), h('b', { text: val(s.bestDriving) }), h('span', { class: 'cvs-stat-sub', text: `${st(s.bestDriving)} · ${s.attemptsLeft.driving} left` })),
      h('div', { class: 'cvs-stat' }, h('span', { class: 'cvs-stat-label', text: 'Best Auto' }), h('b', { text: val(s.bestAuto) }), h('span', { class: 'cvs-stat-sub', text: `${st(s.bestAuto)} · ${s.attemptsLeft.auto} left` })),
      h('div', { class: 'cvs-stat is-key' }, h('span', { class: 'cvs-stat-label', text: 'Combined' }), h('b', { text: String(s.combined) }), h('span', { class: 'cvs-stat-sub', text: `ranking score (T17) · ${s.key.stopTimeSum} s Stop Time` }))),
    s.attempts.length
      ? h('table', { class: 'cvs-table cvs-attempts' },
        h('thead', null, h('tr', null, h('th', { text: 'Run' }), h('th', { text: 'Type' }), h('th', { class: 'num', text: 'Score' }), h('th', { class: 'num', text: 'Stop Time' }), h('th', { text: '' }))),
        h('tbody', null, ...s.attempts.map((a) => h('tr', { class: `${isCurrent(a) ? 'is-current' : ''}${a.counted ? '' : ' is-practice'}` },
          h('td', { text: `#${a.n}` }),
          h('td', { text: KIND_NAME[a.kind] }),
          h('td', { class: 'num', text: String(a.score) }),
          h('td', { class: 'num', text: a.stopTime ? `${a.stopTime} s` : '–' }),
          h('td', { class: 'cvs-dim', text: !a.counted ? 'practice' : a === s.bestDriving || a === s.bestAuto ? 'best' : '' })))))
      : h('p', { class: 'cvs-dim', text: 'No runs at this event yet.' }),
    h('div', { class: 'cvs-res-recordfoot' },
      h('span', { class: 'cvs-note', text: 'Ties: best Auto, 2nd-best Auto, 2nd-best Driving, then Stop Times (T17).' }),
      h('button', { class: 'cvs-btn cvs-btn-ghost cvs-btn-sm', type: 'button', text: 'New event (reset attempts)', onclick: onReset })),
  ];
}
