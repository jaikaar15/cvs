import { Pause, Play, Camera, X, SkipBack } from 'lucide';
import { frameAt, type ReplayFrame } from '../modes/replay';
import { h, fill, setText, isolateKeys } from './dom';
import { icon, tool } from './icons';

export function replayPanel(frames: ReplayFrame[], camera: () => string, close: () => void) {
  const start = frames[0].time,
    end = frames[frames.length - 1].time;
  let time = start,
    playing = true;
  const play = tool('Pause replay', Pause, () => {
    if (time >= end) time = start;
    setPlaying(!playing);
  });
  const rate = h(
    'select',
    { 'aria-label': 'Replay speed' },
    ...[0.25, 0.5, 1, 2].map((s) => h('option', { value: s, text: s + '×' }))
  );
  rate.value = '0.5';
  const slider = h('input', { type: 'range', min: 0, max: end - start, step: 0.001, value: 0, 'aria-label': 'Replay time' });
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
        time = start;
        setPlaying(true);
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
    if (e.code === 'Space' && e.target === slider) {
      e.preventDefault();
      play.click();
    }
  });
  slider.oninput = () => {
    time = start + slider.valueAsNumber;
    setPlaying(false);
  };
  function setPlaying(on: boolean) {
    playing = on;
    fill(play, icon(on ? Pause : Play));
    play.setAttribute('aria-label', (play.title = on ? 'Pause replay' : 'Play replay'));
  }
  document.body.append(panel);
  slider.focus();
  return {
    frame(dt: number) {
      if (playing) {
        time = Math.min(end, time + dt * Number(rate.value));
        if (time >= end) setPlaying(false);
      }
      const ix = frameAt(frames, time);
      const frame = frames[ix];
      slider.value = String(time - start);
      setText(counter, (time - start).toFixed(1) + ' / ' + (end - start).toFixed(1) + ' s');
      setText(score, frame.score + ' pts');
      setText(status, frame.phase);
      return ix;
    },
    destroy: () => panel.remove(),
  };
}
