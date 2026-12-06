/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;
await import('../src/preview.js');await import('../src/soundfont-export.js');await import('../src/performance-export.js');
const {exportPerformance}=StepUpPerformance;
const track=(id,events=[{tick:0,velocity:127}])=>({id,name:id,type:'sample',sample:{source:'local',id},gain:.5,pan:0,mute:false,solo:false,events});
const pattern=tracks=>({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:0,tracks});
const asset=(values,length=801,rate=8000)=>{const data=values.map(v=>Float32Array.from({length},()=>v));return {peak:Math.max(...values.map(Math.abs)),duration:length/rate,buffer:{sampleRate:rate,length,duration:length/rate,numberOfChannels:data.length,getChannelData:c=>data[c]}};};
function chunks(b,start,end){const result={};while(start<end){const id=b.toString('ascii',start,start+4),n=b.readUInt32LE(start+4),at=start+8;assert(at+n<=end);if(id==='LIST')result[b.toString('ascii',at,at+4)]=chunks(b,at+4,at+n);else result[id]=b.subarray(at,at+n);start=at+n+(n%2);}assert.equal(start,end);return result;}
function pcm(r){const b=Buffer.from(r.soundfont),c=chunks(b,12,b.length),h=c.pdta.shdr;return Array.from({length:h.length/46-1},(_,i)=>{const o=i*46,start=h.readUInt32LE(o+20),end=h.readUInt32LE(o+24);return {key:h[o+40],length:end-start,rate:h.readUInt32LE(o+36),link:h.readUInt16LE(o+42),type:h.readUInt16LE(o+44),at:j=>c.sdta.smpl.readInt16LE((start+j)*2)/32768};});}
const close=(a,b)=>assert(Math.abs(a-b)<.00007,`${a} != ${b}`);
test('independent PCM oracle: stereo channel routing, mono equal-power pan, gain, master and fades',()=>{
 const a=asset([.1,-.2]),mono=asset([.2]),g=.45/.2*.5*.5,q=Math.SQRT1_2;
 for(const [pan,left,right] of [[-1,-.1,0],[-.5,.1-.2*q,-.2*q],[0,.1,-.2],[.5,.1*q,-.2+.1*q],[1,0,-.1]]){
  const t={...track('a'),pan},r=exportPerformance(pattern([t]),()=>a,.5),[l,h]=pcm(r);assert.equal(r.scale,1);assert.deepEqual([l.key,h.key,l.link,h.link,l.type,h.type],[60,60,1,0,4,2]);assert.equal(l.length,801);assert.equal(h.rate,8000);
  for(const [sample,expected] of [[l,left*g],[h,right*g]]){close(sample.at(0),0);close(sample.at(12),expected*.5);close(sample.at(400),expected);close(sample.at(781),expected*.5);close(sample.at(800),expected/40);}
 }
 for(const [pan,l,h] of [[-1,1,0],[0,q,q],[1,0,1]]){const r=exportPerformance(pattern([{...track('a'),pan}]),()=>mono,.5),s=pcm(r);close(s[0].at(400),.2*g*l);close(s[1].at(400),.2*g*h);}
 assert.equal(a.buffer.getChannelData(0)[400],Math.fround(.1));assert.equal(a.buffer.getChannelData(1)[400],Math.fround(-.2));
});
test('overlap mix normalisation, sparse slots, mute, zero gain and MIDI velocity retention',()=>{
 const a=asset([.2,-.2]),active={...track('a',[{tick:0,velocity:127},{tick:0,velocity:127},{tick:480,velocity:64}]),gain:1};
 const r=exportPerformance(pattern([{...track('muted'),mute:true},{...track('zero'),gain:0},active]),ref=>{assert.equal(ref.id,'a');return a;},1);
 assert.deepEqual(r.mapping.map(m=>[m.slot,m.key]),[[3,62]]);assert.deepEqual(r.notes.map(n=>n.velocity),[127,127,64]);assert.notEqual(r.notes[0].channel,r.notes[1].channel);
 const expectedScale=.6/(2*.45*2);const [l,h]=pcm(r);close(l.at(400),.45*expectedScale);close(h.at(400),-.45*expectedScale);assert.equal(r.scale,1);
});
test('fractional tempo, swing extremes and decoded frame duration determine held gates',()=>{
 const a=asset([.2],801,8000);for(const tempo of [30,123.45,300])for(const swing of [0,.25,.5]){
  const p={...pattern([track('a',[{tick:120,velocity:33},{tick:1800,velocity:111}])]),tempo,swing},r=exportPerformance(p,()=>a),secondsPerTick=Math.round(60000000/tempo)/480000000;
  assert.deepEqual(r.notes.map(n=>n.start),[120+Math.round(120*swing),1800+Math.round(120*swing)]);
  for(const n of r.notes){const held=(n.end-n.start)*secondsPerTick;assert(held>=801/8000+.05-1e-12);assert(held<801/8000+.05+2*secondsPerTick+1e-12);}
  assert.deepEqual(r.notes.map(n=>n.velocity),[33,111]);assert.equal(pcm(r)[0].length,801);
 }
});
