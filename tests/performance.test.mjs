/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';import vm from 'node:vm';import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;await import('../src/preview.js');await import('../src/soundfont-export.js');await import('../src/performance-export.js');
const {exportPerformance,packagePerformance}=StepUpPerformance;
const asset=(frequency=440,channels=2)=>{const rate=44100,length=rate,arrays=Array.from({length:channels},(_,c)=>Float32Array.from({length},(_,i)=>.25*Math.sin(2*Math.PI*(frequency+c*220)*i/rate)));return {peak:.25,duration:1,buffer:{sampleRate:rate,length,duration:1,numberOfChannels:channels,getChannelData:c=>arrays[c]}};};
const tr=(id,events)=>({id,name:'Sample '+id,type:'sample',sample:{source:'local',id},gain:.8,pan:0,mute:false,solo:false,events});
const p=()=>({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:.25,tracks:[tr('a',[{tick:0,velocity:100},{tick:120,velocity:80},{tick:1800,velocity:127}]),tr('b',[{tick:120,velocity:90}]),{...tr('muted',[{tick:0,velocity:100}]),mute:true}]});
const assets={a:asset(),b:asset(330,1)};
function readMidi(input){const b=Buffer.from(input),events=[];assert.equal(b.toString('ascii',0,4),'MThd');assert.equal(b.readUInt16BE(12),480);assert.equal(b.toString('ascii',14,18),'MTrk');assert.equal(b.readUInt32BE(18),b.length-22);let i=22,tick=0;const vlq=()=>{let n=0,x;do{x=b[i++];n=n*128+(x&127);}while(x&128);return n;};while(i<b.length){tick+=vlq();const status=b[i++];if(status===255){const type=b[i++],n=vlq();events.push({tick,status,type,data:[...b.subarray(i,i+n)]});i+=n;}else{const n=(status&240)===192?1:2;events.push({tick,status,data:[...b.subarray(i,i+n)]});i+=n;}}return events;}
test('matching MIDI key, swing, velocity, overlap-safe channels, full tail and unchanged sources',()=>{const x=p(),before=JSON.stringify(x),source=Buffer.from(assets.a.buffer.getChannelData(0).buffer).toString('hex');const r=exportPerformance(x,t=>assets[t.id],.5);assert.equal(JSON.stringify(x),before);assert.equal(Buffer.from(assets.a.buffer.getChannelData(0).buffer).toString('hex'),source);assert.deepEqual(r.mapping.map(m=>m.key),[60,61]);const e=readMidi(r.midi),on=e.filter(x=>(x.status&240)===144),off=e.filter(x=>(x.status&240)===128);assert.deepEqual(on.map(x=>[x.tick,...x.data]),[[0,60,100],[150,60,80],[150,61,90],[1830,60,127]]);assert.notEqual(on[0].status,on[1].status);assert(on.every(x=>(x.status&15)!==9));for(const n of on){const o=off.find(x=>(x.status&15)===(n.status&15)&&x.data[0]===n.data[0]&&x.tick>=n.tick);assert(o.tick-n.tick>=960);}assert(e.at(-1).tick>1830+960);assert.match(r.info,/one pattern cycle/i);const b=Buffer.from(r.soundfont),h=b.indexOf(Buffer.from('shdr'))+8;assert.equal(b.readUInt32LE(h-4),5*46);for(let j=0;j<4;j++)assert.equal(b.readUInt32LE(h+j*46+24)-b.readUInt32LE(h+j*46+20),44100);});
test('solo, missing audio, mixed MIDI and overlap limits fail explicitly',()=>{const x=p();x.tracks[1].solo=true;assert.deepEqual(exportPerformance(x,t=>assets[t.id]).mapping.map(m=>m.key),[61]);x.tracks[1].solo=false;assert.throws(()=>exportPerformance(x,()=>null),/Attach audio/);x.tracks.push({id:'m',name:'MIDI',type:'midi',channel:1,program:0,gain:1,pan:0,mute:false,solo:false,events:[{tick:0,note:60,velocity:100,gateTicks:60}]});assert.throws(()=>exportPerformance(x,t=>assets[t.id]),/sample tracks only/);const y=p();y.tracks[0].events=Array.from({length:16},()=>({tick:0,velocity:100}));assert.throws(()=>exportPerformance(y,t=>assets[t.id]),/overlapping hits/);});
test('ZIP uses standard local and central headers and retains paired bytes',async()=>{const r=exportPerformance(p(),t=>assets[t.id]);const z=Buffer.from(await packagePerformance(r).arrayBuffer());let i=0;for(const [name,bytes] of [['SU-1-performance.mid',r.midi],['SU-1-performance.sf2',r.soundfont],['READ-ME.txt',Buffer.from(r.info)]]){assert.equal(z.readUInt32LE(i),0x04034b50);const len=z.readUInt16LE(i+26),size=z.readUInt32LE(i+18);assert.equal(z.toString('utf8',i+30,i+30+len),name);assert.deepEqual(z.subarray(i+30+len,i+30+len+size),Buffer.from(bytes));i+=30+len+size;}assert.equal(z.readUInt32LE(i),0x02014b50);assert.equal(z.readUInt32LE(z.length-22),0x06054b50);if(process.env.SU1_PERFORMANCE_ZIP)writeFileSync(process.env.SU1_PERFORMANCE_ZIP,z);});
test('unchanged EK-1 v1.0.2 codec accepts paired MIDI', {skip:!process.env.SU1_EK1_MIDI},()=>{const sandbox={Uint8Array,DataView,TextDecoder};vm.createContext(sandbox);vm.runInContext(readFileSync(process.env.SU1_EK1_MIDI,'utf8'),sandbox);const r=exportPerformance(p(),t=>assets[t.id]);const parsed=sandbox.EK1MIDI.parse(r.midi);assert.equal(parsed.notes.length,4);assert(parsed.notes.every(n=>n.program===0&&n.bankMSB===0&&n.bankLSB===0&&n.channel!==9&&n.duration>=1));assert(parsed.duration>=2.95);assert.notEqual(parsed.notes[0].channel,parsed.notes[1].channel);});

