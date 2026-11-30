import { expect, it } from 'vitest';
import { hidJoystick } from '../src/input/hidJoystick';

it('routes signed joystick axes and packed buttons by report ID', () => {
  const joystick = hidJoystick([{ usagePage: 1, usage: 4, inputReports: [{ reportId: 3, items: [
    { usages: [0x10030, 0x10031], reportSize: 8, reportCount: 2, logicalMinimum: -127, logicalMaximum: 127 },
    { usageMinimum: 0x90001, usageMaximum: 0x90008, reportSize: 1, reportCount: 8, logicalMinimum: 0, logicalMaximum: 1 },
  ] }] }]);
  const view = new DataView(Uint8Array.of(127, 129, 16).buffer);
  joystick.update(4, view);
  expect(joystick.input()).toBeNull();
  joystick.update(3, view);
  expect(joystick.input()).toMatchObject({ leftX: 1, leftY: 1, lUp: true, rUp: false });
  expect(joystick.input({ rUp: 4 })?.rUp).toBe(true);
  joystick.update(3, new DataView(new ArrayBuffer(3)));
  expect(joystick.input()).toMatchObject({ leftX: 0, leftY: 0, lUp: false });
});
