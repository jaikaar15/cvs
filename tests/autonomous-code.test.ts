import { expect, it } from 'vitest';
import { compileCode, formatCode } from '../src/autonomous/code';
import { exampleRoutine } from '../src/autonomous/model';
it('round-trips command examples through editable code', () => {
  for (const scenario of ['skills', 'basic', 'pickup', 'stm', 'l4'] as const) {
    const routine = exampleRoutine(scenario);
    expect(compileCode(formatCode(routine.commands), routine)).toEqual(routine);
  }
});
it('reports line numbers and rejects unsupported syntax, capabilities and ranges', () => {
  const routine = exampleRoutine('skills');
  expect(compileCode('# Start\nset_speed(0.3);\ndrive_for(8) // inches\nwait(1)', routine).commands).toHaveLength(3);
  expect(() => compileCode('wait(1)\ndrive_for(999)', routine)).toThrow(/Line 2/);
  expect(() => compileCode('fire()', routine)).toThrow(/unavailable/);
  expect(() => compileCode('window.alert(1)', routine)).toThrow(/Line 1/);
  expect(() => compileCode('wait((()=>1)())', routine)).toThrow();
});
