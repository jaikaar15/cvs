/**
 * EXPERIMENTAL: VEX IQ (2nd gen) Controller over USB-C.
 * No documented joystick packet format was found (see report), so this only exposes raw bytes
 * via onRaw() unless the controller shows up in the Gamepad API.
 * Must be called from a user gesture (click). Chromium-only for HID/Serial.
 */
import type { DriverInput } from '../types';
import { nativeIQBridge, openNativeIQ } from './nativeIQ';
import { hidJoystick } from './hidJoystick';
import { mapGamepad } from './gamepad';

export const VEX_VENDOR_ID = 0x2888;

export type VexTransport = 'native' | 'gamepad' | 'hid' | 'serial' | 'unsupported';
export type RawListener = (bytes: Uint8Array, source: VexTransport) => void;

export interface VexConnection {
  transport: VexTransport;
  description: string;
  /** Subscribe to incoming raw bytes. Returns unsubscribe. */
  onRaw(cb: RawListener): () => void;
  /** Recent raw chunks (ring buffer, newest last). */
  debugBuffer: Uint8Array[];
  /** Decoded Gamepad API or HID joystick input, when available. */
  getInput(overrides?: Parameters<typeof mapGamepad>[2]): DriverInput | null;
  disconnect(): Promise<void>;
  readonly prompt?: string;
  readonly calibrated?: boolean;
  capture?(): void;
  error?: string;
}

const MAX_BUFFER = 256;

export function isVexGamepadId(id: string): boolean {
  const s = id.toLowerCase();
  return s.includes('vex') || s.includes('2888');
}

function makeConnection(transport: VexTransport, description: string, error?: string): VexConnection & { push(b: Uint8Array): void } {
  const listeners = new Set<RawListener>();
  const conn = {
    transport, description, error,
    debugBuffer: [] as Uint8Array[],
    push(b: Uint8Array) {
      conn.debugBuffer.push(b);
      if (conn.debugBuffer.length > MAX_BUFFER) conn.debugBuffer.shift();
      listeners.forEach((l) => l(b, transport));
    },
    onRaw(cb: RawListener) {
      listeners.add(cb);
      return () => { listeners.delete(cb); };
    },
    getInput: (_overrides?: Parameters<typeof mapGamepad>[2]): DriverInput | null => null,
    disconnect: async () => {},
  };
  return conn;
}

export async function connectVexController(): Promise<VexConnection> {
  const nav: any = typeof navigator !== 'undefined' ? navigator : undefined;
  if (!nav) return makeConnection('unsupported', 'No navigator', 'Not in a browser');

  // 1. Gamepad API
  const pads: (Gamepad | null)[] = nav.getGamepads ? Array.from(nav.getGamepads()) : [];
  const pad = pads.find((g) => g && isVexGamepadId(g.id));
  if (pad) {
    const idx = pad.index;
    const c = makeConnection('gamepad', pad.id);
    // Axis order for VEX is unverified; assumes standard-like ordering.
    c.getInput = () => {
      const p = nav.getGamepads()[idx];
      return p ? mapGamepad(p) : null;
    };
    return c;
  }

  const bridge = typeof window !== 'undefined' && nativeIQBridge();
  if (bridge) return openNativeIQ(bridge);

  // 2. WebHID
  if (nav.hid?.requestDevice) {
    try {
      const devs: any[] = await nav.hid.requestDevice({ filters: [{ vendorId: VEX_VENDOR_ID }] });
      if (devs.length) {
        const dev = devs[0];
        const c = makeConnection('hid', `${dev.productName ?? 'VEX HID'} (0x${dev.vendorId.toString(16)}:0x${dev.productId.toString(16)})`);
        if (!dev.opened) await dev.open();
        const joystick = hidJoystick(dev.collections ?? []);
        c.getInput = overrides => dev.opened ? joystick.input(overrides) : null;
        const handler = (e: any) => {
          joystick.update(e.reportId, e.data);
          c.push(new Uint8Array(e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength)));
        };
        dev.addEventListener('inputreport', handler);
        c.disconnect = async () => { dev.removeEventListener('inputreport', handler); await dev.close(); };
        return c;
      }
    } catch (err) {
      // fall through to serial (user cancel or no HID interface)
      console.warn('[vex] WebHID failed', err);
    }
  }

  // 3. Web Serial
  if (nav.serial?.requestPort) {
    try {
      const port = await nav.serial.requestPort({ filters: [{ usbVendorId: VEX_VENDOR_ID }] });
      await port.open({ baudRate: 115200 });
      const info = port.getInfo?.() ?? {};
      const c = makeConnection('serial', `VEX serial (vid 0x${(info.usbVendorId ?? 0).toString(16)} pid 0x${(info.usbProductId ?? 0).toString(16)})`);
      const reader = port.readable.getReader();
      let stop = false;
      (async () => {
        try {
          while (!stop) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) c.push(value);
          }
        } catch (e) { console.warn('[vex] serial read ended', e); }
      })();
      c.disconnect = async () => {
        stop = true;
        try { await reader.cancel(); } catch { /* ignore */ }
        try { reader.releaseLock(); } catch { /* ignore */ }
        await port.close();
      };
      return c;
    } catch (err) {
      return makeConnection('unsupported', 'Serial connect failed', String(err));
    }
  }

  return makeConnection('unsupported', 'No supported API',
    'Needs Chrome/Edge (WebHID or Web Serial); Safari/Firefox are unsupported. Use a standard gamepad or keyboard.');
}
