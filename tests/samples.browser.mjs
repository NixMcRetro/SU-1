/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
mkdirSync('artifacts',{recursive:true});
function wav(seconds=.2){const rate=48000,n=Math.round(rate*seconds),b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(18000*Math.sin(2*Math.PI*440*i/rate)),44+i*2);return b;}
const bytes=wav(),sha=createHash('sha256').update(bytes).digest('hex');
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:name==='firefox'?{firefoxUserPrefs:{'media.autoplay.default':0,'media.autoplay.blocking_policy':0}}:{})});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[name==='webkit'?390:1280]:[1280,390]){
 const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});let accept=true;page.on('dialog',d=>accept?d.accept():d.dismiss());
 await page.goto(new URL('../index.html',import.meta.url).href);
 assert(await page.locator('#loadSample').isVisible());
 await page.locator('#example').click();
 const before=await page.locator('#lcdEvents').innerText();
 const kick=await page.locator('.step[data-track="0"][aria-pressed="true"]').evaluateAll(
   cells=>cells.map(cell=>Number(cell.dataset.step)*120));
 assert.equal(kick.length,4);
 accept=false;await page.locator('#type').selectOption('local');assert.equal(await page.locator('#type').inputValue(),'midi');assert.equal(await page.locator('#lcdEvents').innerText(),before);
 accept=true;await page.locator('#type').selectOption('local');assert.equal(await page.locator('#type').inputValue(),'local');assert.equal(await page.locator('#lcdEvents').innerText(),before);
 await page.locator('#type').selectOption('midi');assert.equal(await page.locator('#lcdEvents').innerText(),before);
 await page.locator('#sampleFile').setInputFiles({name:'invalid.wav',mimeType:'audio/wav',buffer:Buffer.from([1,2,3])});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Could not attach'));assert.equal(await page.locator('#type').inputValue(),'midi');assert.equal(await page.locator('#lcdEvents').innerText(),before);
 await page.locator('#sampleFile').setInputFiles({name:'generated.wav',mimeType:'audio/wav',buffer:bytes});await page.waitForFunction(()=>document.querySelector('#type').value==='local'&&document.querySelector('#sampleStatus').textContent.includes('attached'));assert.equal(await page.locator('#lcdEvents').innerText(),before);
 const demoDownload=page.waitForEvent('download');await page.locator('#save').click();const demo=JSON.parse(readFileSync(await (await demoDownload).path(),'utf8'));assert.deepEqual(demo.tracks[0].events,kick.map(tick=>({tick,velocity:100})));assert.equal(demo.tracks[0].sample.sha256,sha);
 await page.reload();assert(await page.locator('#loadSample').isVisible());await page.locator('#type').selectOption('local');await page.locator('.step').first().click();
 await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&document.querySelector('#status').textContent.includes('Unresolved sample'));
 const chooser=page.waitForEvent('filechooser');await page.locator('#loadSample').click();await (await chooser).setFiles({name:'generated.wav',mimeType:'audio/wav',buffer:bytes});
 await page.waitForFunction(()=>StepUpDiagnostics.assetBytes>0&&document.querySelector('#sampleStatus').textContent.includes('attached'));
 const saved=page.waitForEvent('download');await page.locator('#save').click();const p=JSON.parse(readFileSync(await (await saved).path(),'utf8'));assert.equal(p.tracks[0].sample.sha256,sha);
 await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.025,null,{timeout:15000});await page.waitForFunction(()=>Number(document.querySelector('#outputMeter').value)>.4);const t=await page.evaluate(()=>StepUpDiagnostics.time);await page.waitForFunction(t=>StepUpDiagnostics.time>t+.1,t);
 await page.screenshot({path:`artifacts/su1-${name}-${width}-sample.png`,fullPage:true});assert(await page.locator('#loadSample').isDisabled());await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
 await page.locator('#unloadSample').click();assert.equal(await page.evaluate(()=>StepUpDiagnostics.assetBytes),0);await page.locator('#sampleFile').setInputFiles({name:'wrong.wav',mimeType:'audio/wav',buffer:Buffer.from([1,2,3])});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('does not match'));assert.equal(await page.evaluate(()=>StepUpDiagnostics.assetBytes),0);
 await page.locator('#sampleFile').setInputFiles({name:'generated.wav',mimeType:'audio/wav',buffer:bytes});await page.waitForFunction(()=>StepUpDiagnostics.assetBytes>0);await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001);await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
 // A long sample triggered on the final step must play through the loop
 // boundary. Check late signal and subsequent silence, not just onset.
 const long=wav(1.2),longHash=createHash('sha256').update(long).digest('hex');
 const longPattern={format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:0,tracks:[{id:'tail',name:'Long sample',type:'sample',sample:{source:'local',id:'tail-fixture',sha256:longHash},gain:1,pan:0,mute:false,solo:false,events:[{tick:1800,velocity:127}]}]};
 await page.locator('#file').setInputFiles({name:'tail.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(longPattern))});
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Opened tail.json.');
 await page.locator('#sampleFile').setInputFiles({name:'tail.wav',mimeType:'audio/wav',buffer:long});
 await page.waitForFunction(()=>document.querySelector('#sampleStatus').textContent.includes('tail.wav'));
 await page.locator('#master').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.locator('#play').click();
 await page.waitForFunction(()=>StepUpDiagnostics.state==='playing');
 // Measure from the actual sequence clock, not residual analyser data.
 const onset=1.875;
 // Sample duration is 1.2 s; the step is 125 ms and loop wraps 125 ms after trigger.
 // Poll at several late points to catch premature gating or loop truncation.
 for(const offset of [-.5,.1,.35,.65,.9,1.45]){
   const reading=await page.evaluate(async target=>{const deadline=performance.now()+10000;while(StepUpDiagnostics.elapsed<target&&StepUpDiagnostics.state==='playing'&&performance.now()<deadline)await new Promise(r=>setTimeout(r,8));return {elapsed:StepUpDiagnostics.elapsed,time:StepUpDiagnostics.time,rms:StepUpDiagnostics.rms(),state:StepUpDiagnostics.state,hidden:document.hidden,dropped:StepUpDiagnostics.dropped};},onset+offset);
   console.log('Tail reading',name,width,offset,JSON.stringify(reading));
   assert(reading.state==='playing'&&Math.abs(reading.elapsed-onset-offset)<.15,`clock measurement missed: ${JSON.stringify(reading)}`);assert(offset<0||offset>1.2?reading.rms<.00001:reading.rms>.025,`unexpected sample level at ${offset}s: ${JSON.stringify(reading)}`);
 }
 assert.equal(await page.evaluate(()=>StepUpDiagnostics.dropped),0);
 await page.locator('#stop').click();
 await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
 console.log('PASS',name,width,'1.2-second sample tail across pattern wrap and natural ending');
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);await page.close();console.log('PASS',name,width,'local WAV chooser, digest, unresolved/mismatched reference rejection, audible sample, unload/reload and stop');
 }}finally{await browser.close();}
}
