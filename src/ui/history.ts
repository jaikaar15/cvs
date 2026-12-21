import { Download, History } from 'lucide';
import { MODE_INFO, type MatchResult, type ModeId } from '../modes/setup';
import { h, fill } from './dom';
import { icon } from './icons';
import { PLANNED_ROBOTS } from './setupStore';
import { readKey, safeStorage, type StorageLike, writeKey } from './storage';

const key = 'cvs.history.v1';
export interface Finish {
  time: number;
  mode: ModeId;
  robots: string;
  points: number;
  warnings: number;
  loads: number;
  stopTime: number;
}
export function readHistory(storage: StorageLike | null = safeStorage()): Finish[] {
  try {
    const data: unknown = JSON.parse(readKey(storage, key) || '[]');
    if (!Array.isArray(data)) return [];
    return data
      .filter(
        (x) =>
          x &&
          typeof x.mode === 'string' &&
          Object.hasOwn(MODE_INFO, x.mode) &&
          typeof x.robots === 'string' &&
          /^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(x.robots) &&
          [x.time, x.points, x.warnings, x.loads, x.stopTime].every((n) => Number.isSafeInteger(n) && n >= 0) &&
          x.time < 8.64e15
      )
      .slice(0, 100);
  } catch {
    return [];
  }
}

export function recordFinish(r: MatchResult, storage: StorageLike | null = safeStorage()) {
  if (r.setup.mode === 'practice') return;
  const old = readHistory(storage);
  const entry: Finish = {
    time: r.endedAt,
    mode: r.setup.mode,
    robots: r.setup.robots.map((s) => s.robot).join(','),
    points: r.score.total,
    warnings: r.warnings.length,
    loads: r.loadsUsed.red + r.loadsUsed.blue,
    stopTime: r.stopTime,
  };
  const matches = (e: Finish) => e.mode === entry.mode && e.robots === entry.robots;
  if (old.some((e) => matches(e) && e.time === entry.time)) return;
  const previous = old.filter(matches);
  const best = previous.length ? Math.max(...previous.map((e) => e.points)) : undefined;
  return { best, saved: writeKey(storage, key, JSON.stringify([entry, ...old].slice(0, 100))) };
}

async function exportRuns(rows: Finish[]) {
  const csv = [
    'Finished (UTC),Mode,Robots,Points,Warnings,Loads,Stop time (s)',
    ...rows.map((x) =>
      [new Date(x.time).toISOString(), x.mode, x.robots.replace(',', ' + '), x.points, x.warnings, x.loads, x.stopTime].join(
        ','
      )
    ),
  ].join('\r\n');
  const bridge = (
    window as Window & { webkit?: { messageHandlers?: { matchCSV?: { postMessage(data: string): Promise<boolean> } } } }
  ).webkit?.messageHandlers?.matchCSV;
  if (bridge) {
    await bridge.postMessage(csv);
    return;
  }
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  h('a', { href: url, download: 'cvs-matches.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function historyPanel() {
  const rows = readHistory();
  if (!rows.length)
    return h(
      'div',
      { class: 'cv-empty' },
      icon(History, 36),
      h('h3', { text: 'No completed matches yet' }),
      h('p', { text: 'Finish a Teamwork or Skills run to see its score here. Free practice stays unranked.' })
    );
  const filter = h(
    'select',
    { 'aria-label': 'Filter history' },
    h('option', { value: '', text: 'All modes' }),
    ...[...new Set(rows.map((r) => r.mode))].map((mode) => h('option', { value: mode, text: MODE_INFO[mode].name }))
  );
  const stats = h('div', { class: 'cv-history-stats' });
  const list = h('div', { class: 'cv-history-list' });
  const selection = () => rows.filter((r) => !filter.value || r.mode === filter.value);
  const update = () => {
    const shown = selection();
    const best = Math.max(...shown.map((r) => r.points));
    const mean = shown.reduce((n, r) => n + r.points, 0) / shown.length;
    fill(
      stats,
      ...[
        ['Matches', shown.length],
        ['Best score', best],
        ['Average', mean.toFixed(1)],
      ].map(([label, n]) => h('div', null, h('span', { class: 'cvs-lbl', text: label }), h('b', { text: n })))
    );
    fill(
      list,
      ...shown.map((r) =>
        h(
          'div',
          { class: 'cv-run' },
          h(
            'div',
            null,
            h('b', { text: MODE_INFO[r.mode].name }),
            h('small', {
              text:
                r.robots
                  .split(',')
                  .map((id) => PLANNED_ROBOTS.find((p) => p.id === id)?.name ?? id)
                  .join(' + ') +
                ' · ' +
                new Date(r.time).toLocaleString(),
            })
          ),
          h('span', { text: r.loads + ' loads · ' + r.warnings + ' warnings' }),
          h('strong', { text: r.points + ' pts' })
        )
      )
    );
  };
  filter.onchange = update;
  update();
  const message = h('p', { role: 'status', hidden: true });
  const download = async () => {
    message.hidden = true;
    try {
      await exportRuns(selection());
    } catch {
      message.textContent = 'Unable to save the CSV. Try another folder.';
      message.hidden = false;
    }
  };
  return h(
    'div',
    null,
    h(
      'div',
      { class: 'cv-between' },
      filter,
      h('button', { class: 'cvs-btn', onclick: download }, icon(Download, 16), 'Export CSV')
    ),
    message,
    stats,
    list,
    h('p', {
      class: 'cvs-note',
      text: 'Last 100 completed runs on this device. Skills event attempts are tracked separately.',
    })
  );
}
