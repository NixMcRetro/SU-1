/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
mkdirSync('artifacts',{recursive:true});
function wav(){const rate=44100,n=rate,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(10000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);return b;}
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[name==='webkit'?390:1280]:[1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  await page.goto(new URL('../index.html',import.meta.url).href);
  await page.locator('#exportSoundFont').click();assert.match(await page.locator('#status').innerText(),/at least one sample/);
  await page.locator('.track-select').nth(2).click();await page.locator('#type').selectOption('local');await page.locator('#exportSoundFont').click();assert.match(await page.locator('#status').innerText(),/Attach audio/);
  await page.locator('#sampleFile').setInputFiles({name:'kit.wav',mimeType:'audio/wav',buffer:wav()});await page.waitForFunction(()=>document.querySelector('#sampleStatus').textContent.includes('attached'));
  const pending=page.waitForEvent('download');await page.locator('#exportSoundFont').click();const d=await pending,b=readFileSync(await d.path());assert.equal(d.suggestedFilename(),'SU-1-sample-kit.sf2');assert.equal(b.toString('ascii',0,4),'RIFF');assert.equal(b.readUInt32LE(4),b.length-8);assert.equal(b.toString('ascii',8,12),'sfbk');
  const at=b.indexOf(Buffer.from('shdr'));assert(at>0);assert.equal(b.readUInt32LE(at+4),92);assert.equal(b[at+8+40],62);assert.equal(b.readUInt32LE(at+8+24)-b.readUInt32LE(at+8+20),b.readUInt32LE(at+8+36));assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');
  await page.locator('#exportPerformance').click();assert.match(await page.locator('#status').innerText(),/No audible sample/);
  await page.locator('.step[data-track="2"]').nth(0).click();await page.locator('.step[data-track="2"]').nth(1).click();
  const paired=page.waitForEvent('download');await page.locator('#exportPerformance').click();const zip=await paired;assert.equal(zip.suggestedFilename(),'SU-1-performance.zip');const z=readFileSync(await zip.path());assert.equal(z.readUInt32LE(0),0x04034b50);assert(z.includes(Buffer.from('SU-1-performance.mid')));assert(z.includes(Buffer.from('SU-1-performance.sf2')));assert(z.includes(Buffer.from('sfbk')));assert(z.includes(Buffer.from('MThd')));assert.match(await page.locator('#status').innerText(),/2 sample hits/);
  await page.screenshot({path:`artifacts/su1-${name}-${width}-performance.png`,fullPage:true});
  await page.screenshot({path:`artifacts/su1-${name}-${width}-soundfont.png`,fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await page.close();console.log('PASS',name,width,'standalone SF2 download, missing audio refusal, sparse key mapping and duration');
 }}finally{await browser.close();}
}
