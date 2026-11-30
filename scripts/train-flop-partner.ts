// Fit the fixed Flop partner's driving policy by evaluating candidate parameters in MuJoCo matches.
import { writeFileSync } from 'node:fs';
import { emptyInput } from '../src/input/keyboard';
import { MatchRunner } from '../src/modes/runner';
import { defaultSetup } from '../src/modes/setup';
import type { FlopPolicy } from '../src/ai/flopPartner';

const baseline: FlopPolicy = { turnGain: 1.65, speed: 0.85, approach: 0.42 };
const candidates: FlopPolicy[] = [
  baseline,
  { turnGain: 1.85, speed: 0.92, approach: 0.46 },
  { turnGain: 2.1, speed: 0.79, approach: 0.47 },
  { turnGain: 1.45, speed: 0.76, approach: 0.36 },
];
const idle = emptyInput();

async function episode(policy: FlopPolicy, movingHuman: boolean, evaluation = false) {
  const runner = new MatchRunner(policy);
  const setup = defaultSetup('teamwork-ai');
  if (movingHuman) setup.loader = evaluation ? 'manual' : 'instant';
  if (evaluation) setup.robots[0].robot = 'robohive';
  await runner.start(setup);
  try {
    const limit = evaluation ? 24 : 14;
    const dt = movingHuman ? 1 / 60 : 0.035;
    let score = 0, scoreSeconds = 0, warnings = 0;
    while (runner.elapsed < limit) {
      const t = runner.elapsed;
      const human = movingHuman && t > 4 && t < 5.2 ? { ...idle, leftY: 0.55 } : idle;
      const result = runner.frame(dt, [human]);
      score = result.score.total;
      scoreSeconds += score * dt;
      warnings += result.warnings.filter(w => w.message.startsWith('Blue')).length;
    }
    return { score, reward: score + scoreSeconds / limit - warnings * 0.01 };
  } finally { runner.sim.dispose(); }
}

let best = { policy: baseline, reward: -Infinity };
for (const policy of candidates) {
  const stationary = await episode(policy, false);
  const moving = await episode(policy, true);
  const reward = stationary.reward + moving.reward;
  console.log(JSON.stringify({ policy, stationary, moving, reward }));
  if (reward > best.reward) best = { policy, reward };
}
for (const policy of [baseline, best.policy]) {
  console.log(JSON.stringify({ validation: policy, result: await episode(policy, true, true) }));
}
writeFileSync(new URL('../src/ai/flopPolicy.json', import.meta.url), JSON.stringify(best.policy, null, 2) + '\n');
