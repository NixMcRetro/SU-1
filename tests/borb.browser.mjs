/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
mkdirSync('artifacts',{recursive:true});
const root='https://mcretro.net/chirp/soundborb/',home='https://mcretro.net/homepages/su-1/';
const id='beep-boop-001',excluded='beep-boop-016',hash='a'.repeat(64);
const manifest={version:4,clips:[{id,src:'audio/'+id+'.mp3',duration:.2},{id:excluded,src:'audio/'+excluded+'.mp3',duration:.2}]};
const tags={version:1,manifest_sha256:hash,categories:['Chirps'],clips:{[id]:{number:1,categories:['Chirps'],disposition:'keep'},[excluded]:{number:16,categories:[],disposition:'exclude'}}};
const bank={format:'soundborb-sample-bank',version:1,catalogue:root+'tags.json',manifest:root+'clips.json',slots:[id,null,id,...Array(9).fill(null)]};
function wav(){const rate=48000,n=9600,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(18000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);return b;}
const fixture=wav();
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:name==='firefox'?{firefoxUserPrefs:{'media.autoplay.default':0,'media.autoplay.blocking_policy':0}}:{})});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[],audio=[],unexpected=[];let balanced=false,accept=true;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>accept?d.accept():d.dismiss());
  const runtime=new Set(['index.html','style.css','src/exchange.browser.js','src/assets.js','src/borb-bank.js','src/preview.js','src/interface.js','src/midi-export.js']);
  await page.route('**/*',async route=>{const u=route.request().url();
    if(u.startsWith(home)){const path=u.slice(home.length)||'index.html';if(runtime.has(path))return route.fulfill({status:200,contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'application/javascript',body:readFileSync(new URL('../'+path,import.meta.url))});}
    if(u===root+'clips.json')return route.fulfill({json:manifest});
    if(u===root+'tags.json')return route.fulfill({json:tags});
    if(u===root+'loudness.json')return route.fulfill({json:{version:1,profile:'balanced',manifest_sha256:balanced?hash:'b'.repeat(64),clips:{[id]:{gain_db:2}}}});
    if(u===root+'audio/'+id+'.mp3'||u===root+'audio-balanced-v1/'+id+'.mp3'){audio.push(u);return route.fulfill({contentType:'audio/wav',body:fixture});}
    if(u==='https://mcretro.net/favicon.ico')return route.fulfill({status:404});
    unexpected.push(u);await route.abort();
  });
  await page.goto(home);await page.locator('#example').click();
  const before=await page.locator('#lcdEvents').innerText();
  const payload=b=>({name:'soundborb-bank.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(b))});
  accept=false;await page.locator('#bankFile').setInputFiles(payload(bank));assert.equal(await page.locator('#lcdEvents').innerText(),before);assert.equal(audio.length,0);
  accept=true;
  const chooser=page.waitForEvent('filechooser');await page.locator('#openBank').click();await (await chooser).setFiles(payload(bank));
  await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));
  assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');assert.equal(await page.locator('.track-title').nth(0).innerText(),'#001 - Chirps');assert.equal(await page.locator('.track-title').nth(1).innerText(),'Empty slot 02');assert.equal(await page.locator('.track-title').nth(2).innerText(),'#001 - Chirps');assert.deepEqual(audio,[root+'audio/'+id+'.mp3']);
  await page.locator('.step').first().click();const old=await page.locator('#lcdEvents').innerText();
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001,null,{timeout:15000});const start=await page.evaluate(()=>StepUpDiagnostics.time);await page.waitForFunction(t=>StepUpDiagnostics.time>t+.1,start);
  await page.screenshot({path:'artifacts/su1-'+name+'-'+width+'-borb.png',fullPage:true});await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
  await page.locator('#bankFile').setInputFiles(payload({...bank,slots:[excluded,...Array(11).fill(null)]}));await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Could not load SoundBorb'));assert.equal(await page.locator('#lcdEvents').innerText(),old);assert.equal(audio.length,1);
  await page.locator('#bankProfile').selectOption('balanced');await page.locator('#bankFile').setInputFiles(payload(bank));await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Balanced audio catalogue'));assert.equal(await page.locator('#lcdEvents').innerText(),old);assert.equal(audio.length,1);
  balanced=true;await page.locator('#bankFile').setInputFiles(payload(bank));await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));assert.equal(audio.at(-1),root+'audio-balanced-v1/'+id+'.mp3');
  await page.locator('.step').first().click();const pending=page.waitForEvent('download');await page.locator('#save').click();const p=JSON.parse(readFileSync(await (await pending).path(),'utf8'));assert.equal(p.tracks[0].sample.profile,'balanced');assert.deepEqual(p.tracks[0].sample,p.tracks[2].sample);
  await page.reload();await page.locator('#file').setInputFiles({name:'pattern.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))});await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Opened '));await page.locator('#reloadBank').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));assert.equal(await page.locator('#lcdEvents').innerText(),'001 EVENTS');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);await page.close();console.log('PASS',name,width,'mock hosted SB-1 bank, slot order, deduplication, confirmation, exclusion, actual sample RMS, explicit profiles, save/reload');
 }}finally{await browser.close();}
}
