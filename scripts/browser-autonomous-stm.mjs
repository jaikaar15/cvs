import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
const out=process.env.CVS_ARTIFACTS??'artifacts/core-final';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??'/usr/bin/chromium',args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1200,height:900}});page.setDefaultTimeout(30000);
await page.addInitScript(()=>localStorage.setItem('cvs.settings.v1',JSON.stringify({graphics:'low',sound:false})));
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const activate=async name=>{await page.getByRole('button',{name,exact:true}).focus();await page.keyboard.press('Enter');};
try {
 await page.goto(process.env.CVS_URL??'http://127.0.0.1:5182');await activate('Strategy & autonomous');await activate('Autonomous Lab');
 await page.getByLabel('Example routine',{exact:true}).selectOption('stm');await activate('Load example');await activate('Run');
 await page.waitForFunction(()=>document.querySelector('.auto-result')?.textContent.includes('Success'),null,{timeout:180000});
 const result=await page.locator('.auto-result').innerText();assert(result.includes('Scored 12 new points'));assert.deepEqual(errors,[]);
 await page.screenshot({path:`${out}/autonomous-stm.png`,fullPage:true});
 await writeFile(`${out}/autonomous-stm.json`,JSON.stringify({sourceCommit:process.env.CVS_SOURCE_COMMIT??null,checks:['Main menu → Autonomous Lab → STM example → Run via keyboard','Physical L3 score: 12 new points'],result,errors},null,2));
} catch(e){await page.screenshot({path:`${out}/autonomous-stm-failure.png`,fullPage:true});console.error(await page.locator('body').innerText());throw e;} finally {await browser.close();}
