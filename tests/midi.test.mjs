/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;await import('../src/midi-export.js');
const {exportMidi}=StepUpMidi;
const track=(i=1)=>({id:'t'+i,name:'Track '+i,type:'midi',channel:i,program:4,gain:.8,pan:-1,mute:false,solo:false,events:[{tick:0,note:60,velocity:100,gateTicks:60},{tick:120,note:62,velocity:90,gateTicks:120}]});
const pattern=()=>({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:.5,tracks:[track()]});
function decode(bytes){
 const b=Buffer.from(bytes);assert.equal(b.toString('ascii',0,4),'MThd');assert.equal(b.readUInt32BE(4),6);assert.equal(b.readUInt16BE(8),0);assert.equal(b.readUInt16BE(10),1);assert.equal(b.readUInt16BE(12),480);assert.equal(b.toString('ascii',14,18),'MTrk');assert.equal(b.readUInt32BE(18),b.length-22);
 let i=22,tick=0;const out=[];function variable(){let n=0,v;do{assert(i<b.length);v=b[i++];n=n*128+(v&127);}while(v&128);return n;}
 while(i<b.length){tick+=variable();const status=b[i++];if(status===255){const meta=b[i++],len=variable();out.push({tick,status,meta,data:[...b.subarray(i,i+len)]});i+=len;}else{const len=(status&240)===192?1:2;out.push({tick,status,data:[...b.subarray(i,i+len)]});i+=len;}}
 return out;
}
test('SMF header, tempo, meter, program, CCs, swung timing, gate and trailing silence',()=>{const p=pattern(),before=JSON.stringify(p),r=exportMidi(p),a=decode(r.bytes);assert.equal(JSON.stringify(p),before);assert.equal(r.notes,2);assert.deepEqual(a.filter(e=>e.meta===81)[0].data,[7,161,32]);assert.deepEqual(a.filter(e=>e.meta===88)[0].data,[4,2,24,8]);assert.deepEqual(a.find(e=>e.status===192).data,[4]);assert.deepEqual(a.filter(e=>e.status===176).map(e=>e.data),[[7,102],[10,0]]);assert.deepEqual(a.filter(e=>e.status===144).map(e=>[e.tick,...e.data]),[[0,60,100],[180,62,90]]);assert.deepEqual(a.filter(e=>e.status===128).map(e=>e.tick),[60,300]);assert.deepEqual(a.at(-1),{tick:1920,status:255,meta:47,data:[]});});
test('off before repeated on at same tick',()=>{const p=pattern();p.swing=0;p.tracks[0].events=[{tick:0,note:60,velocity:100,gateTicks:120},{tick:120,note:60,velocity:80,gateTicks:60}];assert.deepEqual(decode(exportMidi(p).bytes).filter(e=>e.tick===120).map(e=>e.status),[128,144]);});
test('reject same pitch overlap and channel conflicts',()=>{const p=pattern();p.tracks[0].events[0].gateTicks=300;p.tracks[0].events[1].note=60;assert.throws(()=>exportMidi(p),/Overlapping/);const q=pattern();q.tracks.push({...track(2),channel:1});assert.throws(()=>exportMidi(q),/shared/);});
test('mute solo zero gain and samples are excluded',()=>{const p=pattern();p.tracks.push({...track(2),mute:true},{...track(3),gain:0},{...track(10),solo:true},{id:'s',name:'Borb',type:'sample',sample:{source:'soundborb',id:'beep-boop-001',profile:'original'},gain:1,pan:0,mute:false,solo:false,events:[{tick:0,velocity:100}]});const r=exportMidi(p);assert.equal(r.notes,2);assert.equal(r.omitted,1);assert.equal(r.percussion,true);assert.equal(decode(r.bytes).filter(e=>(e.status&240)===144).every(e=>e.status===153),true);});
test('no silent or sample-only MIDI file',()=>{const p=pattern();p.tracks[0].mute=true;assert.throws(()=>exportMidi(p),/No audible MIDI/);});
test('MIDI skips grey steps and clips the swung note at the active end',()=>{
  const p=pattern();
  p.storedTicks=p.lengthTicks;
  p.lengthTicks=240;
  p.tracks[0].events.push({...p.tracks[0].events[0],tick:240});
  const before=structuredClone(p);
  const notes=decode(exportMidi(p).bytes);
  assert.deepEqual(notes.filter(e=>e.status===128).map(e=>e.tick),[60,240]);
  assert.deepEqual(p,before);
});
