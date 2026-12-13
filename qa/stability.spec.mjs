import {test,expect} from '@playwright/test';
import fs from 'node:fs';
test('approved feature and radio files',async()=>{
 const v=fs.readFileSync('chart-volume.js','utf8');
 expect(v).toContain('Neon Plasma Towers');expect(v).toContain('aftershockSmoothing');
 const r=fs.readFileSync('discovery-radar.html','utf8');expect(r).toContain('["tendrils","vortex","tempest"]');
 const m=JSON.parse(fs.readFileSync('briefings/manifest.json','utf8'));
 for(const t of ['SOL','JUP','BONK','RAY','PYTH','PENGU','JTO','ORCA','HNT','DRIFT']){expect(m[t].dialogue.length).toBeGreaterThan(1);expect(fs.statSync('briefings/'+m[t].file).size).toBeGreaterThan(1000);}
});
test('navigation and radar controls',async({page})=>{
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/**',r=>r.fulfill({status:503,body:'{}'}));
 await page.goto('http://127.0.0.1:8000/',{waitUntil:'domcontentloaded'});
 const radar=page.frameLocator('#radarFrame');
 for(const label of ['Volume activity','7D','30D','24H','vs SOL','Spectrum','Orbit']){
 const b=radar.getByRole('button',{name:label,exact:true});await b.click();await expect(b).toHaveClass(/active/);}
 await page.locator('.prototypeNav a[href="#chartSection"]').click();
 await expect(page.locator('body')).toHaveAttribute('data-view','chartSection');
 await expect(page.locator('#volumeStyle')).toHaveCount(1);
 await expect(page.locator('#aftershockSmoothing')).toHaveCount(1);
 await page.locator('.prototypeNav a[href="#dock"]').click();
 await expect(page.locator('#dockPlay')).toBeVisible();
 await page.locator('.prototypeNav a[href="#radarCard"]').click();
 await expect(page.locator('#radarFrame')).toBeVisible();
 expect(errors).toEqual([]);
});
