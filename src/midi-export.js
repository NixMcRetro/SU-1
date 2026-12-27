/* SPDX-License-Identifier: GPL-3.0-only */
(function(){
'use strict';
const {activePattern,importPattern,playbackTick}=StepUpExchange;
const be=(v,n)=>Array.from({length:n},(_,i)=>(v>>>((n-i-1)*8))&255);
function vlq(n){const a=[n&127];while((n=Math.floor(n/128))>0)a.unshift((n&127)|128);return a;}
const chunk=(name,bytes)=>[...new TextEncoder().encode(name),...be(bytes.length,4),...bytes];
function exportMidi(input){
  const p=activePattern(importPattern(JSON.stringify(input))),solo=p.tracks.some(t=>t.solo);
  const audible=t=>!t.mute&&(!solo||t.solo)&&t.gain>0&&t.events.length>0;
  const tracks=p.tracks.filter(t=>t.type==='midi'&&audible(t));
  const omitted=p.tracks.filter(t=>t.type==='sample'&&t.events.length).length;
  if(!tracks.length)throw Error('No audible MIDI notes to export. Sample audio cannot be stored in MIDI.');
  const channels=new Set(),events=[];
  const add=(tick,order,...bytes)=>events.push({tick,order,bytes});
  add(0,0,255,81,3,...be(Math.round(60000000/p.tempo),3));
  add(0,0,255,88,4,4,2,24,8);
  let notes=0;
  for(const t of tracks){
    const c=t.channel-1;
    if(channels.has(c))throw Error('MIDI channel '+t.channel+' is shared by active tracks. Assign unique channels before exporting.');
    channels.add(c);
    add(0,1,0xc0|c,t.program);
    add(0,1,0xb0|c,7,Math.round(t.gain*127));
    add(0,1,0xb0|c,10,Math.round((t.pan+1)*63.5));
    const ends=new Map();
    const scheduled=t.events.map(e=>({...e,start:playbackTick(e.tick,p.stepTicks,p.swing)})).sort((a,b)=>a.start-b.start);
    for(const e of scheduled){
      if((ends.get(e.note)??-1)>e.start)throw Error('Overlapping MIDI note '+e.note+' on channel '+t.channel+'. Shorten or remove the overlapping notes before exporting.');
      ends.set(e.note,e.start+e.gateTicks);
      add(e.start,3,0x90|c,e.note,e.velocity);
      add(e.start+e.gateTicks,2,0x80|c,e.note,0);
      notes++;
    }
  }
  events.sort((a,b)=>a.tick-b.tick||a.order-b.order);
  const body=[];let last=0;
  for(const e of events){body.push(...vlq(e.tick-last),...e.bytes);last=e.tick;}
  body.push(...vlq(p.lengthTicks-last),255,47,0);
  const bytes=new Uint8Array([...chunk('MThd',[0,0,0,1,...be(p.ppqn,2)]),...chunk('MTrk',body)]);
  return {bytes,notes,omitted,percussion:channels.has(9)};
}
globalThis.StepUpMidi=Object.freeze({exportMidi});
})();
