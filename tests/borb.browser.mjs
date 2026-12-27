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
const actual=process.env.SU1_REAL_MP3?readFileSync(process.env.SU1_REAL_MP3):null;
if(process.env.CI)assert(actual,'Pinned #135 MP3 fixture required in CI');
for(const [name,type] of Object.entries({chromium,firefox,webkit})){
 const browser=await type.launch({headless:true,...(name==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}:name==='firefox'?{firefoxUserPrefs:{'media.autoplay.default':0,'media.autoplay.blocking_policy':0}}:{})});
 try{for(const width of process.env.SU1_BROWSER_PROFILE==='core'?[name==='webkit'?390:1280]:[1280,390]){
  const page=await browser.newPage({viewport:{width,height:1000},acceptDownloads:true}),errors=[],audio=[],unexpected=[];let balanced=false,accept=true,real=false,partial=false;page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>accept?d.accept():d.dismiss());
  const runtime=new Set(['index.html','style.css','studio.js','studio.css','sounds.js','src/exchange.browser.js','src/assets.js','src/borb-bank.js','src/preview.js','src/interface.js','src/midi-export.js','src/soundfont-export.js','src/performance-export.js']);
  // Record native buffer scheduling without altering source timing or audio.
  await page.addInitScript(()=>{
    const log=[];Object.defineProperty(globalThis,'su1NativeStarts',{value:log});
    const proto=AudioBufferSourceNode.prototype,original=proto.start;
    proto.start=function(...args){
      const b=this.buffer,record={when:args[0]??0,clock:this.context.currentTime,context:this.context.state,duration:b?.duration,channels:b?.numberOfChannels,frames:b?.length,peak:0};
      if(b)for(let c=0;c<b.numberOfChannels;c++)for(const x of b.getChannelData(c))record.peak=Math.max(record.peak,Math.abs(x));
      log.push(record);return original.apply(this,args);
    };
  });
  await page.route('**/*',async route=>{const u=route.request().url();
    if(u.startsWith(home)){const path=u.slice(home.length)||'index.html';if(runtime.has(path))return route.fulfill({status:200,contentType:path.endsWith('.html')?'text/html':path.endsWith('.css')?'text/css':'application/javascript',body:readFileSync(new URL('../'+path,import.meta.url))});}
    if(u===root+'clips.json')return route.fulfill({json:real?{version:4,clips:[{id:'chirperzz-048',src:'audio/chirperzz-048.mp3',duration:1.01}]}:manifest});
    if(u===root+'tags.json')return route.fulfill({json:real?{version:1,manifest_sha256:hash,categories:['Humans'],clips:{'chirperzz-048':{number:135,categories:['Humans'],disposition:'keep'}}}:tags});
    if(u===root+'audio/chirperzz-048.mp3'&&actual){audio.push(u);return route.fulfill({status:partial?206:200,contentType:'audio/mpeg',body:actual});}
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
  assert.equal(await page.locator('#lcdEvents').innerText(),'000 EVENTS');assert.equal(await page.locator('.track-title').nth(0).innerText(),'#001 Triple Chirp');assert.equal(await page.locator('.track-title').nth(1).innerText(),'Empty slot 02');assert.equal(await page.locator('.track-title').nth(2).innerText(),'#001 Triple Chirp');assert.deepEqual(audio,[root+'audio/'+id+'.mp3']);
  await page.locator('.step').first().click();const old=await page.locator('#lcdEvents').innerText();
  await page.locator('#play').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='playing'&&StepUpDiagnostics.rms()>.0001,null,{timeout:15000});const start=await page.evaluate(()=>StepUpDiagnostics.time);await page.waitForFunction(t=>StepUpDiagnostics.time>t+.1,start);
  await page.screenshot({path:'artifacts/su1-'+name+'-'+width+'-borb.png',fullPage:true});await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.state==='stopped'&&StepUpDiagnostics.rms()<.00001);
  await page.locator('#bankFile').setInputFiles(payload({...bank,slots:[excluded,...Array(11).fill(null)]}));await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Could not load SoundBorb'));assert.equal(await page.locator('#lcdEvents').innerText(),old);assert.equal(audio.length,1);
  await page.locator('#bankProfile').selectOption('balanced');await page.locator('#bankFile').setInputFiles(payload(bank));await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Balanced audio catalogue'));assert.equal(await page.locator('#lcdEvents').innerText(),old);assert.equal(audio.length,1);
  balanced=true;await page.locator('#bankFile').setInputFiles(payload(bank));await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));assert.equal(audio.at(-1),root+'audio-balanced-v1/'+id+'.mp3');
  await page.locator('.step').first().click();const pending=page.waitForEvent('download');await page.locator('#save').click();const p=JSON.parse(readFileSync(await (await pending).path(),'utf8'));assert.equal(p.tracks[0].sample.profile,'balanced');assert.deepEqual(p.tracks[0].sample,p.tracks[2].sample);
  await page.reload();await page.locator('#file').setInputFiles({name:'pattern.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))});await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('Opened '));await page.locator('#reloadBank').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));assert.equal(await page.locator('#lcdEvents').innerText(),'001 EVENTS');
  if(actual){
    real=true;await page.locator('#bankProfile').selectOption('original');
    const actualBank={...bank,slots:['chirperzz-048','chirperzz-048',...Array(10).fill(null)]};
    partial=true;await page.locator('#bankFile').setInputFiles(payload(actualBank));await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('HTTP 200'));assert.equal(await page.locator('#lcdEvents').innerText(),'001 EVENTS');
    partial=false;await page.locator('#bankFile').setInputFiles(payload(actualBank));await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('SoundBorb ready'));
    assert.match(await page.locator('#sampleStatus').innerText(),/#135 Rapid Voice.*1\.\d\d s.*attached/);
    await page.locator('#length').fill('64');await page.locator('#length').press('Tab');
    // A three-second silent lead-in allows for delayed WebKit timer dispatch
    // during audio-context startup without weakening the measurement gates.
    await page.locator('#tempo').fill('60');await page.locator('#tempo').press('Tab');
    assert.equal(await page.locator('#lcdBpm').innerText(),'60');
    await page.locator('.step[data-track="0"][data-step="0"]').click();await page.locator('#solo').click();
    await page.locator('.step[data-track="1"][data-step="12"]').click();await page.locator('#solo').click();
    assert.deepEqual(await page.evaluate(()=>StepUpDiagnostics.soloTracks),['t2']);assert.deepEqual(await page.evaluate(()=>StepUpDiagnostics.audibleTracks),['t2']);
    await page.locator('#master').evaluate(el=>{el.value='100';el.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.evaluate(()=>{su1NativeStarts.length=0;});
    // Arm the measurement inside the page before the genuine user-gesture click.
    // WebKit may delay the return of a Playwright action after audio has begun.
    await page.evaluate(()=>{
      window.su1Measurement=(async()=>{
        let early=0,body=0,late=0,after=0,nEarly=0,nBody=0,nLate=0,nAfter=0;
        const onset=3,deadline=performance.now()+15000;
        while(StepUpDiagnostics.state!=='playing'&&performance.now()<deadline)await new Promise(r=>setTimeout(r,5));
        while(StepUpDiagnostics.elapsed<onset+1.6&&StepUpDiagnostics.state==='playing'&&performance.now()<deadline){
          const t=StepUpDiagnostics.elapsed,v=StepUpDiagnostics.rms();
          if(t>.15&&t<onset-.2){early=Math.max(early,v);nEarly++;}
          if(t>onset+.08&&t<onset+.35){body=Math.max(body,v);nBody++;}
          if(t>onset+.35&&t<onset+.85){late=Math.max(late,v);nLate++;}
          if(t>onset+1.2){after=Math.max(after,v);nAfter++;}
          await new Promise(r=>setTimeout(r,10));
        }
        return {early,body,late,after,nEarly,nBody,nLate,nAfter,elapsed:StepUpDiagnostics.elapsed,state:StepUpDiagnostics.state,hidden:document.hidden,dropped:StepUpDiagnostics.dropped,nativeStarts:su1NativeStarts.slice(),audibleTracks:StepUpDiagnostics.audibleTracks};
      })();
    });
    await page.locator('#play').click();
    const readings=await page.evaluate(()=>window.su1Measurement);
    console.log('Actual #135 MP3',name,width,JSON.stringify(readings));assert(readings.state==='playing'&&readings.elapsed>=4.6&&readings.nEarly>3&&readings.nBody>3&&readings.nLate>3&&readings.nAfter>3,'Incomplete measurement');assert(readings.early<.00001&&readings.after<.00001,'Unexpected sound outside solo recording: '+JSON.stringify(readings));assert(readings.body>.001&&readings.late>.001,'Actual MP3 audio absent: '+JSON.stringify(readings));
    await page.locator('#stop').click();await page.waitForFunction(()=>StepUpDiagnostics.rms()<.00001);
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);await page.close();console.log('PASS',name,width,'mock hosted SB-1 bank, slot order, deduplication, confirmation, exclusion, actual sample RMS, explicit profiles, save/reload');
 }}finally{await browser.close();}
}
