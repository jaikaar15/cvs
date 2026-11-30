import dgram from 'node:dgram';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { ViteDevServer } from 'vite';

const group = '239.255.67.86';
const port = 41867;
type Listing = { id: string; name: string; address: string; port: number; seen: number };
type Room = { id: string; owner: string; offer: string; answer?: string; expires: number };
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function body(req: IncomingMessage) {
  let value = '';
  for await (const chunk of req) {
    value += chunk;
    if (value.length > 64000) throw Error('Pairing message too large.');
  }
  return JSON.parse(value || '{}');
}

export function configureLan(server: ViteDevServer) {
  const nearby = new Map<string, Listing>();
  let room: Room | undefined;
  let udp: dgram.Socket | undefined;
  let service: ReturnType<typeof createServer> | undefined;
  let starting: Promise<void> | undefined;
  let announcements: ReturnType<typeof setInterval> | undefined;
  function stop() {
    clearInterval(announcements);
    udp?.close();
    service?.close();
    udp = undefined;
    service = undefined;
    starting = undefined;
    nearby.clear();
    room = undefined;
  }
  function announce() {
    if (!room || room.answer || room.expires < Date.now()) return;
    const address = service?.address();
    if (!address || typeof address === 'string') return;
    const msg = { cvs: 1, id: room.id, name: hostname().slice(0, 64), port: address.port };
    udp?.send(JSON.stringify(msg), port, group);
  }
  async function start() {
    udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    udp.on('message', (buf, from) => {
      if (buf.length > 512) return;
      try {
        const m = JSON.parse(buf.toString());
        if (m.cvs !== 1 || typeof m.id !== 'string' || !/^[a-f0-9-]{36}$/.test(m.id) ||
          typeof m.name !== 'string' || !Number.isInteger(m.port) || m.port < 1024 || m.port > 65535) return;
        for (const [id, item] of nearby) if (Date.now() - item.seen > 4000) nearby.delete(id);
        if (nearby.size < 256 || nearby.has(m.id)) nearby.set(m.id, { id: m.id, name: m.name.slice(0,64), address: from.address, port: m.port, seen: Date.now() });
      } catch { /* Other multicast traffic. */ }
    });
    udp.bind(port);
    await once(udp, 'listening');
    udp.addMembership(group);
    udp.setMulticastTTL(1);
    service = createServer(async (req, res) => {
      try {
        const current = room;
        if (!current || current.expires < Date.now() || req.url !== '/cvs-lan/' + current.id || current.answer)
          return json(res, 404, { error: 'This match is no longer available.' });
        if (req.method === 'GET') return json(res, 200, { offer: current.offer });
        if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json') return json(res, 400, {});
        const { answer } = await body(req);
        if (room !== current || current.answer || typeof answer !== 'string' || !answer.startsWith('CVS-LAN-1-answer-')) return json(res, 409, { error: 'Match unavailable.' });
        current.answer = answer;
        json(res, 200, {});
      } catch { json(res, 400, { error: 'Invalid reply.' }); }
    });
    service.listen(0, '0.0.0.0');
    await once(service, 'listening');
    announcements = setInterval(announce, 800);
  }
  server.httpServer?.once('close', stop);
  server.middlewares.use('/api/cvs/lan', async (req, res) => {
    try {
      if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') ||
          req.method !== 'POST' || req.headers['content-type'] !== 'application/json' ||
          (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host)) return json(res, 403, {});
      starting ??= start().catch(error => { stop(); throw error; });
      await starting;
      const data = await body(req);
      if (req.url === '/list') return json(res, 200, [...nearby.values()].filter(r => r.seen > Date.now()-4000).map(({id,name}) => ({id,name})));
      if (req.url === '/host' && typeof data.offer === 'string' && data.offer.startsWith('CVS-LAN-1-offer-')) {
        if (room && room.expires > Date.now()) return json(res, 409, { error: 'This computer is already hosting.' });
        room = { offer: data.offer, id: randomUUID(), owner: randomUUID(), expires: Date.now()+15000 };
        announce();
        return json(res, 200, {owner: room.owner});
      }
      if (room && data.owner === room.owner) {
        if (req.url === '/poll') { room.expires = Date.now()+15000; return json(res, 200, {answer: room.answer}); }
        if (req.url === '/close') { room = undefined; return json(res, 200, {}); }
      }
      const item = nearby.get(data.id);
      if (item && (req.url === '/offer' || req.url === '/answer')) {
        const post = req.url === '/answer';
        const response = await fetch('http://'+item.address+':'+item.port+'/cvs-lan/'+item.id, {
          method: post ? 'POST':'GET', redirect: 'error', signal: AbortSignal.timeout(4500),
          headers: {'Content-Type':'application/json'}, body: post ? JSON.stringify({answer:data.answer}) : undefined
        });
        return json(res, response.status, await response.json());
      }
      json(res, 404, {error:'Room unavailable. Open Join and try again.'});
    } catch { json(res, 503, {error:'LAN discovery unavailable. Check local network access and your firewall.'}); }
  });
}
