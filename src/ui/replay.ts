import { Pause, Play, Camera, X, SkipBack } from 'lucide';
import { ReplayPlayer, type ReplayFrame } from '../modes/replay';
import { h, fill, setText, isolateKeys } from './dom';
import { icon, tool } from './icons';

export function replayPanel(frames: ReplayFrame[], camera: () => string, close: () => void) {
  const player = new ReplayPlayer(frames);
  const { start, end } = player;
  const duration = end - start;
  let playing = true;
  let lastTime = -Infinity;
  const play = tool('Pause replay', Pause, () => {
    player.toggle();
    syncButton();
  });
  const rate = h(
    'select',
    { 'aria-label': 'Replay speed' },
    ...[0.25, 0.5, 1, 2].map((s) => h('option', { value: s, text: s + '×' }))
  );
  rate.value = '0.5';
  const slider = h('input', { type: 'range', min: 0, max: duration, step: 'any', value: 0, 'aria-label': 'Replay time' });
  const counter = h('span');
  const status = h('span');
  const score = h('strong');
  const view = h('button', { class: 'cvs-btn', onclick: () => fill(view, icon(Camera), camera()) }, icon(Camera), 'Camera');
  const exit = h('button', { class: 'cvs-btn', onclick: close }, icon(X), 'Exit replay');
  const panel = h(
    'div',
    { class: 'cv-replay', role: 'dialog', 'aria-label': 'Instant replay' },
    h('div', { class: 'cv-replay-top' }, h('b', { text: 'Replay' }), status, score, exit),
    h(
      'div',
      { class: 'cv-replay-bar' },
      tool('Replay from start', SkipBack, () => {
        player.seek(start, true);
        syncButton();
      }),
      play,
      slider,
      counter,
      rate,
      view
    )
  );
  isolateKeys(panel);
  panel.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') {
      e.preventDefault();
      close();
    }
    if (e.target !== slider) return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat) play.click();
    } else if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') {
      e.preventDefault();
      const direction = e.code === 'ArrowRight' ? 1 : -1;
      slider.valueAsNumber += direction * (e.shiftKey ? 1 : 0.04);
      scrub();
    }
  });
  slider.oninput = scrub;
  function scrub() {
    const offset = slider.valueAsNumber;
    player.seek(offset >= duration ? end : start + offset);
    syncButton();
  }
  function syncButton() {
    if (playing === player.playing) return;
    playing = player.playing;
    fill(play, icon(playing ? Pause : Play));
    play.setAttribute('aria-label', (play.title = playing ? 'Pause replay' : 'Play replay'));
  }
  document.body.append(panel);
  slider.focus();
  return {
    frame(dt: number) {
      const state = player.tick(dt * Number(rate.value));
      syncButton();
      const { frame } = state;
      if (frame.time === lastTime) return state;
      lastTime = frame.time;
      slider.valueAsNumber = frame.time - start;
      setText(counter, (frame.time - start).toFixed(2) + ' / ' + duration.toFixed(2) + ' s');
      setText(score, frame.score + ' pts');
      setText(status, frame.phase);
      return state;
    },
    destroy: () => panel.remove(),
  };
}
