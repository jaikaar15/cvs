// Node 24+. Deploy behind HTTPS with a coturn-compatible shared-secret relay.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRoomHandler } from '../online-signaling.ts';

const root = fileURLToPath(new URL('../dist-shared/', import.meta.url));
await stat(resolve(root, 'index.html'));
if (!process.env.CVS_TURN_SECRET || !process.env.CVS_TURN_URLS?.split(',').every(s => /^turns?:\S+$/.test(s.trim()))) {
  throw new Error('Set CVS_TURN_SECRET and CVS_TURN_URLS to the shared secret and URLs for your TURN service.');
}
const rooms = createRoomHandler();
const types = { '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.json': 'application/json' };
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const api = '/api/cvs/rooms';
    if (path === api || path.startsWith(api + '/')) {
      req.url = path.slice(api.length);
      await rooms(req, res);
      return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : path));
    if (!file.startsWith(resolve(root) + sep) || !(await stat(file)).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  } catch (error) { res.writeHead(error.code === 'ENOENT' ? 404 : 400).end(); }
}).listen(Number(process.env.PORT || 5180), process.env.HOST || '0.0.0.0');
