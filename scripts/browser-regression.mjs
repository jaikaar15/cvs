import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const baseURL = process.env.CVS_URL ?? 'http://127.0.0.1:5180';
const output = process.env.CVS_ARTIFACTS ?? 'artifacts/qa';
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/chromium'), headless: process.env.CVS_HEADED !== '1', args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1050 } });
page.setDefaultTimeout(30000);
await page.addInitScript(() => localStorage.setItem('cvs.settings.v1', JSON.stringify({ graphics: 'low', sound: false })));
console.log('Browser launched');
const errors = [], checks = [];
page.on('pageerror', e => errors.push(e.message));
const button = name => page.getByRole('button', { name, exact: true });
async function keyClick(name) { console.log('Activate:', name); await button(name).focus(); await page.keyboard.press('Enter'); }
async function type(label, value) {
  console.log('Type:', label, value);
  await page.getByLabel(label, { exact: true }).focus();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(value);
  await page.keyboard.press('Tab');
}
async function library() { return page.evaluate(() => JSON.parse(localStorage.getItem('cvs.autonomous.v1'))); }
async function load(name) { await page.getByLabel('Local library', { exact: true }).selectOption(`plan/${name}`); await keyClick('Load'); }
try {
  await page.goto(baseURL);
  await button('Strategy & autonomous').waitFor();
  const IN = 0.0254;
  const plan = { version: 1, kind: 'plan', name: 'Valid original', robot: 'robohive', scenario: 'basic', outcome: 'motion', waypoints: [{ x: 0, y: 20 * IN, actions: [] }] };
  const legacy = { ...plan, name: 'Legacy outside', waypoints: [{ x: 60 * IN, y: 20 * IN, actions: [] }] };
  const routine = { version: 1, kind: 'routine', name: 'Valid routine', robot: 'robohive', scenario: 'basic', outcome: 'motion', commands: [{ kind: 'wait', seconds: 0.1 }] };
  await page.evaluate(items => localStorage.setItem('cvs.autonomous.v1', JSON.stringify(items)), [plan, legacy, routine]);
  await page.reload();
  await keyClick('Strategy & autonomous');
  await load('Valid original');
  await type('Name', 'Another valid plan');
  await keyClick('Save');
  assert.equal((await library()).length, 4);
  assert.deepEqual((await library()).map(p => p.name).sort(), ['Another valid plan', 'Legacy outside', 'Valid original', 'Valid routine']);
  await page.reload();
  await keyClick('Strategy & autonomous');
  assert.equal(await page.getByLabel('Local library', { exact: true }).locator('option').count(), 5);
  await load('Legacy outside');
  assert(await button('Generate routine').isDisabled());
  assert(await button('Test plan').isDisabled());
  await page.screenshot({ path: `${output}/legacy-blocked.png`, fullPage: true });
  checks.push('All four saved entries survive save and second reload; legacy remains editable and Generate/Test disabled.');
  await page.getByRole('button', { name: /Waypoint 1 ·/ }).click();
  await type('X (in)', '0');
  await keyClick('Save');
  assert.equal((await library()).length, 4);
  assert(!(await button('Generate routine').isDisabled()));
  await keyClick('Generate routine');
  assert.equal(await page.locator('h1').innerText(), 'Autonomous Lab');
  await keyClick('Strategy Board');
  await keyClick('Test plan');
  await page.waitForFunction(() => /Success/.test(document.querySelector('.auto-result')?.textContent ?? ''), null, { timeout: 120000 });
  await page.screenshot({ path: `${output}/legacy-repaired-run.png`, fullPage: true });
  checks.push(`Repaired legacy plan generated and ran: ${await page.locator('.auto-result').innerText()}`);
  await keyClick('Strategy Board');
  await page.getByRole('button', { name: /Waypoint 1 ·/ }).click();
  await type('X (in)', '48.1');
  assert(await button('Generate routine').isDisabled());
  assert(await button('Test plan').isDisabled());
  await type('X (in)', '0');
  await type('Y (in)', '-36.1');
  assert(await button('Test plan').isDisabled());
  await type('Y (in)', '0');
  checks.push('Real keyboard entry of X 48.1 and Y -36.1 disables Generate/Test; corrections re-enable them.');
  const canvas = page.getByLabel('Top-down field with bag positions, intended route and actual path', { exact: true });
  await canvas.scrollIntoViewIfNeeded();
  const rect = await canvas.boundingBox();
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x - 60, rect.y - 30, { steps: 8 });
  await page.mouse.up();
  assert.equal(Number(await page.getByLabel('X (in)', { exact: true }).inputValue()), -48);
  assert.equal(Number(await page.getByLabel('Y (in)', { exact: true }).inputValue()), 36);
  checks.push('Pointer capture drag outside the canvas clamps to (-48, 36).');
  await page.getByLabel('Import JSON', { exact: true }).setInputFiles({ name: 'outside.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) });
  await page.waitForFunction(() => /Import failed.*Waypoint 1/.test(document.querySelector('.auto-notice')?.textContent ?? ''));
  assert.equal((await library()).length, 4);
  checks.push('Off-field JSON import rejected with a waypoint-specific message; all four saved entries retained.');
  assert.deepEqual(errors, []);
  await writeFile(`${output}/browser-results.json`, JSON.stringify({ baseURL, browser: await browser.version(), checks, errors }, null, 2));
  console.log(checks.join('\n'));
} catch (error) {
  await page.screenshot({ path: `${output}/browser-failure.png`, fullPage: true });
  console.error(await page.locator('body').innerText());
  throw error;
} finally { await browser.close(); }
