/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync} from 'node:fs';
mkdirSync('artifacts',{recursive:true});
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:name==='firefox'?{firefoxUserPrefs:{'media.autoplay.default':0,'media.autoplay.blocking_policy':0}}:{})});
 try{for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme:width===390?'dark':'light'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL('../index.html',import.meta.url).href);
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&document.querySelector('#status').textContent.includes('Add an unmuted'));
  await page.locator('#example').click();await page.locator('#play').click();
  await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001,null,{timeout:15000});
  const time=await page.evaluate(()=>StepUpDiagnostics.time);await page.waitForFunction(t=>StepUpDiagnostics.time>t+.1,time);
  assert.equal(await page.locator('.step.playhead').count(),12);assert(await page.locator('#tempo').isDisabled());assert(await page.locator('.step').first().isDisabled());
  await page.screenshot({path:`artifacts/su1-${name}-${width}-playing.png`,fullPage:true});
  await page.locator('#pause').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='paused');await page.waitForFunction(()=>StepUpDiagnostics.rms()<.00001);assert(await page.locator('#tempo').isDisabled());
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001);
  await page.locator('#master').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.waitForFunction(()=>StepUpDiagnostics.rms()<.00001);assert.equal(await page.evaluate(()=>StepUpDiagnostics.state),'playing');
  await page.locator('#master').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.waitForFunction(()=>StepUpDiagnostics.rms()>.0001);
  await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);assert.equal(await page.locator('.step.playhead').count(),0);assert(await page.locator('#tempo').isEnabled());assert.deepEqual(errors,[]);await page.close();console.log('PASS',name,width,'audible note preview, advancing clock, pause/resume, master mute, stop, editor locking');
 }}finally{await browser.close();}
}
