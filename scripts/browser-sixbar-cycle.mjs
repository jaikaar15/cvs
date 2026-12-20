import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';import {chromium} from 'playwright';
const out=process.env.CVS_ARTIFACTS??'research/sixbar/evidence/cycle-browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1200,height:800}});page.setDefaultTimeout(120000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));const read=()=>page.evaluate(()=>window.sixbarResearch);
async function keys(codes,seconds){const t=(await read()).time;for(const k of codes)await page.keyboard.down(k);await page.waitForFunction(({t,seconds})=>window.sixbarResearch?.time>=t+seconds,{t,seconds});for(const k of codes)await page.keyboard.up(k);}
async function lift(angle){await page.keyboard.down('q');await page.keyboard.down('r');await page.waitForFunction(angle=>window.sixbarResearch.arm>=angle,angle);await page.keyboard.up('r');await page.keyboard.up('q');await keys(['q'],.3);}
const results=[];
try{
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5190/research/sixbar/');await page.waitForFunction(()=>window.sixbarResearch?.time>.2);
 for(const goal of ['a','b']){
  const side=goal==='a'?1:-1;await page.getByRole('button',{name:`Floor to L4-${goal}`,exact:true}).click();await page.waitForFunction(goal=>window.sixbarResearch?.fixture===`cycle-${goal}`,goal);
  assert.equal((await read()).bagCount,21);await keys([],.2);await page.screenshot({path:`${out}/${goal}-floor-start.png`});
  await keys(['Shift','w','q'],1.4);await keys(['q'],.5);await keys(['Shift','s','q'],.8);
  await lift(.65);await keys(['Shift','s','q'],.4);await keys(['Shift','w','q'],.4);await keys(['q'],.5);
  const carried=await read();assert(carried.bag[2]>.15);assert(carried.touchingRobot);await page.screenshot({path:`${out}/${goal}-carry.png`});
  await lift(1.37);await page.keyboard.down('Shift');await page.keyboard.down('w');await page.keyboard.down('q');await page.waitForFunction(side=>side*window.sixbarResearch.pose[1]<=13.5*.0254,side);await page.keyboard.up('w');await page.keyboard.up('q');await page.keyboard.up('Shift');
  await keys(['q'],.3);await keys(['e'],1);await keys([],.5);await keys(['Shift','s'],1);await keys([],3);
  const scored=await read();assert.equal(scored.score.perBag.research.goal,`L4-${goal}`);assert.equal(scored.score.perBag.research.points,16);assert.equal(scored.touchingRobot,false);
  await page.screenshot({path:`${out}/${goal}-scored.png`});await keys([],3);assert.equal((await read()).score.perBag.research.points,16);
  // A full minute of this physics fixture, without claiming production MatchRunner integration.
  const until=60-(await read()).time;if(until>0)await keys([],until);const held=await read();assert.equal(held.score.perBag.research.goal,`L4-${goal}`);assert(held.time>=60);assert.equal(held.bagCount,21);
  await page.screenshot({path:`${out}/${goal}-60s.png`});results.push({goal,carried,scored,held});console.log(JSON.stringify({goal,points:held.score.perBag.research.points,time:held.time}));
 }
 assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT,browser:browser.version(),results,errors,limits:['Real keyboard through disabled research page; production picker remains unavailable','60-second full-field physics session, not a production MatchRunner match','Generic assumed intake geometry; official source confirms linkage topology only']},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});console.error(await read(),errors);throw e;}finally{await browser.close();}
