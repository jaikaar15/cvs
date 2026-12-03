import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const out = process.env.CVS_ARTIFACTS ?? 'artifacts/native-input/waypoint-replay';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox'] });
const results = [];
try {
  for (const preset of ['L3', 'top']) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
    page.setDefaultTimeout(180000);
    await page.addInitScript(() => localStorage.setItem('cvs.settings.v1', JSON.stringify({ graphics: 'low', sound: false })));
    const row = { preset, errors: [] };
    page.on('pageerror', e => row.errors.push(e.message));
    await page.goto(process.env.CVS_URL ?? 'http://127.0.0.1:5192');
    await page.getByRole('button', { name: 'Strategy & autonomous', exact: true }).click();
    await page.getByRole('button', { name: 'Insert waypoint', exact: true }).click();
    await page.getByRole('combobox', { name: 'Action type', exact: true }).selectOption('arm');
    await page.getByRole('button', { name: 'Add action', exact: true }).click();
    await page.getByRole('combobox', { name: 'Preset', exact: true }).selectOption(preset);
    row.action = await page.getByRole('list', { name: 'Waypoint actions', exact: true }).innerText();
    await page.getByRole('button', { name: 'Test plan', exact: true }).click();
    await page.waitForFunction(() => /^(Complete|Failed|Stopped)/.test(document.querySelector('.auto-telemetry')?.textContent ?? ''));
    row.telemetry = await page.locator('.auto-telemetry').innerText();
    row.result = await page.locator('.auto-result').innerText();
    row.commands = await page.getByRole('list', { name: 'Routine commands', exact: true }).innerText();
    await page.getByRole('button', { name: 'Show 3D field', exact: true }).click();
    await page.locator('canvas[aria-label="3D view of the simulated field"]').waitFor({ state: 'visible' });
    await page.screenshot({ path: `${out}/${preset}.png` });
    results.push(row);
    console.log(JSON.stringify(row));
    await writeFile(`${out}/results.json`, JSON.stringify({ sourceCommit: process.env.CVS_SOURCE_COMMIT, results }, null, 2));
    await page.close();
  }
} finally { await browser.close(); }
