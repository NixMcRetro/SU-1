/* SPDX-License-Identifier: GPL-3.0-only */
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdirSync,readFileSync} from 'node:fs';
import {importPattern} from '../src/exchange.mjs';
mkdirSync('artifacts',{recursive:true});
const url=new URL('../index.html',import.meta.url).href;
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[1280,390]:[1280,768,390]){
  const page=await browser.newPage({viewport:{width,height:1000},colorScheme:width===390?'dark':'light',acceptDownloads:true});
  const errors=[],requests=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  page.on('dialog',d=>d.accept());await page.goto(url);
  if(width===390){const lines=await page.evaluate(()=>[getComputedStyle(document.querySelector('.transport')).borderBottomWidth,getComputedStyle(document.querySelector('.track-deck')).borderTopWidth]);assert.deepEqual(lines,['1px','0px']);}
  const cell=(t,s)=>page.locator(`.step[data-track="${t}"][data-step="${s}"]`);
  const checkLayout=async()=>{const d=await page.evaluate(()=>({page:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,grid:document.querySelector('.grid-scroll').scrollWidth,gridClient:document.querySelector('.grid-scroll').clientWidth,step:document.querySelector('.step').getBoundingClientRect().width}));assert(d.page<=d.viewport+2,JSON.stringify(d));if(width<=820){assert(d.grid>d.gridClient);assert(d.step>=44,JSON.stringify(d));}};
  assert.equal(await page.locator('.step').count(),192);assert.equal(await page.locator('.track-select').count(),12);assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');await checkLayout();
  assert.equal(await page.locator('#master').inputValue(),'100');
  assert.equal(await page.locator('#masterValue').innerText(),'100%');
  assert.equal(await page.title(),'StepUp SU-1 - McRetro Music Studio');
  assert.equal(await page.locator('#reloadBank').innerText(),'RELOAD BORB AUDIO');
  await page.locator('.help summary').click();
  assert.equal(await page.locator('.help summary').innerText(),'Quick Start');
  assert.equal(await page.locator('.help li').count(),3);
  assert.match(await page.locator('.help').innerText(),/Save Pattern/);
  assert.match(await page.locator('.help').innerText(),/Example.*beat/);
  assert.equal(await page.locator('.related-instruments a').count(),3);
  await checkLayout();
  await page.locator('.help summary').click();
  await page.screenshot({path:`artifacts/su1-${name}-${width}-empty.png`,fullPage:true});
  await cell(0,0).click();assert.equal(await cell(0,0).getAttribute('aria-pressed'),'true');await page.keyboard.press('ArrowRight');assert(await cell(0,1).evaluate(el=>el===document.activeElement));await page.keyboard.press('Space');assert.equal(await cell(0,1).getAttribute('aria-pressed'),'true');await cell(0,0).click();assert.equal(await cell(0,0).getAttribute('aria-pressed'),'false');
  await page.locator('#example').click();assert.equal(await page.locator('.step[aria-pressed="true"]').count(),31);await checkLayout();await page.screenshot({path:`artifacts/su1-${name}-${width}-example.png`,fullPage:true});
  const rows=()=>page.locator('#matrix tbody tr').evaluateAll(tracks=>tracks.slice(0,8).map(row=>
    [...row.querySelectorAll('.step[aria-pressed="true"]')].map(b=>b.dataset.step).join(',')));
  let previous=await rows();
  for(let i=0;i<5;i++){
    await page.locator('#example').click();
    const next=await rows();
    assert.equal(next.length,8);
    next.forEach((positions,j)=>assert.notEqual(positions,previous[j]));
    previous=next;
  }
  const set=async(id,val)=>{const e=page.locator('#'+id);await e.fill(String(val));await e.press('Tab');};
  await set('tempo',133);assert.equal(await page.locator('#lcdBpm').innerText(),'133');await set('length',32);await page.locator('#next').click();assert.equal(await page.locator('#pageNumber').innerText(),'17-32');await cell(0,31).click();assert.equal(await cell(0,31).getAttribute('aria-pressed'),'true');await set('length',16);assert.equal(await page.locator('#length').inputValue(),'16');
  await set('length',10);assert.equal(await page.locator('th.outside').count(),6);
  assert.equal(await page.locator('.step.outside:disabled').count(),72);
  await set('length',32);await page.locator('#next').click();
  assert.equal(await cell(0,31).getAttribute('aria-pressed'),'true');await page.locator('#prev').click();
  await page.locator('#swing').evaluate(el=>{el.value='50';el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));});assert.equal(await page.locator('#swingValue').innerText(),'50%');
  await page.locator('.track-select').nth(8).click();await set('trackName','Local kick');await page.locator('#type').selectOption('local');await set('sampleId','kick-1');await cell(8,2).click();await page.locator('#mute').click();await page.locator('#solo').click();assert.equal(await page.locator('#mute').getAttribute('aria-pressed'),'true');await page.locator('.track-select').nth(1).click();await page.locator('#solo').click();assert.deepEqual(await page.evaluate(()=>StepUpDiagnostics.soloTracks),['t2']);assert.equal(await page.locator('#matrix tr.suppressed').count(),11);await page.locator('.track-select').nth(8).click();await page.locator('#solo').click();assert.deepEqual(await page.evaluate(()=>StepUpDiagnostics.soloTracks),['t9']);
  const pending=page.waitForEvent('download');await page.locator('#save').click();const dl=await pending;const saved=readFileSync(await dl.path(),'utf8'),p=importPattern(saved);assert.equal(p.tempo,133);assert.equal(p.lengthTicks,3840);assert.equal(p.swing,.5);assert.equal(p.tracks[8].name,'Local kick');assert.deepEqual(p.tracks[8].sample,{source:'local',id:'kick-1'});assert(p.tracks[8].mute&&p.tracks[8].solo);assert.equal(p.tracks[8].events[0].tick,240);
  await page.locator('#clear').click();assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');
  const open=async(content,name)=>{const file={name,mimeType:'application/json',buffer:Buffer.from(content)};if(name==='roundtrip.json'){const f=page.waitForEvent('filechooser');await page.locator('#open').click();await (await f).setFiles(file);}else{await page.locator('#file').setInputFiles(file);}};
  await open(saved,'roundtrip.json');await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Opened '));assert.equal(await page.locator('#lcdBpm').innerText(),'133');assert.equal(await page.locator('#length').inputValue(),'32');assert.equal(await page.locator('#lcdEvents').innerText(),'033 EVENTS');
  await open('{','invalid.json');await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Could not open'));assert.equal(await page.locator('#lcdEvents').innerText(),'033 EVENTS');
  // Verify safe text rendering and preservation of complex imports until explicit clearing.
  p.tracks[0].name='<img src=x onerror=alert(1)>';p.tracks[0].events=[{tick:0,velocity:100,note:60,gateTicks:60},{tick:1,velocity:100,note:62,gateTicks:60}];await open(JSON.stringify(p),'complex.json');await page.waitForFunction(()=>document.querySelector('#status').textContent==='Opened complex.json.');assert.equal(await page.locator('.track-title').first().innerText(),p.tracks[0].name);assert.equal(await page.locator('img').count(),0);assert.equal(await cell(0,0).innerText(),'2');
  await cell(0,0).click();assert.equal(await cell(0,0).getAttribute('aria-pressed'),'false');await checkLayout();assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('PASS',name,width,'direct-file matrix, accessible keyboard editing, pages, validated settings, sample references, save/reopen and error retention');await page.close();
 }
 // Auto density on laptop viewports and subsequent resize; no user preference or transform scaling.
 for(const viewport of (process.env.SU1_BROWSER_PROFILE==='core'?[{width:1440,height:900},{width:1280,height:720}]:[{width:1440,height:900},{width:1280,height:720},{width:1920,height:1080}])){
  const page=await browser.newPage({viewport,colorScheme:'dark'});
  await page.goto(url);
  const measure=()=>page.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect();
    return {viewport:innerHeight,width:innerWidth,page:document.documentElement.scrollWidth,deck:rect('.track-deck').bottom,matrixTop:rect('.grid-scroll').top,matrixBottom:rect('.grid-scroll').bottom,stepHeight:rect('.step').height,stepWidth:rect('.step').width,performanceWidth:rect('#exportPerformance').width,memoryWidth:rect('.memory .buttons').width};
  });
  const check=d=>{assert(d.page<=d.width+2,JSON.stringify(d));assert(d.deck<=d.matrixTop,JSON.stringify(d));assert(d.matrixBottom<=d.viewport,JSON.stringify(d));assert(d.stepHeight>=24&&d.stepWidth>=24,JSON.stringify(d));assert(Math.abs(d.performanceWidth-d.memoryWidth)<2,JSON.stringify(d));};
  const initial=await measure();console.log('Auto layout idle',name,JSON.stringify(initial));
  await page.screenshot({path:`artifacts/su1-${name}-auto-${viewport.width}x${viewport.height}-idle.png`,fullPage:true});check(initial);
  await page.locator('#example').click();const example=await measure();console.log('Auto layout example',name,JSON.stringify(example));
  await page.screenshot({path:`artifacts/su1-${name}-auto-${viewport.width}x${viewport.height}.png`,fullPage:true});check(example);
  if(viewport.width===1440){
   // Browser chrome and window resizing change the viewport, not the screen.
   await page.setViewportSize({width:1365,height:768});const medium=await measure();check(medium);
   await page.setViewportSize({width:1365,height:650});const short=await measure();
   assert(short.page<=short.width+2&&short.stepHeight>=24&&short.stepWidth>=24,JSON.stringify(short));
   assert(short.stepHeight<=medium.stepHeight&&medium.stepHeight<=initial.stepHeight,JSON.stringify({short,medium,initial}));
   await page.locator('.step').last().scrollIntoViewIfNeeded();assert(await page.locator('.step').last().isVisible());
   await page.screenshot({path:`artifacts/su1-${name}-auto-short-window.png`,fullPage:true});
  }
  await page.setViewportSize({width:768,height:1000});
  const tablet=await measure();assert(tablet.page<=tablet.width+2&&tablet.stepHeight>=44&&tablet.stepWidth>=44,JSON.stringify(tablet));
  await page.setViewportSize({width:390,height:844});
  const mobile=await measure();assert(mobile.page<=mobile.width+2&&mobile.stepHeight>=44&&mobile.stepWidth>=44,JSON.stringify(mobile));
  await page.close();
  console.log('PASS',name,viewport.width,viewport.height,'auto density, complete matrix, track controls, full-width performance export and mobile resize');
 }
 }finally{await browser.close();}
}
