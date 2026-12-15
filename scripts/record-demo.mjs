// Temporary: records demo footage from the live site (CDP screencast) and the real Sonar audio.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const BASE = 'https://market-frequencies.vercel.app/';
const OUT = 'footage'; fs.mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = [];
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: 'dark' });
await ctx.addInitScript(() => {
  const orig = AudioNode.prototype.connect, taps = new WeakMap(); window.__rec = [];
  AudioNode.prototype.connect = function (dest, ...a) {
    const r = orig.call(this, dest, ...a);
    try {
      if (dest instanceof AudioDestinationNode) {
        const c = dest.context; let t = taps.get(c);
        if (!t) { t = c.createMediaStreamDestination(); taps.set(c, t); const chunks = []; const mr = new MediaRecorder(t.stream, { mimeType: 'audio/webm;codecs=opus' }); mr.ondataavailable = e => chunks.push(e.data); mr.start(200); window.__rec.push({ mr, chunks, start: Date.now() }); }
        orig.call(this, t);
      }
    } catch (e) {}
    return r;
  };
  window.__dump = async () => { const out = []; for (const r of window.__rec) { await new Promise(res => { r.mr.onstop = res; r.mr.stop(); }); const b = new Blob(r.chunks, { type: 'audio/webm' }); const buf = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192)); out.push({ start: r.start, size: buf.length, b64: btoa(s) }); } return out; };
});
const page = await ctx.newPage();
page.on('pageerror', e => log.push('pageerror ' + e.message));
const cdp = await ctx.newCDPSession(page);
let frames = null;
cdp.on('Page.screencastFrame', async f => { if (frames) frames.push({ t: f.metadata.timestamp, d: f.data }); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} });
async function record(name, seconds, actions = async () => {}) {
  frames = [];
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
  const t0 = Date.now();
  try { await actions(); } catch (e) { log.push(`FAIL action ${name}: ${e.message.split('\n')[0]}`); }
  const left = seconds * 1000 - (Date.now() - t0); if (left > 0) await wait(left);
  await cdp.send('Page.stopScreencast');
  const fr = frames; frames = null;
  const dir = `/tmp/f-${name}`; fs.mkdirSync(dir, { recursive: true });
  let list = '';
  fr.forEach((f, i) => { const p = `${dir}/${String(i).padStart(5, '0')}.jpg`; fs.writeFileSync(p, Buffer.from(f.d, 'base64')); const next = fr[i + 1] ? fr[i + 1].t : f.t + 1 / 30; list += `file '${p}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}\n`; });
  if (fr.length) list += `file '${dir}/${String(fr.length - 1).padStart(5, '0')}.jpg'\n`;
  fs.writeFileSync(`${dir}/list.txt`, list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', `${OUT}/${name}.mp4`]);
  log.push(`ok ${name}: ${fr.length} frames over ${seconds}s, first frame epoch ${fr[0]?.t}, start ${t0 / 1000}`);
  return { t0, first: fr[0]?.t };
}
const frame = page.frameLocator('#radarFrame');
const view = n => page.evaluate(v => window.prototypeUI.navigate(v), n);
const fbtn = re => frame.locator('button', { hasText: re }).first();

await page.goto(BASE, { waitUntil: 'networkidle' });
await frame.locator('button.bubble').first().waitFor({ timeout: 40000 });
await wait(4000);
const solCenter = async tag => { const t = await frame.locator('button.bubble').first().getAttribute('aria-label').catch(() => 'n/a'); const jup = await frame.locator('button.bubble', { hasText: 'JUP' }).first().getAttribute('aria-label').catch(() => 'n/a'); log.push(`center ${tag}: ${t} | ${jup}`); };
await record('radar', 26, async () => { await wait(3500); await solCenter('24H'); await wait(2500); await fbtn(/^7D$/).click(); await wait(1500); await solCenter('7D'); await wait(2500); await fbtn(/^30D$/).click(); await wait(1500); await solCenter('30D'); await wait(2500); await fbtn(/^24H$/).click(); await wait(2000); await frame.locator('button.bubble', { hasText: 'JUP' }).click(); });
await record('spectrum', 18, async () => {
  await wait(500); await fbtn(/^Spectrum$/).click(); await wait(4500); await fbtn(/^7D$/).click(); await wait(3500); await fbtn(/^30D$/).click(); await wait(3500);
  await fbtn(/^Orbit$/).click(); await wait(300); await fbtn(/^Volume activity$/).click();
});
await fbtn(/^vs SOL$/).click(); await fbtn(/^24H$/).click(); await wait(1500);
await record('scan', 21, async () => {
  await wait(1000); await page.locator('#scan').click(); await wait(7500);
  await page.locator('button:visible', { hasText: /^Info$/ }).first().click();
});
await page.keyboard.press('Escape'); await page.locator('#closeRadarInfo').click().catch(() => {}); await wait(500);
await view('chartSection');
await page.click('[data-timeframe="1d"]');
await page.waitForFunction("typeof current!=='undefined'&&current&&current.candles&&current.candles.length>30&&document.getElementById('chartMessage').hidden", null, { timeout: 45000 });
await wait(2500);
const box = await page.locator('#chartTouch').boundingBox();
await record('chart', 21, async () => {
  await wait(1500);
  await page.evaluate(() => { if (document.getElementById('chartToolsPanel').hidden) document.querySelector('[aria-controls="chartToolsPanel"]').click(); });
  await wait(1500); await page.selectOption('#volumeStyle', 'aftershock'); await wait(2000);
  await page.evaluate(() => window.chartTools?.setIndicators?.(false)); await wait(3000);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy); await page.mouse.down();
  for (let i = 0; i < 30; i++) { await page.mouse.move(cx + i * 12, cy); await wait(40); }
  await page.mouse.up(); await wait(1500);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -120); await wait(250); }
  await wait(1500);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 120); await wait(250); }
});
await page.click('#resetChart').catch(() => {}); await wait(800);
await page.evaluate(() => { if (document.getElementById('chartToolsPanel').hidden) document.querySelector('[aria-controls="chartToolsPanel"]').click(); });
await page.evaluate(() => { if (document.getElementById('sonarPanel').hidden) document.getElementById('sonarToggle').click(); });
await wait(800); await page.evaluate(() => window.chartTools?.setIndicators?.(false)); await wait(1500);
const sonar = await record('sonar', 28, async () => { await wait(1000); await page.locator('#sonarPlay').click(); });
const audio = await page.evaluate(() => window.__dump());
audio.forEach((a, i) => fs.writeFileSync(`${OUT}/sonar-audio-${i}.webm`, Buffer.from(a.b64, 'base64')));
fs.writeFileSync(`${OUT}/sonar-sync.json`, JSON.stringify({ videoStartMs: sonar.t0, firstFrameEpoch: sonar.first, audio: audio.map(a => ({ start: a.start, size: a.size })) }));
await view('dock'); await wait(1500);
await page.evaluate(() => { const b = [...document.querySelectorAll('#hifi button')].find(x => /JUP/.test(x.textContent)); if (b) b.click(); });
await wait(1500);
await page.evaluate(() => document.querySelectorAll('details').forEach(d => { if (/Transcript/.test(d.querySelector('summary')?.textContent || '')) d.open = true; }));
await record('radio', 14, async () => { await wait(800); await page.locator('#hifiPlay').click().catch(e => log.push('hifiPlay ' + e.message.split('\n')[0])); });
await view('radarCard'); await wait(2500);
await record('close', 17);
await browser.close();
fs.writeFileSync(`${OUT}/log.txt`, log.join('\n') + '\n');
console.log(log.join('\n'));
