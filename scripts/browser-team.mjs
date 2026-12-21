import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const out=process.env.CVS_ARTIFACTS??'artifacts/team';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:900,height:700}});page.setDefaultTimeout(180000);
await page.addInitScript(()=>localStorage.setItem('cvs.settings.v1',JSON.stringify({graphics:'low',sound:false})));
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const button=name=>page.getByRole('button',{name,exact:true});
const activate=async name=>{await button(name).focus();await page.keyboard.press('Enter');};
const running=()=>page.locator('.cvs-hud[data-phase="running"]').waitFor();
const pos=()=>page.evaluate(()=>window.cvs.runner.robots.map(r=>Array.from(window.cvs.runner.sim.data.xpos.slice(3*r.ctrl.bodies.chassis,3*r.ctrl.bodies.chassis+2))));
async function drive(key,seconds=1){const t=await page.evaluate(()=>window.cvs.runner.elapsed);await page.keyboard.down('Shift');await page.keyboard.down(key);await page.waitForFunction(({t,seconds})=>window.cvs.runner.elapsed>=t+seconds,{t,seconds});await page.keyboard.up(key);await page.keyboard.up('Shift');}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
try{
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5184');await activate('My team');await activate('Create team');
 await page.getByLabel('Team name',{exact:true}).fill('Quasar practice');
 await page.getByLabel('Team robot',{exact:true}).selectOption('flop');await activate('Save team');
 await page.reload();await activate('My team');assert(await page.getByRole('region',{name:'Your practice team'}).getByText('Quasar practice',{exact:true}).isVisible());
 await activate('Practice with team');await running();
 assert.equal(await page.evaluate(()=>window.cvs.runner.setup.practiceTeam),'Quasar practice');
 const origin=(await pos())[0];await drive('w');assert(dist(origin,(await pos())[0])>.05);
 await activate('Retry');await running();assert(dist(origin,(await pos())[0])<.01);
 await page.screenshot({path:`${out}/team-practice.png`});
 await activate('Menu');await activate('My team');await activate('Edit team');await page.getByLabel('Team robot',{exact:true}).selectOption('robohive');
 await page.getByLabel('Team practice start',{exact:true}).selectOption('manual-l3');await activate('Save team');await page.reload();
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('cvs.practiceTeam.v1')).drill),'manual-l3');
 await page.getByRole('radio',{name:'Teamwork',exact:true}).check();
 await page.getByRole('radio',{name:/2 players/}).click();
 const robotChoices=page.getByRole('radio',{name:'Flop (hero bot)',exact:true});
 for(let i=0;i<await robotChoices.count();i++)await robotChoices.nth(i).check();
 await activate('Start match');await running();
 let p=await pos();await drive('w');let q=await pos();assert(dist(p[0],q[0])>.05);assert(dist(p[1],q[1])<.01);
 const t=await page.evaluate(()=>window.cvs.runner.elapsed);await page.waitForFunction(t=>window.cvs.runner.elapsed>=t+.3,t);
 p=await pos();await drive('i');q=await pos();assert(dist(p[1],q[1])>.05);assert(dist(p[0],q[0])<.01);
 assert.equal(await page.evaluate(()=>window.cvs.runner.setup.robots.length),2);
 await page.screenshot({path:`${out}/local-two-player.png`});
 assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({checks:['Create/save/reload team','Practice with saved team, keyboard drive and Retry','Edit/save/reload robot and drill','Local 2P: independent W and I controls in shared field'],errors},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});console.error(await page.locator('body').innerText());throw e;}finally{await browser.close();}
