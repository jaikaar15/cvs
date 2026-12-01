// Compares two explicit QA reports; never reads or writes an app data store.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
export function compareReports(before, after) {
  const check=(ok,message)=>{if(!ok)throw Error(message)};
  for(const report of [before,after]) {
    check(report.bundleID==='local.cvs.simulator' && report.persistent===true && report.origin==='http://127.0.0.1:5186','Expected the normal persistent CVS origin');
    check(/^cvs-qa-[a-z0-9-]+$/.test(report.username ?? ''),'Expected a disposable QA account');
    check(report.mode==='inspect','Use a separate inspect launch for each report');
    check(Array.isArray(report.entries),'Missing report entries');
  }
  check(before.nonce && before.nonce===after.nonce && before.username===after.username,'Reports must belong to the same initialized session');
  check(before.count===3 && before.entries.length===3 && after.count===4 && after.entries.length===4,'Expected three initial and four surviving entries');
  const names=['CVS QA original','CVS QA legacy','CVS QA routine','CVS QA after upgrade'];
  check(isDeepStrictEqual([...after.entries.map(e=>e.name)].sort(), [...names].sort()),'Expected all four distinct QA entries');
  for(const name of [names[0],names[2]]) {
    check(isDeepStrictEqual(before.entries.find(e=>e.name===name),after.entries.find(e=>e.name===name)),`${name} changed during upgrade`);
  }
  const legacy=after.entries.find(e=>e.name===names[1]);
  check(before.entries.find(e=>e.name===names[1])?.waypoints?.[0]?.x===60*.0254,'Expected the seeded invalid legacy point');
  check(legacy.kind==='plan' && legacy.waypoints?.length>0 && legacy.waypoints.every(p=>Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x)<=48*.0254 && Math.abs(p.y)<=36*.0254),'Legacy plan is still out of the basic field');
  return 'PASS: all four entries survive, original plan/routine unchanged, legacy points repaired. UI Generate/Test and actual Sparkle installation require separate evidence.';
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  try {
    if(process.argv.length!==4)throw Error('Usage: node native/qa/compare-reports.mjs INITIAL_INSPECT.json FINAL_INSPECT.json');
    console.log(compareReports(...process.argv.slice(2).map(p=>JSON.parse(readFileSync(p,'utf8')))));
  }catch(error){console.error(`FAIL: ${error.message}`);process.exitCode=1;}
}
