/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync} from 'node:fs';
mkdirSync('artifacts',{recursive:true});
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:name==='firefox'?{firefoxUserPrefs:{'media.autoplay.default':0,'media.autoplay.blocking_policy':0}}:{})});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[name==='webkit'?390:1280]:[1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme:width===390?'dark':'light'}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.goto(new URL('../index.html',import.meta.url).href);
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&document.querySelector('#status').textContent.includes('Add an unmuted'));
  await page.locator('#example').click();await page.locator('#play').click();
  await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001,null,{timeout:15000});
  const time=await page.evaluate(()=>StepUpDiagnostics.time);await page.waitForFunction(t=>StepUpDiagnostics.time>t+.1,time);
  assert.equal(await page.locator('.step.playhead').count(),12);assert(await page.locator('#tempo').isEnabled());assert(await page.locator('.step').first().isEnabled());assert(await page.locator('#openBank').isDisabled());
  const editClock=await page.evaluate(()=>StepUpDiagnostics.elapsed);const hit=page.locator('.step').first();const was=await hit.getAttribute('aria-pressed');await hit.click();assert.notEqual(await hit.getAttribute('aria-pressed'),was);await page.waitForFunction(t=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.elapsed>t+.1&&!StepUpDiagnostics.pendingEdit,editClock);
  await page.locator('#tempo').fill('109');
  await page.waitForFunction(()=>!StepUpDiagnostics.pendingEdit&&StepUpDiagnostics.state==='playing');
  assert.equal(await page.locator('#tempoValue').textContent(),'109 BPM');
  assert.equal(await page.locator('#lcdBpm').innerText(),'109');
  await page.locator('#tempo').fill('150');await page.locator('#tempo').dispatchEvent('change');await page.waitForFunction(()=>!StepUpDiagnostics.pendingEdit&&StepUpDiagnostics.state==='playing');assert.equal(await page.locator('#lcdBpm').textContent(),'150');
  assert.equal(await page.locator('#tempoValue').textContent(),'150 BPM');
  await page.screenshot({path:`artifacts/su1-${name}-${width}-playing.png`,fullPage:true});
  await page.locator('#pause').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='paused');await page.waitForFunction(()=>StepUpDiagnostics.rms()<.00001);assert(await page.locator('#tempo').isEnabled());assert(await page.locator('#openBank').isDisabled());
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001);
  await page.locator('#master').evaluate(el=>{el.value='0';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.waitForFunction(()=>StepUpDiagnostics.rms()<.00001);assert.equal(await page.evaluate(()=>StepUpDiagnostics.state),'playing');
  await page.locator('#master').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('input',{bubbles:true}));});await page.waitForFunction(()=>StepUpDiagnostics.rms()>.0001);
  await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);assert.equal(await page.locator('.step.playhead').count(),0);assert(await page.locator('#tempo').isEnabled());assert.deepEqual(errors,[]);
  // A late hit must go silent when its column is disabled, even mid-loop.
  await page.locator('#clear').click();
  await page.locator('.step[data-track="0"][data-step="15"]').click();
  await page.locator('#tempo').fill('60');
  await page.locator('#play').click();
  await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.elapsed>.25);
  await page.locator('#length').fill('2');
  await page.locator('#length').blur();
  await page.waitForFunction(()=>!StepUpDiagnostics.pendingEdit,null,{timeout:2000});
  assert.equal(await page.locator('.step.outside:disabled[aria-pressed="true"]').count(),1);
  assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');
  const silent=await page.waitForFunction(()=>{
    if(StepUpDiagnostics.peak()>.00001||document.querySelector('.playhead.outside'))return 'leak';
    return StepUpDiagnostics.elapsed>4.1 && 'silent';
  },null,{polling:15,timeout:8000});
  assert.equal(await silent.jsonValue(),'silent');
  await page.locator('#stop').click();
  // Deliberately overload the bounded voice pool: 48 simultaneous notes,
  // repeated in a short loop, and verify a visible warning plus bounded output.
  const dense={format:'stepup-pattern',version:1,ppqn:480,tempo:300,timeSignature:[4,4],lengthTicks:480,stepTicks:120,swing:0,tracks:Array.from({length:12},(_,i)=>({id:'d'+i,name:'Dense '+i,type:'midi',channel:i+1,program:0,gain:1,pan:0,mute:false,solo:false,events:Array.from({length:4},(_,n)=>({tick:0,note:60+n,velocity:127,gateTicks:360}))}))};
  await page.locator('#file').setInputFiles({name:'dense.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(dense))});await page.waitForFunction(()=>document.querySelector('#lcdEvents').textContent==='048 EVENTS');
  await page.locator('#master').evaluate(el=>{el.value='100';el.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.dropped>=16&&StepUpDiagnostics.rms()>.0001);
  const peaks=await page.evaluate(async()=>{let peak=0;const start=StepUpDiagnostics.time;while(StepUpDiagnostics.time-start<.65){peak=Math.max(peak,StepUpDiagnostics.peak());await new Promise(r=>setTimeout(r,12));}return peak;});
  assert(peaks>0&&peaks<=.65,'dense preview sample peak '+peaks);assert(await page.locator('#voiceWarning').isVisible());assert(await page.evaluate(()=>StepUpDiagnostics.dropped>=32));
  await page.screenshot({path:`artifacts/su1-${name}-${width}-dense.png`,fullPage:true});await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
  await page.locator('#clear').click();await page.locator('.step').first().click();await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001);assert.equal(await page.evaluate(()=>StepUpDiagnostics.dropped),0);assert(await page.locator('#voiceWarning').isHidden());await page.locator('#stop').click();
  assert.deepEqual(errors,[]);await page.close();console.log('PASS',name,width,'audible note preview, advancing clock, pause/resume, master mute, stop, live editing and asset locking, dense-loop voice warning and measured peak');
 }}finally{await browser.close();}
}
