import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';import {chromium} from 'playwright';
const out=process.env.CVS_ARTIFACTS??'research/sixbar/evidence/browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1200,height:800}});page.setDefaultTimeout(120000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));const read=()=>page.evaluate(()=>window.sixbarResearch);
async function keys(codes,seconds){const t=(await read()).time;for(const k of codes)await page.keyboard.down(k);await page.waitForFunction(({t,seconds})=>window.sixbarResearch?.time>=t+seconds,{t,seconds});for(const k of codes)await page.keyboard.up(k);}
try{
 await page.goto('http://127.0.0.1:5190/research/sixbar/');await page.waitForFunction(()=>window.sixbarResearch?.time>.2);
 await page.screenshot({path:`${out}/stowed.png`});
 await page.getByRole('button',{name:'L4-a approach',exact:true}).click();await page.waitForFunction(()=>window.sixbarResearch?.pose[0]>.3);
 await keys(['q'],.5);await page.keyboard.down('q');await page.keyboard.down('r');await page.waitForFunction(()=>window.sixbarResearch.arm>=1.37);await page.keyboard.up('r');await page.keyboard.up('q');await keys(['q'],.3);
 await page.screenshot({path:`${out}/lifted.png`});
 await page.keyboard.down('Shift');await page.keyboard.down('w');await page.keyboard.down('q');await page.waitForFunction(()=>window.sixbarResearch.pose[1]<=13.5*.0254);await page.keyboard.up('w');await page.keyboard.up('q');await page.keyboard.up('Shift');
 await keys(['q'],.3);await keys(['e'],1);await keys([],.5);await keys(['Shift','s'],.7);await keys([],3);const scored=await read();await page.screenshot({path:`${out}/l4-scored.png`});assert.equal(scored.score.perBag.research.goal,'L4-a');
 await keys([],3);assert.equal((await read()).score.perBag.research.goal,'L4-a');
 await page.getByRole('button',{name:'Restart floor pickup',exact:true}).click();await page.waitForFunction(()=>window.sixbarResearch?.pose[0]<.1);await keys([],.2);await keys(['Shift','w','q'],1);await keys(['q'],.5);await page.screenshot({path:`${out}/floor-contact.png`});await keys(['r','q'],1);await keys(['q'],.5);const pickup=await read();await page.screenshot({path:`${out}/floor-result.png`});
 assert(pickup.bag[2]>.1,'floor bag must actually leave the floor');assert.deepEqual(errors,[]);await writeFile(`${out}/results.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT,browser:browser.version(),scored,pickup,pickupPassed:pickup.bag[2]>.1,errors,limits:['Disabled research harness only; normal app picker unavailable','Assumed design dimensions/end-effector; official six-bar topology only']},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});console.error(await read(),errors);throw e;}finally{await browser.close();}
