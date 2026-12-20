import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const N=createRequire(import.meta.url)('../navigation-v25.js');
test('zero and delayed animation frames no longer cancel a glide',()=>{assert.deepEqual(N.glideFrameTiming(0),{stop:false,dt:0});assert.deepEqual(N.glideFrameTiming(120),{stop:false,dt:48});assert.deepEqual(N.glideFrameTiming(16),{stop:false,dt:16});assert.deepEqual(N.glideFrameTiming(251),{stop:true,dt:0});});
test('radio station picker is visible outside settings and synced on tune',()=>{const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');const core=readFileSync(new URL('../qa09-core.js',import.meta.url),'utf8');assert.match(html,/<section id="radioDesk"(?: hidden)?>[\s\S]*?<label class="radioStationPicker" for="radioAssetSelect">/);assert.match(core,/el\('radioAssetSelect'\)\.value=a\[1\]/);assert.match(core,/el\('radioAssetSelect'\)\.append\(station\)/);assert.match(core,/el\('radioAssetSelect'\)\.onchange=/);});
