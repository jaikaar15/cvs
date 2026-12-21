// Test the actual Web Audio graph while driving, without using the speakers.
// Run against a local dev server or vite preview with CVS_URL.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1120, height: 760 } });
page.setDefaultTimeout(90000);
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
await page.addInitScript(() => {
  localStorage.setItem('cvs.settings.v1', JSON.stringify({ graphics: 'low', resumeCountdown: false, sound: true }));
  const connect = AudioNode.prototype.connect;
  const start = AudioBufferSourceNode.prototype.start;
  window.started = [];
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.started.push({ time: this.context.currentTime, loop: this.loop, duration: this.buffer.duration });
    return start.apply(this, args);
  };
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (destination instanceof AudioDestinationNode) {
      const meter = this.context.createAnalyser();
      meter.fftSize = 4096;
      connect.call(this, meter);
      window.peak = () => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        let peak = 0;
        for (const value of data) peak = Math.max(peak, Math.abs(value));
        return peak;
      };
    }
    return connect.call(this, destination, ...rest);
  };
});
const checkSilent = async () => {
  await page.waitForTimeout(1000);
  const peak = await page.evaluate(() => window.peak());
  assert.ok(peak < 0.0002, 'Residual output ' + peak);
};
const audible = async () => page.waitForFunction(() => window.peak?.() > 0.003, null, { timeout: 5000 });
try {
  await page.goto(process.env.CVS_URL ?? 'http://127.0.0.1:5180');
  await button('Settings').click();
  await button('Test score').click();
  await audible();
  await page.getByRole('slider', { name: 'Robot volume' }).press('Home');
  await checkSilent();
  await button('Test launch').click();
  await checkSilent();
  await page.getByRole('slider', { name: 'Robot volume' }).press('End');
  await button('Test launch').click();
  await audible();
  await button('Done').click();
  await page.getByRole('radio', { name: 'Practice ∞' }).check();
  await page.getByRole('radio', { name: 'XG Bot', exact: true }).check();
  await button('Start practice').click();
  await page.waitForFunction(() => window.cvs.runner?.elapsed > 1);
  const before = await page.evaluate(() => {
    // Force a complete tap between two display frames, while the claw is folded.
    for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, { code: 'KeyX' }));
    return window.cvs.runner.elapsed;
  });
  await page.waitForFunction(() => window.cvs.runner.live().mechanisms[0].shots === 1);
  const delay = (await page.evaluate(() => window.cvs.runner.elapsed)) - before;
  assert.ok(delay < 0.65, 'Folded-arm shot took ' + delay + ' seconds');
  await page.waitForFunction(() => window.started.some((s) => !s.loop && Math.abs(s.duration - 0.34) < 0.001));
  await page.waitForFunction(() => window.cvs.runner.robots[0].ctrl.winchWound);
  assert.equal(
    await page.evaluate(() => window.started.filter((s) => !s.loop && Math.abs(s.duration - 0.34) < 0.001).length),
    1
  );
  console.log('One XG release and one catapult cue, claw cleared by', delay.toFixed(3), 's');
  await page.keyboard.down('a');
  await audible();
  await page.keyboard.press('m');
  await checkSilent();
  await page.keyboard.press('m');
  await audible();
  await page.keyboard.up('a');
  await page.keyboard.press('Escape');
  await page.locator('.cvs-pause').waitFor();
  await checkSilent();
  await page.getByRole('button', { name: /^Resume/ }).click();
  await page.keyboard.down('d');
  await audible();
  await page.keyboard.up('d');
  await button('Replay').click();
  await checkSilent();
  await page.getByLabel('Replay time').press('End');
  await button('Exit replay').click();
  assert.equal(await page.evaluate(() => window.cvs.runner.live().mechanisms[0].shots), 1);
  // A retry must forget the previous release counter without re-triggering it.
  const retry = performance.now();
  await button('Retry').click();
  await page.waitForFunction(() => window.cvs.runner?.phase === 'countdown');
  console.log('XG retry to fresh countdown', Math.round(performance.now() - retry), 'ms');
  await page.waitForFunction(() => window.cvs.runner?.elapsed > 1);
  assert.equal(await page.evaluate(() => window.cvs.runner.live().mechanisms[0].shots), 0);
  await checkSilent();
  await button('Menu').click();
  await checkSilent();
  const events = await page.evaluate(() => window.started);
  assert.ok(events.filter((s) => s.loop).length <= 3);
  assert.equal(events.filter((s) => !s.loop && Math.abs(s.duration - 0.34) < 0.001).length, 1);
  assert.deepEqual(errors, []);
  console.log('Volume, motor, mute, unmute, pause, resume, replay and exit passed');
} catch (error) {
  console.error({ errors, events: await page.evaluate(() => window.started.slice(-12)) });
  throw error;
} finally {
  await browser.close();
}
