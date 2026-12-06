/* SPDX-License-Identifier: GPL-3.0-only */
// Read-only cross-instrument test against the pinned, unchanged EK-1 source.
import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;
await import('../src/preview.js');await import('../src/soundfont-export.js');await import('../src/performance-export.js');
const dir=process.env.SU1_EK1_DIR;if(!dir)throw Error('Set SU1_EK1_DIR to the exact EK-1 v1.0.2 checkout.');
const rate=44100,n=rate;
function asset(f){const data=[f,f+220].map(hz=>Float32Array.from({length:n},(_,i)=>.3*Math.sin(2*Math.PI*hz*i/rate)));return {peak:.3,duration:1,buffer:{sampleRate:rate,length:n,duration:1,numberOfChannels:2,getChannelData:c=>data[c]}};}
const assets={a:asset(440),b:asset(880)};
const track=(id,events,pan=0)=>({id,name:'Fixture '+id,type:'sample',sample:{source:'local',id},gain:1,pan,mute:false,solo:false,events});
const pattern={format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:.25,tracks:[track('a',[{tick:0,velocity:127},{tick:120,velocity:127},{tick:1800,velocity:127}],-.4),track('b',[{tick:120,velocity:127}],.4)]};
const r=StepUpPerformance.exportPerformance(pattern,t=>assets[t.id],1);
mkdirSync('artifacts',{recursive:true});
async function run(engine,type){
console.log('EK-1 matched performance:',engine);
const browser=await type.launch({headless:true,...(engine==='chromium'?{args:['--autoplay-policy=no-user-gesture-required']}: {})});
try{
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(resolve(dir,'index.html')).href);
 await page.locator('#playDemo').click();await page.locator('#stop').click();
 await page.locator('#bankFile').setInputFiles({name:'SU-1-performance.sf2',mimeType:'application/octet-stream',buffer:Buffer.from(r.soundfont)});
 await page.waitForFunction(()=>!EK1.state.bankLoading,{},{timeout:120000});
 assert(await page.evaluate(()=>EK1.state.soundfont),await page.locator('#bankStatus').innerText());
 assert.equal(await page.evaluate(()=>EK1.state.bankPresets),1);
 await page.locator('#midiFile').setInputFiles({name:'SU-1-performance.mid',mimeType:'audio/midi',buffer:Buffer.from(r.midi)});
 await page.waitForFunction(()=>EK1.state.midiNotes===4);
 assert.equal(await page.evaluate(()=>EK1.state.midiOverride),'original');
 await page.evaluate(()=>{const loop=document.querySelector('#midiLoop');loop.checked=false;loop.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.locator('#playMidi').click();
 // The EK-1 lamp timer runs independently of the score/audio scheduler.
 // Require the exact simultaneous channels and audible output in one poll.
 const expected=r.notes.filter(n=>n.key===60&&n.start<200).map(n=>n.channel+1).sort((a,b)=>a-b).join(',');
 const overlap=await page.waitForFunction(channels=>{
   const state=EK1.state,lamps=document.querySelector('[data-midi="60"]').dataset.channels;
   if(state.transport==='midi'&&state.scorePosition>.15&&state.scorePosition<.85&&state.sampleKeys===3&&state.sampleVoices>=3&&lamps===channels&&EK1.outputRms()>.001)return {position:state.scorePosition,keys:state.sampleKeys,voices:state.sampleVoices,lamps,rms:EK1.outputRms()};
 },expected,{timeout:5000});
 console.log('Matched overlap',JSON.stringify(await overlap.jsonValue()));
 await page.screenshot({path:`artifacts/su1-ek1-matched-${engine}-overlap.png`,fullPage:false,timeout:1500});
 const late=await page.evaluate(async()=>{
   const deadline=performance.now()+6000;
   while(EK1.state.scorePosition<2.65){if(performance.now()>deadline||EK1.state.transport!=='midi')throw Error('Transport ended before final sample tail');await new Promise(r=>setTimeout(r,10));}
   return {position:EK1.state.scorePosition,rms:EK1.outputRms(),keys:EK1.state.sampleKeys,voices:EK1.state.sampleVoices};
 });
 assert(late.position<2.85&&late.rms>.001&&late.keys>0&&late.voices>0,'Late sample tail: '+JSON.stringify(late));
 await page.screenshot({path:`artifacts/su1-ek1-matched-${engine}-tail.png`,fullPage:true});
 await page.waitForFunction(()=>EK1.state.transport==='stopped',{}, {timeout:10000});
 await page.waitForFunction(()=>EK1.state.sampleKeys===0&&EK1.state.sampleVoices===0);
 assert.deepEqual(errors,[]);
 console.log('PASS unchanged EK-1 v1.0.2 actual import, overlapping keys, rendered output and final tail',JSON.stringify(late));
}finally{await browser.close();}

}
const failures=[];
for(const [engine,type] of Object.entries({chromium,firefox,webkit})){
 try{await run(engine,type);}catch(error){console.error(engine,error);failures.push(new Error(engine,{cause:error}));}
}
if(failures.length)throw new AggregateError(failures,'EK-1 matched playback failed');
