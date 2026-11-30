import { mapGamepad, type PadButton } from './gamepad';

interface Item {
  reportSize: number; reportCount: number; logicalMinimum: number; logicalMaximum: number;
  usages?: number[]; usageMinimum?: number; usageMaximum?: number;
  isConstant?: boolean; isArray?: boolean; isRelative?: boolean;
}
interface Collection {
  usagePage: number; usage: number; children?: Collection[];
  inputReports?: { reportId: number; items: Item[] }[];
}

/** Decode only controls explicitly described as absolute joystick axes or buttons. */
export function hidJoystick(collections: Collection[]) {
  type Field = { bit: number; bits: number; low: number; high: number; page: number; usage: number };
  const reports = new Map<number, Field[]>();
  const axes = [0, 0, 0, 0], buttons: PadButton[] = [];
  function visit(collection: Collection, joystick = false) {
    joystick ||= collection.usagePage === 1 && [4, 5, 8].includes(collection.usage);
    if (joystick) for (const report of collection.inputReports ?? []) {
      const fields: Field[] = [];
      let bit = 0;
      for (const item of report.items) {
        for (let i = 0; i < item.reportCount; i++, bit += item.reportSize) {
          const usage = item.usages?.[i] ?? ((item.usageMinimum ?? 0) + i);
          const page = usage >>> 16, id = usage & 0xffff;
          if (item.isConstant || item.isArray || item.isRelative || item.reportSize < 1 || item.reportSize > 32) continue;
          if ((page === 1 && [48,49,51,52].includes(id)) || (page === 9 && id >= 1 && id <= 64))
            fields.push({ bit, bits: item.reportSize, low: item.logicalMinimum, high: item.logicalMaximum, page, usage: id });
        }
      }
      if (fields.length) reports.set(report.reportId, fields);
    }
    for (const child of collection.children ?? []) visit(child, joystick);
  }
  collections.forEach(c => visit(c));
  let active = false;
  return {
    update(id: number, data: DataView) {
      const fields = reports.get(id);
      if (!fields || fields.some(f => f.bit + f.bits > data.byteLength * 8)) return;
      for (const f of fields) {
        let value = 0;
        for (let i = 0; i < f.bits; i++) {
          const pos = f.bit + i;
          value += ((data.getUint8(pos >> 3) >> (pos % 8)) & 1) * 2 ** i;
        }
        if (f.low < 0 && value >= 2 ** (f.bits - 1)) value -= 2 ** f.bits;
        if (f.page === 9) buttons[f.usage - 1] = { pressed: value > 0, value: Number(value > 0) };
        else if (f.high > f.low) axes[[48,49,51,52].indexOf(f.usage)] = Math.max(-1, Math.min(1, 2 * (value - f.low) / (f.high - f.low) - 1));
      }
      active = true;
    },
    input: (overrides?: Parameters<typeof mapGamepad>[2]) => active ? mapGamepad({ axes, buttons }, undefined, overrides) : null,
  };
}
