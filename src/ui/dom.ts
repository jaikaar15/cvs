// Minimal DOM builder for the UI (no framework). Text is always set as text, never parsed as HTML.
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, unknown> | null;

const PROPS = new Set(['value', 'checked', 'disabled', 'type', 'name', 'htmlFor', 'tabIndex', 'id', 'title']);

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Attrs, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = String(v);
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
      else if (PROPS.has(k)) (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, ...children);
  return el;
}

export function append(el: Element, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.append(typeof c === 'number' ? String(c) : c);
  }
}

/** Replace an element's children. */
export function fill(el: Element, ...children: Child[]): void {
  el.replaceChildren();
  append(el, ...children);
}

/** Set text only when it changed (cheap per-frame HUD updates). */
export function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

/**
 * Keep keystrokes inside an overlay from reaching the game's window-level key handlers (which call preventDefault
 * on mapped keys like Space/Enter/Tab and would otherwise break buttons and tabbing). Key-ups still bubble so the
 * input layer never sees a key stuck down.
 */
export function isolateKeys(el: HTMLElement): void {
  el.addEventListener('keydown', (e) => e.stopPropagation());
}

/** Buttons over the 3D view shouldn't take focus (Space/Enter would re-press them mid-match). */
export function noFocus(btn: HTMLButtonElement): HTMLButtonElement {
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.tabIndex = -1;
  return btn;
}
