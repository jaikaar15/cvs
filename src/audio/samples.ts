// Mono PCM rendered once and resampled by Web Audio. Every impact starts at zero,
// decays naturally, and has a short release even when layered with another hit.
export const RATE = 24000;
const TAU = Math.PI * 2;
const durations = {
  click: 0.06,
  countdown: 0.24,
  go: 0.58,
  end: 0.83,
  endgame: 0.56,
  load: 0.27,
  pickup: 0.19,
  warning: 0.32,
  fire: 0.29,
  catapult: 0.34,
  score: 0.72,
};
export type Cue = keyof typeof durations;
export const cues = Object.keys(durations) as Cue[];
export const loops = ['drive', 'lift', 'winch'] as const;
export type Motor = (typeof loops)[number];

function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

// A pair of low-pass filters leaves a band of textured noise between them.
function texture(low: number, high: number, seed: number) {
  const a = 1 - Math.exp((-TAU * low) / RATE),
    b = 1 - Math.exp((-TAU * high) / RATE);
  const noise = random(seed);
  let slow = 0,
    fast = 0,
    smoothed = 0;
  return () => {
    const sample = noise();
    slow += a * (sample - slow);
    fast += b * (sample - fast);
    smoothed += b * (fast - slow - smoothed);
    return smoothed;
  };
}

export function renderCue(cue: Cue) {
  const pcm = new Float32Array(Math.ceil(RATE * durations[cue]));
  function layer(at: number, duration: number, gain: number, wave: (time: number) => number, attack = 0.003) {
    const start = Math.round(at * RATE);
    const length = Math.min(pcm.length - start, Math.round(duration * RATE));
    for (let i = 0; i < length; i++) {
      const t = i / RATE;
      const fade = Math.min(1, t / attack, (length - 1 - i) / (RATE * 0.012));
      pcm[start + i] += gain * wave(t) * fade * fade * (3 - 2 * fade) * Math.exp((-4 * t) / duration);
    }
  }
  function note(at: number, hz: number, duration: number, gain: number) {
    // A soft felt mallet with a short, slightly inharmonic overtone.
    layer(
      at,
      duration,
      gain,
      (t) =>
        Math.sin(TAU * hz * t) +
        0.19 * Math.sin(TAU * hz * 2.012 * t) * Math.exp(-18 * t) +
        0.065 * Math.sin(TAU * hz * 3.92 * t) * Math.exp(-38 * t),
      0.008
    );
  }
  function knock(at: number, hz: number, duration: number, gain: number) {
    layer(at, duration, gain, (t) => Math.sin(TAU * hz * (t + 0.007 * (1 - Math.exp(-110 * t)))));
    layer(at, duration * 0.65, gain * 0.34, (t) => Math.sin(TAU * hz * 2.62 * t));
  }
  function rustle(at: number, low: number, high: number, duration: number, gain: number, attack = 0.002) {
    layer(at, duration, gain, texture(low, high, Math.round(1000 * at + high)), attack);
  }

  switch (cue) {
    case 'click':
      knock(0, 410, 0.04, 0.12);
      rustle(0.005, 900, 3600, 0.033, 0.14);
      break;
    case 'countdown':
      knock(0, 265, 0.09, 0.15);
      note(0, 523.25, 0.23, 0.21);
      break;
    case 'go':
      note(0, 523.25, 0.41, 0.23);
      note(0.075, 784, 0.5, 0.24);
      knock(0, 138, 0.2, 0.28);
      break;
    case 'endgame':
      for (const at of [0, 0.16, 0.32]) {
        knock(at, 180, 0.22, 0.27);
        rustle(at, 520, 1850, 0.12, 0.32);
      }
      break;
    case 'end':
      note(0, 392, 0.48, 0.23);
      note(0.16, 261.63, 0.65, 0.31);
      note(0.16, 329.63, 0.6, 0.17);
      break;
    case 'warning':
      note(0, 466.16, 0.16, 0.15);
      note(0.105, 349.23, 0.21, 0.18);
      break;
    case 'load':
    case 'pickup': {
      // Fabric first, then a muted thump as the beads settle.
      const dropped = cue === 'load';
      rustle(0, 250, 2600, 0.15, 0.42, 0.017);
      knock(0.028, dropped ? 102 : 145, dropped ? 0.2 : 0.13, dropped ? 0.39 : 0.23);
      rustle(0.032, 90, 900, dropped ? 0.23 : 0.15, 0.82);
      rustle(0.056, 1050, 3000, 0.115, 0.18, 0.01);
      break;
    }
    case 'catapult':
    case 'fire': {
      const hinge = cue === 'catapult';
      const stop = hinge ? 0.078 : 0.047;
      // Pawl release, elastic snap and a separate impact at the travel stop.
      knock(0, 680, 0.049, 0.21);
      rustle(0.002, 1100, 4400, 0.07, 0.43);
      layer(
        0.01,
        0.18,
        0.24,
        (t) => Math.sin(TAU * (96 * t + 0.016 * (hinge ? 138 : 236) * (1 - Math.exp(-62 * t)))),
        0.005
      );
      rustle(0.012, 160, 1800, 0.16, 0.61, 0.018);
      knock(stop, hinge ? 115 : 153, 0.23, 0.42);
      knock(stop + 0.019, hinge ? 272 : 335, 0.098, 0.15);
      rustle(stop, 420, 2750, 0.12, 0.42);
      break;
    }
    case 'score':
      note(0, 523.25, 0.4, 0.19);
      note(0.078, 659.25, 0.44, 0.18);
      note(0.165, 784, 0.54, 0.2);
      break;
  }
  return pcm;
}

// Crossfade the extra lead-in into the end. The loop seam then joins adjacent
// samples of the same continuous waveform, including the random wheel texture.
export function renderMotor(kind: Motor) {
  const overlap = RATE * 0.08;
  const length = RATE * 1.5;
  const pcm = new Float32Array(length + overlap);
  const floor = texture(65, kind === 'drive' ? 620 : 1500, 357);
  const gears = texture(450, 2350, 112);
  const hz = { drive: 142, lift: 218, winch: 174 }[kind];
  for (let i = 0; i < pcm.length; i++) {
    const t = i / RATE;
    const phase = TAU * hz * t + 0.105 * Math.sin(TAU * 6 * t) + 0.14 * Math.sin(TAU * 2 * t);
    const mesh = Math.sin(phase) + 0.39 * Math.sin(2 * phase + 0.3) + 0.16 * Math.sin(4 * phase);
    const roll = 1 + 0.18 * Math.sin(TAU * 12 * t) + 0.11 * Math.sin(TAU * 4 * t);
    const chatter = kind === 'winch' ? Math.pow(0.5 + 0.5 * Math.sin(TAU * 24 * t), 6) : 0;
    pcm[i] = roll * (0.47 * floor() + 0.11 * mesh) + (0.075 + 0.7 * chatter) * gears();
  }
  for (let i = 0; i < overlap; i++) {
    const blend = 0.5 - 0.5 * Math.cos((Math.PI * i) / (overlap - 1));
    pcm[length + i] += blend * (pcm[i] - pcm[length + i]);
  }
  return pcm.subarray(overlap);
}
