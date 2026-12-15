// Temporary: records the three radar designs on a phone viewport from the live site.
import { chromium } from 'playwright';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const OUT = 'footage'; fs.mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const log = [];
const browser = await chromium.launch();
for (const style of ['tendrils', 'vortex', 'tempest']) {
  const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'dark' });
  const page = await ctx.newPage();
  page.on('pageerror', e => log.push(`pageerror ${style} ${e.message}`));
  await page.goto(`https://market-frequencies.vercel.app/?corona=${style}`, { waitUntil: 'networkidle' });
  const frame = page.frameLocator('#radarFrame');
  await frame.locator('button.bubble').first().waitFor({ timeout: 40000 });
  await wait(4000);
  const sol = await frame.locator('button.bubble').first().getAttribute('aria-label').catch(() => 'n/a');
  log.push(`${style}: ${sol}`);
  const cdp = await ctx.newCDPSession(page);
  const fr = [];
  cdp.on('Page.screencastFrame', async f => { fr.push({ t: f.metadata.timestamp, d: f.data }); try { await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }); } catch {} });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 860, maxHeight: 1864, everyNthFrame: 1 });
  await wait(10000);
  await cdp.send('Page.stopScreencast');
  const dir = `/tmp/d-${style}`; fs.mkdirSync(dir, { recursive: true });
  let list = '';
  fr.forEach((f, i) => { const p = `${dir}/${String(i).padStart(5, '0')}.jpg`; fs.writeFileSync(p, Buffer.from(f.d, 'base64')); const next = fr[i + 1] ? fr[i + 1].t : f.t + 1 / 30; list += `file '${p}'\nduration ${Math.max(0.001, next - f.t).toFixed(4)}\n`; });
  list += `file '${dir}/${String(fr.length - 1).padStart(5, '0')}.jpg'\n`;
  fs.writeFileSync(`${dir}/list.txt`, list);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${dir}/list.txt`, '-vf', 'fps=30,scale=860:1864:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', `${OUT}/design-${style}.mp4`]);
  log.push(`ok ${style}: ${fr.length} frames`);
  await ctx.close();
}
await browser.close();
fs.writeFileSync(`${OUT}/designs-log.txt`, log.join('\n') + '\n');
console.log(log.join('\n'));
