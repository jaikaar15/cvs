import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const artifacts = process.env.CVS_ARTIFACTS ?? 'artifacts/qa';
const url = process.env.CVS_URL ?? 'http://127.0.0.1:5180';
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const choose = (name) => page.getByRole('radio', { name, exact: true }).check();
const shot = (name) => page.screenshot({ path: artifacts + '/' + name + '.png' });
await page.addInitScript(() => {
  if (!localStorage.getItem('cvs.settings.v1'))
    localStorage.setItem('cvs.settings.v1', JSON.stringify({ graphics: 'low', sound: false }));
});
try {
  await page.goto(url);
  await page.waitForSelector('canvas[data-robot="robohive"]');
  const signature = () => page.locator('.cv-model').evaluate((c) => c.toDataURL().length);
  await button('Workshop').click();
  await page.waitForTimeout(320);
  const first = await signature();
  const step = page.getByLabel('Go to step');
  await step.fill('181');
  await step.press('Enter');
  await page.waitForTimeout(320);
  assert((await signature()) > first);
  await button('Focus parts').click();
  await button('Show complete').click();
  await button('Return to step').click();
  await button('Previous instruction').click();
  await button('Next instruction').click();
  await page.reload();
  await button('Workshop').click();
  assert.equal(await step.inputValue(), '181');
  await button('Back to play').click();
  for (const [id, name] of [
    ['xg', 'XG Bot'],
    ['flop', 'Flop (hero bot)'],
    ['robohive', 'RoboHive'],
  ]) {
    await choose(name);
    await page.waitForSelector('canvas[data-robot="' + id + '"]');
  }
  console.log('Workshop, stage persistence and roster passed');
  await choose('Yellow bag → L4');
  await choose('Floor');
  await choose('Blue');
  await button('Start practice').click();
  await page.waitForSelector('.cvs-hud[data-phase=running]');
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await page.waitForFunction(() => document.querySelector('.cvs-hud-practice p')?.textContent.includes('Stop driving'));
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => window.cvs.runner.live().training.cradle);
  await shot('floor-pickup');
  await button('0.5×').click();
  await page.keyboard.press('4');
  await page.waitForFunction(() => window.cvs.runner.robots[0].ctrl.armAngle > 1.5);
  await shot('lift');
  await page.waitForFunction(() => window.cvs.runner.live().training.heightIn > 23);
  await page.waitForTimeout(1400);
  await page.keyboard.press('0');
  await page.waitForFunction(() => window.cvs.runner.live().score.perBag['yellow-1'].goal === 'L4-b');
  await page.waitForFunction(() => window.cvs.runner.robots[0].ctrl.armAngle < 0.03);
  assert.equal(await page.evaluate(() => window.cvs.runner.live().score.perBag['yellow-1'].points), 16);
  console.log('Blue L4 floor intake → cradle → arm → released platform score passed');
  await button('Replay').click();
  const simTime = () => page.evaluate(() => window.cvs.runner.sim.data.time);
  const before = await simTime();
  await button('Pause replay').click();
  await page.getByLabel('Replay time').press('End');
  await page.waitForTimeout(450);
  await shot('trail');
  assert.equal(await simTime(), before);
  await button('Exit replay').click();
  assert.equal(await button('0.5×').getAttribute('aria-pressed'), 'true');
  await button('Change camera').click();
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => window.cvs.rig.mode), 'overview');
  await button('Pause').click();
  await page.getByRole('button', { name: /^Resume/ }).click();
  await button('Menu').click();
  await choose('Skills');
  await choose('Driving Skills');
  await page.getByLabel('Record a Stop Time').check();
  await button('Start Driving Skills run').click();
  await page.waitForSelector('.cvs-hud[data-phase=running]');
  await page.waitForFunction(() => window.cvs.runner.elapsed > 1);
  await page.getByRole('button', { name: /Done – stop now/ }).click();
  await button('Watch replay').click();
  await button('Exit replay').click();
  await button('Menu').click();
  await button('History').click();
  assert.equal(await page.locator('.cv-run').count(), 1);
  const download = page.waitForEvent('download');
  await button('Export CSV').click();
  assert.equal((await download).suggestedFilename(), 'cvs-matches.csv');
  assert.deepEqual(errors, []);
  console.log('Replay leaves physics frozen, camera reset, pause, Skills results, history and CSV passed');
} catch (e) {
  console.log(await page.locator('body').innerText(), errors);
  await shot('workshop-failure');
  throw e;
} finally {
  await browser.close();
}
