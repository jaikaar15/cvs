import { createHmac, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

type Signal = { type: 'offer' | 'answer'; sdp: string };
type Room = { host: string; guest?: string; offer: Signal; answer?: Signal; expires: number };
const lifetime = 5 * 60_000;

function json(res: ServerResponse, status: number, value: object) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function readSignal(req: IncomingMessage, type: Signal['type']): Promise<Signal> {
  let body = '';
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 48_000) throw new Error('Signaling message is too large.');
  }
  const value = JSON.parse(body);
  if (value?.type !== type || typeof value.sdp !== 'string' || !value.sdp.startsWith('v=0')) {
    throw new Error('Invalid connection details.');
  }
  return { type, sdp: value.sdp };
}

export function createRoomHandler() {
  const rooms = new Map<string, Room>();
  const handler = async (req: IncomingMessage, res: ServerResponse) => {
    const [, code, action] = (req.url ?? '').split('/');
    if (req.method === 'GET' && code === 'ice') {
      const urls = (process.env.CVS_TURN_URLS ?? '').split(',').map(url => url.trim()).filter(Boolean);
      const secret = process.env.CVS_TURN_SECRET;
      if (urls.length && secret) {
        const username = Math.floor(Date.now() / 1000 + 3600) + ':' + randomBytes(12).toString('hex');
        const credential = createHmac('sha1', secret).update(username).digest('base64');
        return json(res, 200, { iceServers: [{ urls, username, credential }] });
      }
      return json(res, 200, { iceServers: [] });
    }
    const now = Date.now();
    for (const [id, room] of rooms) if (room.expires <= now) rooms.delete(id);
    if (req.method === 'POST' && !code) {
      if (rooms.size >= 100) return json(res, 503, { error: 'All room slots are in use.' });
      const offer = await readSignal(req, 'offer');
      let id: string;
      do { id = randomBytes(4).toString('hex').slice(0, 6).toUpperCase(); } while (rooms.has(id));
      const host = randomBytes(16).toString('hex');
      rooms.set(id, { offer, host, expires: now + lifetime });
      return json(res, 201, { code: id, token: host });
    }
    const room = rooms.get(code);
    if (!room) return json(res, 404, { error: 'Room not found or expired.' });
    const token = req.headers.authorization;
    if (req.method === 'DELETE' && !action && (token === room.host || (room.guest && token === room.guest))) {
      if (token === room.host) rooms.delete(code);
      else { delete room.guest; delete room.answer; }
      return json(res, 200, {});
    }
    if (req.method === 'POST' && action === 'join') {
      if (room.guest) return json(res, 409, { error: 'This room already has two players.' });
      room.guest = randomBytes(16).toString('hex');
      return json(res, 200, { offer: room.offer, token: room.guest });
    }
    if (req.method === 'POST' && action === 'answer' && room.guest && token === room.guest) {
      room.answer = await readSignal(req, 'answer');
      return json(res, 200, {});
    }
    if (req.method === 'GET' && action === 'answer' && token === room.host) {
      return json(res, 200, { answer: room.answer });
    }
    return json(res, 403, { error: 'Room access denied.' });
  };
  return handler;
}

export function onlineSignaling(): Plugin {
  const handler = createRoomHandler();
  const mount = (server: { middlewares: { use(path: string, fn: (req: IncomingMessage, res: ServerResponse) => void): unknown } }) => {
    server.middlewares.use('/api/cvs/rooms', (req, res) => {
      void handler(req, res).catch(() => json(res, 400, { error: 'Invalid signaling request.' }));
    });
  };
  return { name: 'cvs-online-signaling', configureServer: mount, configurePreviewServer: mount };
}
