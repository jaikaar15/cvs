import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {createServer} from 'node:net';
const nonce='12345678-1234-1234-1234-123456789abc';
const spawnServer=()=>spawn(process.execPath,[new URL('./server.mjs',import.meta.url).pathname,nonce],{stdio:['pipe','pipe','pipe']});
test('QA server owns only a blank nonce path at the canonical loopback origin',{timeout:10000},async()=>{
 const child=spawnServer();let errors='';child.stderr.on('data',b=>errors+=b);
 try {
  const lines=createInterface({input:child.stdout});const exit=once(child,'exit').then(([code])=>{throw Error(`Server exited ${code}: ${errors}`)});
  const [url]=await Promise.race([once(lines,'line'),exit]);assert.equal(url,`http://127.0.0.1:5186/native-storage-qa/${nonce}`);
  const response=await fetch(url);assert.equal(response.status,200);assert.match(await response.text(),/CVS storage QA/);
  assert.equal((await fetch('http://127.0.0.1:5186/')).status,404);
  assert.equal((await fetch(url,{method:'POST'})).status,404);
  const exited=once(child,'exit');child.stdin.end();assert.deepEqual(await exited,[0,null]);
  lines.close();
 } finally {if(child.exitCode===null)child.kill();}
});
test('QA server refuses a port already owned by another process',{timeout:10000},async()=>{
 const blocker=createServer();blocker.listen(5186,'127.0.0.1');await once(blocker,'listening');
 try {const child=spawnServer();let error='';child.stderr.on('data',b=>error+=b);assert.equal((await once(child,'exit'))[0],1);assert.match(error,/EADDRINUSE/);}
 finally {blocker.close();await once(blocker,'close');}
});
