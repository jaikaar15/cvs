// Diagnostic production-UI replay. Telemetry is read-only; no bag/robot/score writes.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const out = process.env.CVS_ARTIFACTS ?? 'artifacts/native-input/replay';
const sourceCommit = process.env.CVS_SOURCE_COMMIT ?? execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
await mkdir(out, { recursive: true });
const browserArgs = JSON.parse(process.env.CVS_BROWSER_ARGS ?? '[]');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? '/usr/bin/chromium', args: ['--no-sandbox', ...browserArgs] });
const cases = JSON.parse(process.env.CVS_CASES ?? '[{"drill":"manual-l3","input":"separate-shift","seconds":1.6},{"drill":"manual-l3","input":"flag-only","seconds":1.6},{"drill":"manual-l3","input":"flag-only","seconds":1.2},{"drill":"stm","input":"separate-shift","seconds":1.6},{"drill":"stm","input":"flag-only","seconds":1.6}]');
const results = [];
for (let index = 0; index < cases.length; index++) {
  const config = cases[index], name = `${index}-${config.drill}-${config.input}-${config.seconds}`;
  const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
  page.setDefaultTimeout(180000);
  await page.addInitScript(() => {
    localStorage.setItem('cvs.settings.v1', JSON.stringify({ graphics: 'low', sound: false }));
    window.qaKeys = [];
    window.qaFrames = [];
    const observeFrame = wall => {
      const r = window.cvs?.runner;
      if (r && window.qaFrames.length < 20000) window.qaFrames.push({ wall, elapsed: r.elapsed,
        physics: r.sim.data.time, phase: r.phase, paused: r.paused, hidden: document.hidden,
        shots: r.robots[0]?.ctrl.shots, stmActive: r.stm.size > 0 });
      requestAnimationFrame(observeFrame);
    };
    requestAnimationFrame(observeFrame);
    for (const type of ['keydown', 'keyup']) addEventListener(type, e => window.qaKeys.push({ type, code: e.code, key: e.key, shiftKey: e.shiftKey, repeat: e.repeat, trusted: e.isTrusted, elapsed: window.cvs?.runner?.elapsed, target: e.target?.tagName }), true);
  });
  const wallStarted = performance.now();
  let phase = 'open-practice';
  const record = { ...config, stages: [], errors: [], waits: [] };
  const waitUntil = async (label, target) => {
    phase = label;
    const wait = { label, targetSimulatedSeconds: target, wallStarted: (performance.now() - wallStarted) / 1000 };
    record.waits.push(wait);
    try { await page.waitForFunction(t => window.cvs.runner.elapsed >= t, target); }
    finally { wait.wallFinished = (performance.now() - wallStarted) / 1000; }
  };
  page.on('pageerror', e => record.errors.push(e.message));
  const snapshot = async label => {
    const state = await page.evaluate(() => {
      const r = window.cvs.runner, ctrl = r.robots[0].ctrl, live = r.live();
      const { mj, model, data } = r.sim;
      const body = mj.mj_name2id(model, mj.mjtObj.mjOBJ_BODY.value, 'bag:red-1');
      return { elapsed: r.elapsed, physicsTime: data.time, phase: r.phase, paused: r.paused, hidden: document.hidden, stmActive: r.stm.size > 0, pose: r.robotPose(), shots: ctrl.shots, state: ctrl.slingshotState, held: ctrl.loadedSlingshot, ready: ctrl.readySlingshot, bagXYZ: Array.from(data.xpos.slice(3 * body, 3 * body + 3)), score: live.score.perBag['red-1'], total: live.score.total, warnings: live.warnings, stm: live.stm?.[0], inputLabel: document.querySelector('.cvs-controller-diagram svg')?.getAttribute('aria-label') };
    });
    record.stages.push({ label, wallSeconds: (performance.now() - wallStarted) / 1000, ...state });
    console.log(name, label, JSON.stringify(state));
    return state;
  };
  try {
    await page.goto(process.env.CVS_URL ?? 'http://127.0.0.1:5192');
    await page.getByRole('radio', { name: /Practice ∞/ }).check();
    await page.getByRole('radio', { name: 'RoboHive', exact: true }).check();
    await page.getByRole('radio', { name: config.drill === 'stm' ? /STM → L3/ : /Manual catapult → L3/ }).check();
    await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    await page.locator('.cvs-hud[data-phase="running"]').waitFor();
    await waitUntil('pre-pickup', config.pre ?? 2);
    const before = await snapshot('before-pickup');
    const cdp = await page.context().newCDPSession(page);
    if (config.input === 'flag-only') await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'KeyW', key: 'W', windowsVirtualKeyCode: 87, modifiers: 8 });
    else { await page.keyboard.down('Shift'); await page.keyboard.down('w'); }
    await waitUntil('pickup-input-observed', before.elapsed + .1);
    await snapshot('input-held');
    if (config.drill === 'stm' && !config.timed) await page.waitForFunction(() => window.cvs.runner.robotPose().x >= 34 * .0254);
    else await waitUntil('pickup-duration', before.elapsed + config.seconds);
    if (config.input === 'flag-only') await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87, modifiers: 0 });
    else { await page.keyboard.up('w'); await page.keyboard.up('Shift'); }
    await snapshot('input-released');
    const stop = await page.evaluate(() => window.cvs.runner.elapsed);
    if (config.waitAfterPickup) await waitUntil('delayed-trigger', stop + config.waitAfterPickup);
    phase = 'ready-or-six-seconds';
    await page.waitForFunction(t => window.cvs.runner.robots[0].ctrl.readySlingshot || window.cvs.runner.elapsed > t + 6, stop);
    const ready = await snapshot('before-fire');
    await page.keyboard.down(config.drill === 'stm' ? 'c' : 'x');
    await waitUntil('trigger-held', ready.elapsed + .08 + 1e-9);
    await page.keyboard.up(config.drill === 'stm' ? 'c' : 'x');
    await waitUntil('shot-settle', ready.elapsed + 9 + 1e-9);
    const settled = await snapshot('settled');
    record.scoredL3 = settled.score?.goal === 'red-L3';
    await page.screenshot({ path: `${out}/${name}.png` });
  } catch (e) {
    record.error = String(e); record.failedPhase = phase;
    try { await snapshot('at-error'); } catch (error) { record.snapshotError = String(error); }
    await page.screenshot({ path: `${out}/${name}-error.png` });
  }
  record.events = await page.evaluate(() => window.qaKeys);
  record.frames = await page.evaluate(() => window.qaFrames);
  record.renderer = await page.evaluate(() => {
    const gl = window.cvs?.renderer?.getContext(), info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unavailable';
  });
  record.wallSeconds = (performance.now() - wallStarted) / 1000;
  results.push(record);
  await writeFile(`${out}/results.json`, JSON.stringify({ sourceCommit, browser: browser.version(), browserArgs, timing: 'simulation time for manual/timed pickup duration and optional waits; default STM advances to x=34in; normal production UI and read-only telemetry', nativeEventDelivery: 'not observed: flag-only is an explicit diagnostic input stream, not a claim about CUA on macOS', results }, null, 2));
  await page.close();
}
await browser.close();
