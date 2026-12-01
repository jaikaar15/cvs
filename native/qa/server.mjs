// A blank same-origin document for WKWebView storage operations. No app code or network proxy.
import { createServer } from 'node:http';
const nonce = process.argv[2];
if (!/^[0-9a-f-]{36}$/i.test(nonce ?? '')) throw Error('Expected QA nonce');
const path = `/native-storage-qa/${nonce}`;
const html = '<!doctype html><meta charset="utf-8"><title>CVS disposable-account storage QA</title><p>CVS storage QA — local test document</p>';
const server = createServer((req,res)=>{
  if (req.method !== 'GET' || req.headers.host !== '127.0.0.1:5186' || req.url !== path) {
    res.writeHead(404).end();return;
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"}).end(html);
});
server.on('error',e=>{console.error(e.message);process.exit(1);});
server.listen(5186,'127.0.0.1',()=>console.log(`http://127.0.0.1:5186${path}`));
process.stdin.resume();process.stdin.on('end',()=>server.close());
process.on('SIGTERM',()=>server.close());
