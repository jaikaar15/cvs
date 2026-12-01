import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const script=readFileSync(new URL('./storage-ops.js',import.meta.url),'utf8');
const nonce='12345678-1234-1234-1234-123456789abc';
const key='cvs.autonomous.v1', marker='cvs.native-storage-qa.v1';
function store(entries=[]) {
 const values=new Map(entries);
 return {values,getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k)};
}
async function run(storage,mode='seed',session=nonce,origin='http://127.0.0.1:5186') {
 const context=vm.createContext({localStorage:storage,location:{origin},mode,nonce:session});
 return JSON.parse(await new vm.Script(`(async()=>{${script}\n})()`).runInContext(context));
}
test('seed retains unrelated settings and inspect is read-only',async()=>{
 const s=store([['cvs.settings.v1','{"sound":false}']]);const seeded=await run(s);assert.equal(seeded.count,3);
 assert.equal(seeded.entries[1].waypoints[0].x,60*.0254);
 const snapshot=[...s.values];const inspection=await run(s,'inspect');assert.deepEqual(inspection.entries,seeded.entries);
 assert.deepEqual([...s.values],snapshot);assert.equal(s.getItem('cvs.settings.v1'),'{"sound":false}');
});
test('seed never replaces existing, empty, corrupt or previously seeded libraries',async()=>{
 for(const raw of ['[]','not json','[{"name":"real plan"}]']) {
  const s=store([[key,raw]]),before=[...s.values];await assert.rejects(run(s),/Refusing to replace/);assert.deepEqual([...s.values],before);
 }
 const s=store();await run(s);const before=[...s.values];await assert.rejects(run(s),/Refusing to replace/);assert.deepEqual([...s.values],before);
});
test('inspection requires the initialized session and withholds foreign contents',async()=>{
 const s=store();await run(s);
 await assert.rejects(run(s,'inspect','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),/does not belong/);
 const entries=JSON.parse(s.getItem(key));entries.push({...entries[0],name:'not a QA plan'});s.setItem(key,JSON.stringify(entries));
 const before=[...s.values];await assert.rejects(run(s,'inspect'),/contents withheld/);assert.deepEqual([...s.values],before);
});
test('inspection permits the four-entry UI workflow and repaired legacy coordinates',async()=>{
 const s=store();await run(s);const entries=JSON.parse(s.getItem(key));
 entries.push({...entries[0],name:'CVS QA after upgrade'});entries[1].waypoints[0].x=0;s.setItem(key,JSON.stringify(entries));
 const report=await run(s,'inspect');assert.equal(report.count,4);assert.equal(report.entries[1].waypoints[0].x,0);
});
test('wrong origin, mode and nonce fail before any storage access',async()=>{
 const s={getItem(){throw Error('Storage accessed')},setItem(){throw Error('Storage accessed')}};
 await assert.rejects(run(s,'seed',nonce,'http://127.0.0.1:5187'),/Unexpected QA origin/);
 await assert.rejects(run(s,'clear'),/Unsupported QA operation/);
 await assert.rejects(run(s,'seed','invalid'),/Missing QA session/);
});
test('failed library write removes only its own marker',async()=>{
 const s=store([['unrelated','keep']]);const set=s.setItem;s.setItem=(k,v)=>{if(k===key)throw Error('quota');set(k,v)};
 await assert.rejects(run(s),/quota/);assert.deepEqual([...s.values],[['unrelated','keep']]);
});
test('production app/build/release sources do not reference the QA target',()=>{
 for(const name of ['App.swift','build.sh','release.py']) {
  const text=readFileSync(new URL(`../${name}`,import.meta.url),'utf8');
  assert.doesNotMatch(text,/StorageHarness|storage-ops|CVSStorageQA|native\/qa|cp\s+-[a-zA-Z]*r[a-zA-Z]*\s+native\b|ditto\s+native\b/);
 }
});

test('report comparison catches missing, changed, cross-account and unrepaired entries',async()=>{
 const {compareReports}=await import('./compare-reports.mjs');
 const s=store();await run(s);
 const metadata={bundleID:'local.cvs.simulator',persistent:true,username:'cvs-qa-test'};
 const before={...await run(s,'inspect'),...metadata};
 const entries=structuredClone(before.entries);entries[1].waypoints[0].x=0;
 entries.push({...entries[0],name:'CVS QA after upgrade'});
 const after={...before,count:4,entries};assert.match(compareReports(before,after),/^PASS:/);
 for(const mutate of [
  r=>{r.entries.pop();r.count=3}, r=>{r.entries[0].outcome='score'},
  r=>{r.username='cvs-qa-other'}, r=>{r.entries[1].waypoints[0].x=60*.0254},
  r=>{r.persistent=false}, r=>{r.mode='seed'},r=>{r.nonce='different'}
 ]) {const bad=structuredClone(after);mutate(bad);assert.throws(()=>compareReports(before,bad));}
});
