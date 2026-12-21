import { getSettings, onSettings, updateSettings, type CvsSettings } from '../settings';
import { MotionTracker, type AudioPose } from '../audio/motion';
import { cues, loops, RATE, renderCue, renderMotor, type Cue, type Motor } from '../audio/samples';

export type { Cue };
type Voice = { source: AudioBufferSourceNode; level: AudioParam };
const mechanical = (cue: Cue) => cue === 'pickup' || cue === 'fire' || cue === 'catapult';

export function cueAllowed(cue: Cue, s: Pick<CvsSettings, 'sound' | 'endgameCue'>, silent: boolean) {
  return !silent && s.sound && (cue !== 'endgame' || s.endgameCue);
}

class Mixer {
  private robot: GainNode;
  private field: GainNode;
  private master: GainNode;
  private tracker = new MotionTracker();
  private voices = new Map<Motor, Voice>();
  private samples = new Map<Cue | Motor, AudioBuffer>();
  private active = new Map<AudioBufferSourceNode, AudioParam>();
  private last = new Map<Cue, number>();
  private moving = false;

  constructor(readonly ctx: AudioContext) {
    this.robot = ctx.createGain();
    this.field = ctx.createGain();
    this.master = ctx.createGain();
    const sum = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -11;
    limiter.ratio.value = 6;
    limiter.knee.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.15;
    this.master.gain.value = 0;
    this.robot.connect(sum);
    this.field.connect(sum);
    sum.connect(limiter).connect(this.master).connect(ctx.destination);
    // Two quiet reflections for the field. No feedback or long reverb tails.
    for (const [time, pan] of [
      [0.031, -0.65],
      [0.058, 0.54],
    ]) {
      const delay = ctx.createDelay(0.1),
        gain = ctx.createGain(),
        filter = ctx.createBiquadFilter(),
        position = ctx.createStereoPanner();
      gain.gain.value = 0.075;
      delay.delayTime.value = time;
      filter.frequency.value = 1750;
      position.pan.value = pan;
      sum.connect(delay).connect(filter).connect(gain).connect(position).connect(limiter);
    }
    this.sync();
    // Spread preparation over idle turns. On first use a missing sample is
    // generated synchronously, so even a very fast start is audible.
    const pending = [...loops, ...cues];
    const warm = () => {
      const key = pending.shift();
      if (key) {
        this.buffer(key);
        setTimeout(warm, 12);
      }
    };
    setTimeout(warm, 0);
  }

  private buffer(key: Cue | Motor) {
    let buffer = this.samples.get(key);
    if (!buffer) {
      const pcm = key === 'drive' || key === 'lift' || key === 'winch' ? renderMotor(key) : renderCue(key);
      buffer = this.ctx.createBuffer(1, pcm.length, RATE);
      buffer.getChannelData(0).set(pcm);
      this.samples.set(key, buffer);
    }
    return buffer;
  }

  sync() {
    const settings = getSettings(),
      now = this.ctx.currentTime;
    const audible = settings.sound && !document.hidden && settings.masterVolume > 0;
    if (!audible) this.stop();
    this.master.gain.setTargetAtTime(audible ? settings.masterVolume / 100 : 0, now, 0.009);
    this.robot.gain.setTargetAtTime(settings.robotVolume / 100, now, 0.018);
    this.field.gain.setTargetAtTime(settings.fieldVolume / 100, now, 0.018);
  }

  cue(cue: Cue) {
    const { ctx } = this,
      now = ctx.currentTime;
    const settings = getSettings();
    if (!cueAllowed(cue, settings, document.hidden) || !settings.masterVolume || ctx.state === 'closed') return;
    const minSpacing = cue === 'fire' || cue === 'catapult' ? 0.28 : cue === 'click' ? 0.035 : 0.09;
    if (now - (this.last.get(cue) ?? -Infinity) < minSpacing || this.active.size >= 12) return;
    this.last.set(cue, now);
    const source = ctx.createBufferSource(),
      gain = ctx.createGain();
    source.buffer = this.buffer(cue);
    source.connect(gain).connect(mechanical(cue) ? this.robot : this.field);
    this.active.set(source, gain.gain);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      this.active.delete(source);
    };
    source.start(ctx.currentTime + 0.003);
  }

  private motor(key: Motor, intensity: number) {
    const { ctx } = this;
    let voice = this.voices.get(key);
    if (!voice) {
      if (!intensity) return;
      const source = ctx.createBufferSource(),
        gain = ctx.createGain();
      gain.gain.value = 0;
      source.loop = true;
      source.buffer = this.buffer(key);
      source.connect(gain).connect(this.robot);
      source.start(ctx.currentTime);
      voice = { source, level: gain.gain };
      this.voices.set(key, voice);
    }
    const t = ctx.currentTime,
      level = voice.level;
    // Automation runs on the audio thread. Each fresh sample renews the
    // envelope. A stalled frame or lost connection fades out on its own.
    level.cancelScheduledValues(t);
    level.setTargetAtTime((key === 'drive' ? 0.82 : 0.57) * Math.sqrt(intensity), t, intensity ? 0.034 : 0.045);
    level.setTargetAtTime(0, t + 0.145, 0.045);
    voice.source.playbackRate.setTargetAtTime(0.57 + 0.84 * intensity, t, 0.055);
  }

  motion(pose?: AudioPose) {
    const s = getSettings();
    if (!pose || !s.sound || !s.masterVolume || !s.robotVolume || document.hidden || this.ctx.state !== 'running') {
      this.tracker.reset();
      if (this.moving) for (const key of loops) this.motor(key, 0);
      this.moving = false;
      return;
    }
    const sample = this.tracker.sample(pose);
    if (!sample) return;
    if (sample.fire) this.cue(pose.robot === 'xg' ? 'catapult' : 'fire');
    const active = !!(sample.drive || sample.lift || sample.winch);
    if (active || this.moving) for (const key of loops) this.motor(key, sample[key]);
    this.moving = active;
  }

  stop() {
    this.motion();
    this.last.clear();
    const now = this.ctx.currentTime;
    for (const [source, level] of this.active) {
      level.setTargetAtTime(0, now, 0.005);
      source.stop(now + 0.032);
    }
    this.active.clear();
  }
}

let mixer: Mixer | undefined;
let hooked = false;
function unlock() {
  if (!getSettings().sound) return;
  const AC = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try {
    mixer ??= new Mixer(new AC({ latencyHint: 'interactive' }));
    if (mixer.ctx.state !== 'running') void mixer.ctx.resume().catch(() => {});
  } catch {
    /* The simulator also works on hosts without audio output. */
  }
}
export function hookAudioUnlock(target: Window | undefined = typeof window !== 'undefined' ? window : undefined) {
  if (!target || hooked) return;
  hooked = true;
  target.addEventListener('pointerdown', unlock, true);
  target.addEventListener('keydown', unlock, true);
  target.document.addEventListener('visibilitychange', () => mixer?.sync());
  target.addEventListener('pagehide', () => mixer?.stop());
}
hookAudioUnlock();
onSettings((settings) => {
  if (settings.sound && !mixer && typeof window !== 'undefined' && navigator.userActivation?.isActive) unlock();
  mixer?.sync();
});

export const isMuted = () => !getSettings().sound;
export function setMuted(value: boolean) {
  if (value !== isMuted()) updateSettings({ sound: !value });
}
export function playCue(cue: Cue) {
  mixer?.cue(cue);
}
export function robotSound(pose?: AudioPose) {
  mixer?.motion(pose);
}
export function stopSounds() {
  mixer?.stop();
}
