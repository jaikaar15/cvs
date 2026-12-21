// Regenerate the local roster portraits from the actual simulator models with Vite running.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.on('pageerror', (e) => console.error(e));
  await page.goto(process.env.CVS_URL ?? 'http://127.0.0.1:5180');
  await page.waitForFunction(() => window.cvs);
  await mkdir('public/previews', { recursive: true });
  for (const robot of ['flop', 'xg', 'robohive']) {
    const data = await page.evaluate(async (id) => {
      const { Showroom } = await import('/src/render/showroom.ts');
      const { hideMainMenu } = await import('/src/ui/menu.ts');
      hideMainMenu();
      const { renderer, scene } = window.cvs;
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:fixed;left:0;top:0;width:480px;height:380px';
      document.body.append(canvas);
      const room = new Showroom({ renderer, environment: scene.environment }, canvas);
      await room.show(id);
      room.stage.visible = false;
      room.zoom(0.83);
      room.draw();
      const ctx = canvas.getContext('2d'),
        pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let l = canvas.width,
        r = 0,
        t = canvas.height,
        b = 0;
      for (let y = 0; y < canvas.height; y++)
        for (let x = 0; x < canvas.width; x++) {
          if (pixels[(y * canvas.width + x) * 4 + 3] > 8) {
            l = Math.min(l, x);
            r = Math.max(r, x);
            t = Math.min(t, y);
            b = Math.max(b, y);
          }
        }
      if (r <= l || b <= t) throw new Error('Empty model for ' + id);
      const crop = document.createElement('canvas');
      crop.width = 300;
      crop.height = Math.round((300 * (b - t + 1)) / (r - l + 1));
      crop.getContext('2d').drawImage(canvas, l, t, r - l + 1, b - t + 1, 0, 0, crop.width, crop.height);
      room.destroy();
      canvas.remove();
      return crop.toDataURL('image/webp', 0.92);
    }, robot);
    await writeFile('public/previews/' + robot + '.webp', Buffer.from(data.split(',')[1], 'base64'));
    console.log(robot);
  }
} finally {
  await browser.close();
}