test('studio kits include unprogrammed bird pads without extra MIDI hits',()=>{
  const input=p();
  const unused=tr('spare',[]);
  unused.sample={source:'soundborb',id:'bird',profile:'original'};
  input.tracks.push(unused);
  const resolve=ref=>ref.id==='bird'?assets.a:assets[ref.id];
  const regular=exportPerformance(input,resolve);
  const studio=exportPerformance(input,resolve,.5,{livePads:true});
  assert.deepEqual(studio.midi,regular.midi);
  assert(studio.soundfont.length>regular.soundfont.length);
});

test('studio backing level travels in MIDI and leaves the live kit at full level',()=>{
  const render=(master,options)=>exportPerformance(p(),ref=>assets[ref.id],master,options);
  const full=render(1,{livePads:true,separateLevel:true});
  const quiet=render(.25,{livePads:true,separateLevel:true});
  assert.deepEqual(full.soundfont,quiet.soundfont);
  assert.notDeepEqual(full.midi,quiet.midi);
  const ordinary=render(.25);
  assert.deepEqual(ordinary,render(.25,{separateLevel:false}));
  assert.notDeepEqual(ordinary.soundfont,quiet.soundfont);
});
test('performance exports only the active hits and needs no audio for grey steps',()=>{
  const x=p();
  x.storedTicks=x.lengthTicks;
  x.lengthTicks=120;
  const r=exportPerformance(x,t=>t.id==='a'?assets.a:null,1);
  const on=readMidi(r.midi).filter(e=>(e.status&240)===144);
  assert.deepEqual(on.map(e=>[e.tick,...e.data]),[[0,60,100]]);
  assert.equal(x.tracks[0].events.length,3);
});
