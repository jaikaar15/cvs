import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
const out=process.env.CVS_ARTIFACTS??'research/xg/evidence/browser';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1200,height:800}});page.setDefaultTimeout(120000);
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const read=()=>page.evaluate(()=>window.xgResearch);
async function hold(key,seconds){const t=(await read()).time;await page.keyboard.down(key);await page.waitForFunction(({t,seconds})=>window.xgResearch?.time>=t+seconds,{t,seconds});await page.keyboard.up(key);}
try{
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5189/research/xg/');await page.waitForFunction(()=>window.xgResearch?.time>.5);
 assert.match(await page.locator('body').innerText(),/Disabled prototype/);
 await page.screenshot({path:`${out}/stowed.png`});
 await hold('q',1);const closed=await read();assert(closed.claw>.2);
 await page.evaluate(()=>{window.qaApex=0;function sample(){const s=window.xgResearch;if(s)window.qaApex=Math.max(window.qaApex,s.bag[2]);requestAnimationFrame(sample);}requestAnimationFrame(sample);});
 await hold('x',2);const fired=await read();assert.equal(fired.shots,1);assert(fired.arm>1);
 const apex=await page.evaluate(()=>window.qaApex);assert(apex>.4);await page.screenshot({path:`${out}/released.png`});
 await hold('z',3);const rewound=await read();assert(Math.abs(rewound.arm)<.04);
 await page.getByRole('button',{name:'Restart floor pickup',exact:true}).click();await page.waitForFunction(()=>window.xgResearch?.time>.2&&window.xgResearch?.time<1);
 await page.keyboard.down('Shift');await hold('w',.8);await page.keyboard.up('Shift');await hold('q',.8);await hold('r',.4);const pickup=await read();
 await page.screenshot({path:`${out}/floor-pickup.png`});assert(pickup.bag[2]>.07);assert.deepEqual(errors,[]);
 await writeFile(`${out}/results.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT,browser:browser.version(),closed,fired,apex,rewound,pickup,errors,limitations:['Research harness only; not normal production picker or a scored match','Estimated geometry and selector brakes, not measured XG V2','Linux software-rendered Chromium']},null,2));
}catch(e){await page.screenshot({path:`${out}/failure.png`});console.error(await read());throw e;}finally{await browser.close();}
