/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {readFileSync,mkdirSync} from 'node:fs';
mkdirSync('artifacts',{recursive:true});
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[name==='webkit'?390:1280]:[1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(new URL('../index.html',import.meta.url).href);
  await page.locator('#exportMidi').click();assert.match(await page.locator('#status').innerText(),/No audible MIDI/);
  await page.locator('#example').click();
  const pending=page.waitForEvent('download');await page.locator('#exportMidi').click();const dl=await pending,b=readFileSync(await dl.path());
  assert.equal(dl.suggestedFilename(),'SU-1-pattern.mid');assert.equal(b.toString('ascii',0,4),'MThd');assert.equal(b.readUInt16BE(12),480);assert.equal(b.readUInt32BE(18),b.length-22);
  assert.equal(await page.locator('#lcdEvents').innerText(),'031 EVENTS');
  await page.screenshot({path:'artifacts/su1-'+name+'-'+width+'-midi.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));assert.deepEqual(errors,[]);await page.close();console.log('PASS',name,width,'direct-file MIDI export and retained pattern');
 }}finally{await browser.close();}
}
