// The Mac app runs one loopback server. Its parent holds stdin open for its lifetime.
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { configureLan } from './lan-discovery.ts';
import { createRoomHandler } from './online-signaling.ts';

const resources = dirname(fileURLToPath(import.meta.url));
const root = resolve(resources, 'site');
const tracer = spawn(resolve(resources, '../MacOS/Tracer'), [resolve(resources, 'FieldLight.metal')], {stdio:['pipe','pipe','inherit']});
const replies = createInterface({input:tracer.stdout})[Symbol.asyncIterator]();
let hardware = (await replies.next()).value?.startsWith('READY ') ?? false;
let busy = false;
let frames = 0;
const rooms = createRoomHandler();
const routes = new Map();
const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.woff2':'font/woff2','.webp':'image/webp','.glb':'model/gltf-binary','.json':'application/json'};
const server = createServer(async (req,res) => {
  try {
    const host = '127.0.0.1:'+server.address().port;
    if (req.headers.host !== host || (req.headers.origin && req.headers.origin !== 'http://'+host)) { res.writeHead(403).end(); return; }
    const path = decodeURIComponent(new URL(req.url,'http://'+host).pathname);
    if (path === '/api/native/status') {
      res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({hardware,frames})); return;
    }
    if (path === '/api/native/field') {
      if (req.method !== 'POST' || req.headers['content-type'] !== 'application/octet-stream' || !hardware || busy) {res.writeHead(409).end();return;}
      busy = true;
      try {
        const parts=[]; let count=0;
        for await(const chunk of req) { count+=chunk.length; if(count>16*1024*1024) throw Error('Frame too large'); parts.push(chunk); }
        const data=Buffer.concat(parts);
        const fixed=Number(req.headers['x-static-bytes']), size=req.headers['x-field-size'];
        if (!Number.isInteger(fixed)||fixed<0||fixed>data.length||fixed%36||data.length%36||!/^\d+(\.\d+)? \d+(\.\d+)?$/.test(size)) throw Error('Invalid frame');
        tracer.stdin.write(size+' '+data.subarray(0,fixed).toString('base64')+' '+data.subarray(fixed).toString('base64')+'\n');
        const {value,done}=await replies.next();
        if(done || value.startsWith('ERROR')) throw Error(value ?? 'Tracer exited');
        const map=Buffer.from(value,'base64'); if(map.length!==384*288) throw Error('Invalid lighting response');
        frames++;
        res.writeHead(200,{'Content-Type':'application/octet-stream','Cache-Control':'no-store'}).end(map);
      } finally {busy=false;}
      return;
    }
    for (const [prefix,handler] of routes) if(path===prefix || path.startsWith(prefix+'/')) {
      req.url=path.slice(prefix.length); await handler(req,res); return;
    }
    if (req.method!=='GET' && req.method!=='HEAD') {res.writeHead(405).end();return;}
    const file=resolve(root,'.'+(path==='/'?'/index.html':path));
    if(!file.startsWith(root+sep)||!(await stat(file)).isFile()){res.writeHead(404).end();return;}
    if (extname(file) === '.mp4') {
      const {size} = await stat(file);
      const headers = {'Content-Type':'video/mp4','Accept-Ranges':'bytes'};
      let start = 0, end = size - 1;
      if (req.headers.range) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        if (match && (match[1] || match[2])) {
          start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
          end = match[1] && match[2] ? Math.min(end, Number(match[2])) : end;
        } else start = size;
        if (start >= size || start > end) { res.writeHead(416,{'Content-Range':'bytes */'+size}).end(); return; }
        headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      }
      res.writeHead(req.headers.range ? 206 : 200, {...headers,'Content-Length':end-start+1});
      if(req.method === 'HEAD') res.end();
      else createReadStream(file,{start,end}).on('error',()=>res.destroy()).pipe(res);
      return;
    }
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp'});
    if(req.method==='HEAD'){res.end();return;}
    if(path==='/'||path==='/index.html'){
      res.end((await readFile(file,'utf8')).replace('<html ',hardware?'<html data-metal="ready" ':'<html ')); return;
    }
    createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  } catch(error){console.error(error.message);if(!res.headersSent)res.writeHead(error.code==='ENOENT'?404:400);res.end();}
});
routes.set('/api/cvs/rooms',rooms);
configureLan({httpServer:server,middlewares:{use:(path,handler)=>routes.set(path,handler)}});
tracer.stdin.on('error',()=>{hardware=false});
tracer.on('exit',()=>{hardware=false});
process.stdin.resume();process.stdin.on('end',()=>{tracer.kill();process.exit()});
process.on('SIGTERM',()=>{tracer.kill();process.exit()});
// Stable origin preserves settings and Skills records between launches.
server.listen(process.argv.includes('--preview') ? 5196 : 5186,'127.0.0.1');await once(server,'listening');
console.log('http://127.0.0.1:'+server.address().port+'/');
