import { ArrowLeft, ArrowRight, Box, Crosshair, Play, Pause, RotateCcw } from 'lucide';
import type { Showroom } from '../render/showroom';
import { robohiveGuide as guide } from '../robots/robohiveGuide';
import { h, fill } from './dom';
import { icon, tool } from './icons';
import { readKey, safeStorage, writeKey } from './storage';

export function workshop(studio: Showroom, back: () => void) {
  const storage = safeStorage();
  const key = 'cvs.workshop.page.v1';
  let index = Math.max(
    0,
    guide.findIndex((g) => g.page === Number(readKey(storage, key)))
  );
  let timer: ReturnType<typeof setInterval> | undefined;
  let complete = false;
  const chapter = h('select', { 'aria-label': 'Assembly chapter' });
  const sections = new Map<string, number>();
  guide.forEach(({ section }, i) => {
    if (sections.has(section)) return;
    sections.set(section, i);
    chapter.append(h('option', { value: i, text: section }));
  });
  const title = h('strong');
  const page = h('span', { class: 'cv-page' });
  const description = h('p', { class: 'cv-instruction', 'aria-live': 'polite' });
  const slider = h('input', { type: 'range', min: 1, max: guide.length, 'aria-label': 'Assembly page' });
  const step = h('input', { type: 'number', min: 1, max: 258, 'aria-label': 'Go to step' });
  const prev = tool('Previous instruction', ArrowLeft, () => go(index - 1));
  const next = tool('Next instruction', ArrowRight, () => go(index + 1));
  const play = tool('Play assembly', Play, toggle);
  const compare = h('button', {
    class: 'cvs-btn',
    onclick: () => {
      stop();
      complete = !complete;
      studio.reset();
      render();
    },
  });
  const focus = h('button', { class: 'cvs-btn', onclick: () => studio.focusStep() }, icon(Crosshair), 'Focus parts');
  function render() {
    const g = guide[index];
    const extra = index > 0 && guide[index - 1].step === g.step;
    chapter.value = String(sections.get(g.section));
    title.textContent = complete ? 'Complete robot' : 'Step ' + g.step + ' / 258';
    page.textContent = (extra ? 'Detail · ' : '') + 'PDF p. ' + g.page;
    page.hidden = complete;
    description.textContent = complete
      ? 'Viewing all 258 steps. Return to step ' + g.step + ' to continue building.'
      : g.instruction;
    step.value = String(g.step);
    slider.value = String(index + 1);
    slider.setAttribute('aria-valuetext', 'Step ' + g.step + ', PDF page ' + g.page);
    prev.disabled = index === 0;
    next.disabled = index === guide.length - 1;
    focus.disabled = complete;
    fill(compare, icon(complete ? RotateCcw : Box), complete ? 'Return to step' : 'Show complete');
    studio.displayStep(complete ? 258 : g.step);
    writeKey(storage, key, String(g.page));
  }
  function stop() {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    fill(play, icon(Play));
    play.setAttribute('aria-label', (play.title = 'Play assembly'));
  }
  function go(i: number, automatic = false) {
    if (!automatic) stop();
    complete = false;
    index = Math.max(0, Math.min(guide.length - 1, i));
    render();
    if (index === guide.length - 1) stop();
  }
  function toggle() {
    if (timer !== undefined) return stop();
    if (index === guide.length - 1 || complete) go(0);
    fill(play, icon(Pause));
    play.setAttribute('aria-label', (play.title = 'Pause assembly'));
    timer = setInterval(() => go(index + 1, true), 1800);
  }
  chapter.onchange = () => go(Number(chapter.value));
  slider.oninput = () => go(Number(slider.value) - 1);
  step.onchange = () => go(guide.findIndex((g) => g.step === Math.min(258, Math.max(1, Math.round(Number(step.value))))));
  step.onkeydown = (e) => {
    if (e.key === 'Enter') step.blur();
  };
  const panel = h(
    'section',
    { class: 'cv-setup cv-build' },
    h('div', { class: 'cv-panel-title' }, h('h2', { text: 'Build guide' }), icon(Box, 23)),
    h('label', { class: 'cv-label' }, 'Assembly chapter', chapter),
    h('div', { class: 'cv-build-body' }, h('div', { class: 'cv-build-meta' }, title, page), description),
    h('div', { class: 'cv-build-tools' }, focus, compare),
    h('div', { class: 'cv-transport' }, prev, play, next, h('label', null, 'Step ', step)),
    slider,
    h('p', {
      class: 'cvs-note',
      text: 'Extra views share a step number. Use the PDF for exact hole locations and hardware orientation.',
    }),
    h('button', { class: 'cv-launch', onclick: back }, icon(ArrowLeft, 20), 'Back to play')
  );
  render();
  return { panel, stop };
}
