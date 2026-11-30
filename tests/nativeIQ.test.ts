import { expect, it } from 'vitest';
import { iqMapping, iqInput, iqPrompts } from '../src/input/nativeIQ';

it('calibrates signed and unsigned sticks plus active-low and active-high buttons', () => {
  const neutral = [128,0,128,0,0,255];
  const steps = iqPrompts.map((_, i) => {
    const p = neutral.slice();
    if(i>0 && i<9){
      const axis=Math.floor((i-1)/2);
      p[axis] = axis%2 ? (i%2 ? 129 : 127) : (i%2 ? 255 : 0);
    } else if(i>=9) {
      const b=i-9;
      p[4+(b>=4?1:0)] ^= 1<<(b%4);
    }
    return [p,p.slice(),p.slice()];
  });
  const map=iqMapping(steps);
  expect(iqInput(map,neutral)).toMatchObject({leftX:0,leftY:0,rUp:false,fUp:false});
  expect(iqInput(map,steps[3][0])?.leftY).toBe(1);
  expect(iqInput(map,steps[4][0])?.leftY).toBe(-1);
  expect(iqInput(map,steps[15][0])?.fUp).toBe(true);
  expect(iqInput(map,[])).toBeNull();
  steps[3]=steps[0];
  expect(()=>iqMapping(steps)).toThrow();
});
