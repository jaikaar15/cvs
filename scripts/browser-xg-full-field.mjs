import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const out=process.env.CVS_ARTIFACTS??'research/xg/evidence/full-field/browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1200,height:800}});page.setDefaultTimeout(120000);
const errors=[],trials=[];page.on('pageerror',e=>errors.push(e.message));
const read=()=>page.evaluate(()=>window.xgResearch);
async function hold(key,seconds){const t=(await read()).time;if(key)await page.keyboard.down(key);await page.waitForFunction(({t,seconds})=>window.xgResearch?.time>=t+seconds,{t,seconds});if(key)await page.keyboard.up(key);}
try{
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5189/research/xg/');await page.waitForFunction(()=>window.xgResearch?.time>.2);
 assert.match(await page.locator('body').innerText(),/Disabled prototype/);
 for(const goal of ['L4-a','L4-b']){
  await page.getByRole('button',{name:`Full field ${goal}`,exact:true}).click();await page.waitForFunction(goal=>window.xgResearch?.goal===goal&&window.xgResearch.time>.5,goal);
  const start=await read();assert.equal(start.bagCount,21);assert.match(start.fixture,/20 original field bags/);
  await page.screenshot({path:`${out}/${goal}-start.png`});await hold('q',.8);await hold('x',1.5);await hold('',3);const end=await read();
  assert.equal(end.shots,1);assert(end.arm>1);assert(end.bag.every(Number.isFinite));
  await page.screenshot({path:`${out}/${goal}-settled.png`});trials.push({goal,start,end});console.log(JSON.stringify({goal,points:end.score.points,apex:end.apex,contacts:end.goalContacts}));
 }
 assert.deepEqual(errors,[]);
 await writeFile(`${out}/results.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT,browser:browser.version(),smokeChecks:'passed',l4Placements:trials.filter(t=>t.end.score.points===16).length,trials,errors,limits:['Disabled research fixture, not normal picker or MatchRunner entry','Non-match launch poses with original 20 field bags plus a research preload','Geometry and selector remain assumptions; no fidelity or release acceptance']},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});console.error(await read());throw e;}finally{await browser.close();}
