// Local production smoke test. Build first, set PHOENIX_TEST_CODE in the environment,
// then run node tests/phoenix-gallery.mjs. PLAYWRIGHT_MODULE and CHROME_PATH are optional.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
import { PNG } from 'pngjs';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const out = '.preview/webgpu-release';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH,
  args: ['--use-angle=metal', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
});
let server;
try {
  server = await preview({ preview: { host: '127.0.0.1', port: 4296 } });
  const page = await browser.newPage({
    viewport: { width: 910, height: 720 }, deviceScaleFactor: 2, locale: 'en-US', reducedMotion: 'no-preference',
  });
  const errors = [];
  page.on('pageerror', err => { errors.push(err.message); console.error(err.message); });
  page.on('console', msg => {
    if (['warning', 'error'].includes(msg.type())) console.log(msg.type(), msg.text().slice(0, 600));
  });
  // Only the local preview uses the test credential. Capture the actual device for the loss test.
  await page.addInitScript(() => {
    if (!navigator.gpu) return;
    const requestDevice = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
      const device = await requestDevice.apply(this, args);
      window.traceDevice = device;
      return device;
    };
  });
  const url = server.resolvedUrls.local[0];
  assert.equal(new URL(url).hostname, '127.0.0.1');
  await page.goto(url);
  assert(process.env.PHOENIX_TEST_CODE, 'Supply the local gallery test credential');
  await page.locator('input[type=password]').fill(process.env.PHOENIX_TEST_CODE);
  await page.locator('a[href="#3d"]').click();
  const button = name => page.getByRole('button', { name, exact: true });
  const click = name => button(name).click();
  const state = page.locator('#trace-state');
  const shot = async name => {
    console.log(name, await state.textContent());
    return page.screenshot({ path: out + '/' + name + '.png' });
  };
  const waitSamples = async (backend, min) => {
    await page.waitForFunction(([api, n]) => {
      const text = document.getElementById('trace-state').textContent;
      return (api === 'WebGPU' ? text.startsWith('WebGPU ·') : text.includes('Using WebGL')) &&
        Number(text.match(/(\d+) spp/)?.[1]) >= n;
    }, [backend, min], { timeout: 180000 });
  };
  const reset = async name => {
    await click(name);
    await page.waitForFunction(() => document.getElementById('trace-state').textContent.includes('Frozen preview'));
    await waitSamples('WebGPU', 8);
    await shot('reset-' + name.toLowerCase());
  };

  await click('Studio');
  await click('Spread');
  await click('Back');
  await page.waitForTimeout(1550);
  await click('Path trace');
  await waitSamples('WebGPU', 8);
  assert(await button('Spread').isDisabled());
  const dimensions = await page.locator('.phoenix-wavefront').evaluate(canvas => {
    const rect = canvas.getBoundingClientRect();
    return { actual: [canvas.width, canvas.height],
      native: [rect.width, rect.height].map(v => Math.round(v * devicePixelRatio)),
      webgpu: !!canvas.getContext('webgpu'), overlay: !!canvas.nextElementSibling?.getContext('webgl2') };
  });
  console.log(dimensions);
  assert.deepEqual(dimensions.actual, dimensions.native);
  assert(dimensions.webgpu && dimensions.overlay);
  await shot('spread-back-early');
  await waitSamples('WebGPU', 64);
  const rear = PNG.sync.read(await shot('spread-back-64'));
  // Inspect the flame separately and compare the same settled frame with the overlay hidden.
  const overlay = page.locator('.phoenix-view canvas[role=img]');
  await overlay.evaluate(c => { c.style.visibility = 'hidden'; });
  const base = PNG.sync.read(await shot('spread-back-surfaces'));
  await overlay.evaluate(c => { c.style.visibility = 'visible'; });
  let firePixels = 0;
  for (let i = 0; i < rear.data.length; i += 4) {
    if (rear.data[i] > base.data[i] + 20 && rear.data[i] > rear.data[i + 2] + 25) firePixels++;
  }
  assert(firePixels > 100, 'No visible flame in the rear view');
  console.log({ firePixels });
  await reset('Moon');
  await reset('Shadows');
  await reset('Portrait');
  await waitSamples('WebGPU', 16);
  await shot('portrait');
  await page.setViewportSize({ width: 740, height: 650 });
  await page.waitForFunction(() => document.getElementById('trace-state').textContent.includes('Frozen preview'));
  await waitSamples('WebGPU', 8);
  await reset('Back');
  await page.evaluate(() => window.traceDevice.destroy());
  await waitSamples('WebGL', 16);
  assert.equal(await page.locator('.phoenix-wavefront').count(), 0);
  await shot('lost-device-webgl');
  await click('Real-time');
  assert(await button('Spread').isEnabled());
  await click('Walk');
  const frame = await shot('dynamic');
  await page.waitForTimeout(340);
  assert(!frame.equals(await page.screenshot()), 'Animation did not resume');
  await click('Cycles stills');
  await page.waitForFunction(() => document.querySelector('.phoenix-view img')?.naturalWidth > 0);
  await click('Real-time');
  await page.getByRole('link', { name: 'Live2D' }).click();
  await page.locator('a[href="#3d"]').waitFor();
  await page.waitForFunction(() => document.querySelector('canvas')?.width > 300);
  await page.screenshot({ path: out + '/live2d.png' });

  await page.locator('a[href="#3d"]').click();
  await page.evaluate(() => { navigator.gpu.requestAdapter = async () => null; });
  await click('Path trace');
  await waitSamples('WebGL', 16);
  await shot('null-adapter-webgl');
  await click('Real-time');
  await page.evaluate(() => { navigator.gpu.requestAdapter = async () => { throw new Error('Test adapter failure'); }; });
  await click('Path trace');
  await waitSamples('WebGL', 16);
  await shot('adapter-error-webgl');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
