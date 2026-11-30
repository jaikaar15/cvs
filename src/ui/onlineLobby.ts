import { h, isolateKeys } from './dom';

let root: HTMLElement | undefined;
export function hideOnlineLobby() { root?.remove(); root = undefined; }

export function showOnlineLobby(options: {
  title: string;
  message?: string;
  code?: string;
  join?: (code: string) => void;
  cancel: () => void;
}) {
  hideOnlineLobby();
  const status = h('p', { role: 'status', class: 'cvs-note', text: options.message ?? '' });
  const code = h('input', {
    type: 'text', value: options.code ?? '', id: 'cvs-room-code', maxlength: 6,
    minlength: 6, pattern: '[A-Fa-f0-9]{6}', required: true, autocomplete: 'off',
    style: { width: '8em', padding: '8px', textTransform: 'uppercase' },
  });
  if (!options.join) code.readOnly = true;
  const back = h('button', { type: 'button', class: 'cvs-btn', text: 'Back to menu', onclick: options.cancel });
  const action = options.join
    ? h('button', { type: 'submit', class: 'cvs-btn cvs-btn-primary', text: 'Join room' })
    : h('button', { type: 'button', class: 'cvs-btn', text: 'Copy invite link', onclick: async () => {
      const link = new URL(location.href);
      link.searchParams.set('room', code.value);
      try { await navigator.clipboard.writeText(link.href); status.textContent = 'Invite link copied.'; }
      catch { status.textContent = 'Share the room code shown above.'; }
    } });
  const form = h('form', { onsubmit: (event: Event) => { event.preventDefault(); options.join?.(code.value.toUpperCase()); } },
    (options.join || options.code) && h('p', null, h('label', { htmlFor: code.id }, 'Room code '), code),
    status, h('div', { class: 'cvs-pause-btns' }, (options.join || options.code) && action, back));
  root = h('div', { class: 'cvs-overlay cvs-pause', role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title },
    h('div', { class: 'cvs-pause-panel' }, h('h2', { class: 'cvs-pause-title', text: options.title }), form));
  isolateKeys(root);
  document.body.append(root);
  (options.join ? code : back).focus();
}

export async function lanRequest<T>(action: string, data: object = {}): Promise<T> {
  const res = await fetch('/api/cvs/lan/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error ?? 'LAN request failed.');
  return result;
}

export function browseLan(cancel: () => void, join: (id: string) => void) {
  showOnlineLobby({ title: 'Join LAN match', message: 'Looking for hosts on your network…', cancel });
  const dialog = root!;
  const status = dialog.querySelector('[role=status]')!;
  const list = h('div');
  status.after(list);
  async function refresh() {
    if (!dialog.isConnected) return;
    try {
      const rooms = await lanRequest<{id:string; name:string}[]>('list');
      status.textContent = rooms.length ? 'Choose a host' : 'Looking for hosts on your network…';
      const buttons = Array.from(list.querySelectorAll('button'));
      if (rooms.map(r => r.id).join() !== buttons.map(b => b.dataset.id).join())
        list.replaceChildren(...rooms.map(r => h('button', { type: 'button', class: 'cvs-btn', 'data-id': r.id, text: r.name, onclick: () => join(r.id) })));
    } catch (error) { status.textContent = error instanceof Error ? error.message : 'Discovery failed.'; list.replaceChildren(); }
    if (dialog.isConnected) setTimeout(refresh, 800);
  }
  void refresh();
}
