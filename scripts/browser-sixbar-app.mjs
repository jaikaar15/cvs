import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const out=process.env.CVS_ARTIFACTS??'artifacts/sixbar-app/browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:900,height:700}});page.setDefaultTimeout(180000);
// Graphics only. No saved setup, team, plan, routine, robot pose, bag or match state is seeded.
await page.addInitScript(()=>localStorage.setItem('cvs.settings.v1',JSON.stringify({graphics:'low',sound:false,camera:'overview'})));
const retreatIn=Number(process.env.CVS_RETREAT_IN??22);assert(Number.isFinite(retreatIn));
const errors=[],results=[];page.on('pageerror',e=>errors.push(e.message));
// Keep independent control checks runnable even when a complete-match route fails.
// This never turns a partial run into a passing both-side match result.
const controlsOnly=process.env.CVS_CONTROLS_ONLY==='1';
const checkpoint=async(status,extra={})=>writeFile(`${out}/results.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT,browser:browser.version(),route:{retreatIn},scope:controlsOnly?'controls-only':'both-side-matches-and-controls',status,results,errors,...extra},null,2));
const button=name=>page.getByRole('button',{name,exact:true});
const running=()=>page.locator('.cvs-hud[data-phase="running"]').waitFor();
// Keep precision held until the motion key is released. Releasing Shift first can
// create a full-power render frame between asynchronous keyboard events.
async function release(codes){for(const k of codes.filter(k=>k!=='Shift'))await page.keyboard.up(k);if(codes.includes('Shift'))await page.keyboard.up('Shift');}
const read=()=>page.evaluate(()=>{
 const r=window.cvs.runner,d=r.sim.data;
 return {setup:r.setup,phase:r.phase,elapsed:r.elapsed,paused:r.paused,pose:r.robotPose(),arm:r.robots[0].ctrl.armAngle,
  score:r.live().score,warnings:Array.from(r.warnings.values()),spawnBags:r.bags,bagPositions:r.bags.map((b,i)=>({id:b.id,pos:Array.from(d.xpos.slice(3*r.sim.bagBodyIds[i][0],3*r.sim.bagBodyIds[i][0]+3))})),
  touching:r.referee.snapshot().filter(b=>b.touchingRobot).map(b=>b.id)};
});
async function keys(codes,seconds){const t=(await read()).elapsed;for(const k of codes)await page.keyboard.down(k);await page.waitForFunction(({t,seconds})=>window.cvs.runner.elapsed>=t+seconds||window.cvs.runner.phase==='ended',{t,seconds});await release(codes);assert((await read()).elapsed>=t+seconds,'Match ended before the requested maneuver completed');}
async function until(codes,kind,target,side=1,bagId){
 console.log('until',kind,target,side, (await read()).elapsed);
 for(const k of codes)await page.keyboard.down(k);
 await page.waitForFunction(({kind,target,side,bagId})=>{const r=window.cvs.runner,p=r.robotPose();if(kind==='pickup'){const i=r.bags.findIndex(b=>b.id===bagId);return side*(p.y-r.sim.data.xpos[3*r.sim.bagBodyIds[i][0]+1])<=target;}return kind==='arm'?r.robots[0].ctrl.armAngle>=target:kind==='x'?side*p.x>=target:kind==='forward'?side*p.y<=target:side*p.y>=target;},{kind,target,side,bagId});
 await release(codes);
}
async function turn(deg,holding=false){
 console.log('turn',deg,(await read()).elapsed);
 const target=deg*Math.PI/180,wrap=x=>Math.atan2(Math.sin(x),Math.cos(x));
 const sign=Math.sign(wrap(target-(await read()).pose.heading));const codes=['Shift',sign>0?'a':'d',...(holding?['q']:[])];
 for(const k of codes)await page.keyboard.down(k);
 await page.waitForFunction(({target,sign})=>{const e=target-window.cvs.runner.robotPose().heading;return sign*Math.atan2(Math.sin(e),Math.cos(e))<=.015;},{target,sign});
 await release(codes);await keys(holding?['q']:[],.2);
}
try{
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5191');
 for(const side of controlsOnly?[]:[1,-1]){
  const goal=side===1?'a':'b',target=side===1?'skills-yellow-4':'yellow-1';
  await page.getByRole('radio',{name:side===1?/Driving Skills/:/^Teamwork.*Solo|^Teamwork.*1 robot|Solo/}).click();
  await page.getByRole('radio',{name:/Six-bar L4 \(prototype\)/}).check();
  assert(await page.getByText(/Generic six-bar with estimated dimensions/).isVisible());
  await page.getByRole('radio',{name:/^Manual/}).check();
  await button(side===1?'Start Driving Skills run':'Start match').click();await running();
  const initial=await read();assert.equal(initial.setup.robots[0].robot,'sixbar');assert.equal(initial.spawnBags.length,side===1?29:38);
  const targetStart=initial.spawnBags.find(b=>b.id===target);assert.equal(targetStart.x,side*6*.0254);assert.equal(targetStart.y,side*6*.0254);
  assert(Math.abs(initial.pose.x)<.01);assert(Math.abs(initial.pose.y-side*26*.0254)<.015);
  console.log('normal start',goal,initial.elapsed);await page.screenshot({path:`${out}/${goal}-normal-start.png`});
  await keys(['e'],1);await keys([],.5);await until(['Shift','w'],'forward',20*.0254,side);await keys([],.2);
  await turn(side===1?0:180);await until(['Shift','w'],'x',12*.0254,side);await keys([],.2);
  await turn(-side*90,true);await until(['Shift','w','q'],'pickup',10.5*.0254,side,target);await keys(['q'],.5);
  await until(['Shift','s','q'],'back',retreatIn*.0254,side);await until(['r','q'],'arm',.65);await keys(['q'],.3);
  const carried=await read();assert(carried.bagPositions.find(b=>b.id===target).pos[2]>.15);assert(carried.touching.includes(target));
  await page.screenshot({path:`${out}/${goal}-field-bag-carried.png`});
  await turn(side===1?0:180,true);await until(['Shift','w','q'],'x',18*.0254,side);await keys(['q'],.2);
  await turn(-side*90,true);await until(['r','q'],'arm',1.37);await keys(['q'],.3);
  await until(['Shift','w','q'],'forward',13.2*.0254,side);await keys(['q'],.3);
  await keys(['e'],1);await keys([],.5);await keys(['Shift','s'],1);await keys([],3);
  const scored=await read();assert.equal(scored.score.perBag[target].goal,`L4-${goal}`);assert.equal(scored.score.perBag[target].points,16);assert(!scored.touching.includes(target));
  await page.screenshot({path:`${out}/${goal}-scored.png`});
  await page.getByRole('dialog',{name:'Match results',exact:true}).waitFor();const ended=await read();
  assert.equal(ended.phase,'ended');assert(ended.elapsed>=60);assert.equal(ended.score.perBag[target].points,16);assert.deepEqual(ended.warnings,[],'A clean normal route must finish without rule warnings');
  await page.screenshot({path:`${out}/${goal}-complete-match.png`});
  await button(side===1?'Run again':'Retry').click();await running();const reset=await read();
  assert.equal(reset.score.perBag[target].points,0);assert(Math.abs(reset.pose.x)<.01);assert(Math.abs(reset.pose.y-side*26*.0254)<.015);
  results.push({goal,target,initial,carried,scored,ended,reset});console.log(JSON.stringify({goal,target,points:ended.score.perBag[target].points,elapsed:ended.elapsed,warnings:ended.warnings,reset:reset.score.perBag[target].points}));
  await checkpoint('in-progress');
  await button('Menu').click();
 }
 await button('Create team').click();await page.getByLabel('Team name',{exact:true}).fill('Six-bar practice');await page.getByLabel('Team robot',{exact:true}).selectOption('sixbar');await button('Save team').click();
 await page.reload();await button('Edit team').click();await page.getByLabel('Team name',{exact:true}).fill('Discard this edit');await button('Cancel team edit').click();assert(await page.getByText('Six-bar practice',{exact:true}).isVisible());
 await button('Practice with team').click();await running();const origin=(await read()).pose;
 await keys(['Shift','w'],.7);await button('Retry').click();await running();assert(Math.hypot((await read()).pose.x-origin.x,(await read()).pose.y-origin.y)<.01);
 await page.keyboard.press('4');await until([],'arm',.4);await keys(['f'],.5);const cancelled=(await read()).arm;await keys([],.5);assert(Math.abs((await read()).arm-cancelled)<.05);assert((await read()).arm<1.2);
 await page.keyboard.press('Escape');const paused=await read();assert(paused.paused);await page.waitForTimeout(300);assert.equal((await read()).elapsed,paused.elapsed);await page.keyboard.press('Escape');await page.waitForFunction(()=>!window.cvs.runner.paused);
 await page.screenshot({path:`${out}/team-controls.png`});await button('Menu').click();
 await page.getByRole('radio',{name:/Autonomous Coding Skills/}).click();await page.getByRole('radio',{name:/Six-bar L4 \(prototype\)/}).check();await button('Start Autonomous Coding Skills run').click();
 assert.equal(await page.getByLabel('Robot',{exact:true}).inputValue(),'sixbar');assert(await page.getByText('Slingshot commands are unavailable on Six-bar L4 (prototype).',{exact:true}).isVisible());await page.getByText('Edit code',{exact:true}).click();await page.getByLabel('Routine code',{exact:true}).fill('set_speed(0.3)\ndrive_for(4)\nwait(20)');await button('Apply code').click();await button('Run').click();
 await page.waitForFunction(()=>/Skills · 5[0-8]\.\d s left/.test(document.querySelector('.auto-telemetry')?.textContent??''));await button('Pause').click();await button('Resume').click();await button('Stop').click();
 await page.waitForFunction(()=>document.querySelector('.auto-result')?.textContent.includes('Skills result'));await page.screenshot({path:`${out}/autonomous-stop.png`});
 assert.deepEqual(errors,[]);await checkpoint('passed',{checks:[...(!controlsOnly?['Normal unseeded match layouts, real field bags and real keyboard only','Both goals retain score through full match and reset on results Retry']:[]),'Team save/reload, cancel edit, Practice and Retry','Lift preset cancelled by manual input; pause freezes match','Normal Coding Skills six-bar entry, run/pause/resume/stop']});
}catch(e){await page.screenshot({path:`${out}/failure.png`});const state=await read().catch(()=>null);await checkpoint('failed',{error:String(e),state});console.error(await page.locator('body').innerText());console.error(state);throw e;}finally{await browser.close();}
