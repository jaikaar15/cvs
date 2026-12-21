import { describe, expect, it, afterEach } from 'vitest';
import { cues, loops, renderCue, renderMotor } from '../src/audio/samples';
import { MotionTracker, type AudioPose } from '../src/audio/motion';
import { DEFAULT_SETTINGS, getSettings, resetSettings, updateSettings } from '../src/settings';
import { isMuted, setMuted } from '../src/ui/sound';

function measure(pcm: Float32Array) {
  let peak = 0,
    sum = 0,
    energy = 0;
  for (const s of pcm) {
    peak = Math.max(peak, Math.abs(s));
    sum += s;
    energy += s * s;
  }
  return { peak, dc: Math.abs(sum / pcm.length), rms: Math.sqrt(energy / pcm.length) };
}

describe('audio assets', () => {
  it.each(cues)('%s has headroom, a silent attack and a decayed tail', (cue) => {
    const sample = renderCue(cue);
    const { peak, dc, rms } = measure(sample);
    expect(sample[0]).toBe(0);
    expect(sample.at(-1)).toBe(0);
    expect(peak).toBeLessThan(0.9);
    expect(rms).toBeGreaterThan(0.01);
    expect(dc).toBeLessThan(0.004);
  });
  it.each(loops)('%s can repeat without a hard seam', (motor) => {
    const sample = renderMotor(motor);
    const { peak, dc, rms } = measure(sample);
    expect(peak).toBeLessThan(0.9);
    expect(rms).toBeGreaterThan(0.04);
    expect(dc).toBeLessThan(0.001);
    expect(Math.abs(sample[0] - sample.at(-1)!)).toBeLessThan(0.07);
  });
});

const initial: AudioPose = { robot: 'robohive', time: 0, shots: 0, left: 0, right: 0, arm: 0, carriage: 0 };
const silent = { drive: 0, lift: 0, winch: 0, fire: false };
describe('motion sound', () => {
  it.each([30, 60, 120, 144])('measures the same speed at %i fps and ignores unchanged packets', (fps) => {
    const tracker = new MotionTracker();
    tracker.sample(initial);
    const sample = { ...initial, time: 0 };
    let updates = 0;
    for (let i = 1; i <= fps; i++) {
      const time = i / fps;
      const frame = { ...sample, time, left: 12 * time, right: -12 * time, arm: time, carriage: time * 0.06 };
      const output = tracker.sample(frame);
      expect(tracker.sample(frame)).toBeUndefined();
      if (!output) continue;
      expect(output.drive).toBeCloseTo(0.486, 3);
      expect(output.lift).toBeCloseTo(0.41, 2);
      expect(output.winch).toBeCloseTo(0.536, 3);
      expect(output.fire).toBe(false);
      updates++;
    }
    expect(updates).toBeGreaterThanOrEqual(30);
  });
  it.each(['robohive', 'xg'])('%s counts only a real release, including very short frames', (robot) => {
    const tracker = new MotionTracker();
    const pose = { ...initial, robot };
    tracker.sample(pose);
    expect(tracker.sample({ ...pose, time: 0.021, carriage: -0.2 })?.fire).toBe(false);
    const fired = { ...pose, time: 0.026, shots: 1 };
    expect(tracker.sample(fired)?.fire).toBe(true);
    expect(tracker.sample(fired)).toBeUndefined();
    expect(tracker.sample({ ...fired, time: 0.046 })?.fire).toBe(false);
    tracker.reset();
    expect(tracker.sample({ ...fired, time: 0.12, shots: 2 })).toEqual(silent);
  });
  it('stays quiet during contact jitter, after a discontinuity or on retry', () => {
    const tracker = new MotionTracker();
    tracker.sample(initial);
    expect(tracker.sample({ ...initial, time: 0.04, left: 0.003, arm: 0.001, carriage: 0.00009 })).toEqual(silent);
    expect(tracker.sample({ ...initial, time: 1, left: 12, shots: 2 })).toEqual(silent);
    expect(tracker.sample(initial)).toEqual(silent);
  });
});

describe('player sound preferences', () => {
  afterEach(() => resetSettings());
  it('shares mute with the menu and bounds bad saved levels', () => {
    updateSettings({ sound: false, masterVolume: 123, robotVolume: -1, fieldVolume: NaN });
    expect(isMuted()).toBe(true);
    expect(getSettings()).toMatchObject({ masterVolume: 100, robotVolume: 0, fieldVolume: DEFAULT_SETTINGS.fieldVolume });
    setMuted(false);
    expect(getSettings().sound).toBe(true);
    setMuted(true);
    expect(getSettings().sound).toBe(false);
  });
});
