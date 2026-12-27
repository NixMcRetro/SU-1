/* SPDX-License-Identifier: GPL-3.0-only */
(function(){
'use strict';
const {activePattern,importPattern,playbackTick,previewPlan}=StepUpExchange;
const channels=Array.from({length:16},(_,i)=>i).filter(i=>i!==9);
const enc=new TextEncoder();
const be=(v,n)=>Array.from({length:n},(_,i)=>(v>>>((n-i-1)*8))&255);
function vlq(n){if(!Number.isInteger(n)||n<0||n>0xfffffff)throw Error('Invalid MIDI delta.');const a=[n&127];while((n=Math.floor(n/128))>0)a.unshift((n&127)|128);return a;}
function chunk(name,bytes){return [...enc.encode(name),...be(bytes.length,4),...bytes];}
function midi(p,notes,us,tail,expression){
  const events=[],add=(tick,order,...bytes)=>events.push({tick,order,bytes});
  add(0,0,255,81,3,...be(us,3));add(0,0,255,88,4,4,2,24,8);
  for(const c of new Set(notes.map(n=>n.channel))){
    for(const [cc,val] of [[0,0],[32,0],[7,127],[10,64],[11,expression],[91,0],[93,0]])add(0,1,0xb0|c,cc,val);
    add(0,1,0xc0|c,0);
  }
  for(const n of notes){add(n.start,3,0x90|n.channel,n.key,n.velocity);add(n.end,2,0x80|n.channel,n.key,0);}
  events.sort((a,b)=>a.tick-b.tick||a.order-b.order);
  const body=[];let last=0;
  for(const e of events){body.push(...vlq(e.tick-last),...e.bytes);last=e.tick;}
  body.push(...vlq(Math.max(p.lengthTicks,last+tail)-last),255,47,0);
  return Uint8Array.from([...chunk('MThd',[0,0,0,1,...be(p.ppqn,2)]),...chunk('MTrk',body)]);
}
// Bake preview gain, master, equal-power StereoPanner and short edge fades
// into a separate stereo buffer. Original assets are read only.
function mixedBuffer(b,gain,pan){
  const l=b.getChannelData(0),r=b.numberOfChannels===2?b.getChannelData(1):null;
  const out=[new Float32Array(b.length),new Float32Array(b.length)];
  const angle=r?(pan<=0?(pan+1)*Math.PI/2:pan*Math.PI/2):(pan+1)*Math.PI/4;
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const attack=Math.min(.003,b.duration*.3)*b.sampleRate,release=Math.min(.005,b.duration*.3)*b.sampleRate;
  for(let i=0;i<b.length;i++){
    const g=gain*Math.min(1,i/attack,(b.length-i)/release);
    if(!r){out[0][i]=l[i]*cos*g;out[1][i]=l[i]*sin*g;}
    else if(pan<=0){out[0][i]=(l[i]+r[i]*cos)*g;out[1][i]=r[i]*sin*g;}
    else{out[0][i]=l[i]*cos*g;out[1][i]=(r[i]+l[i]*sin)*g;}
  }
  return {sampleRate:b.sampleRate,length:b.length,duration:b.length/b.sampleRate,numberOfChannels:2,getChannelData:c=>out[c]};
}
function exportPerformance(input,resolve,master=.5,{livePads=false,separateLevel=false}={}){
  if(!Number.isFinite(master)||master<=0||master>1)throw Error('Set a non-zero master volume before exporting.');
  const p=activePattern(importPattern(JSON.stringify(input))),solo=p.tracks.some(t=>t.solo);
  const audible=t=>!t.mute&&(!solo||t.solo)&&t.gain>0&&t.events.length>0;
  if(p.tracks.some(t=>t.type==='midi'&&audible(t)))throw Error('Performance export currently supports sample tracks only. Mute MIDI-note tracks or export them separately.');
  const assets=new Map(),mapping=[],notes=[],kit=structuredClone(p);
  let frames=0;
  for(const [slot,t] of p.tracks.entries()){
    // The studio keyboard can play unused pads without adding notes to the backing.
    if(t.type!=='sample'||(!audible(t)&&!(livePads&&t.sample.source==='soundborb')))continue;
    const a=resolve(t.sample),b=a?.buffer;
    if(!b)throw Error('Attach audio for '+t.name+' before exporting the performance.');
    if(!Number.isInteger(b.sampleRate)||b.sampleRate<400||b.sampleRate>48000||!Number.isInteger(b.length)||b.length<48||b.length/b.sampleRate>30||![1,2].includes(b.numberOfChannels))throw Error('Performance requires mono/stereo samples of 48 or more frames, up to 30 seconds and 48 kHz.');
    if(!Number.isFinite(a.peak)||a.peak<0||Math.abs(a.duration-b.length/b.sampleRate)>1e-6)throw Error('Invalid decoded sample metadata.');
    frames+=b.length+46;if(frames*8>64*1024*1024)throw Error('Performance stereo buffer budget exceeds 64 MiB.');
    assets.set(t.id,a);
  }
  if(!p.tracks.some(audible))throw Error('No audible sample steps to export.');
  const plan=StepUpPreview.mixPlan(previewPlan(p,ref=>{
    const t=p.tracks.find(t=>t.type==='sample'&&audible(t)&&JSON.stringify(t.sample)===JSON.stringify(ref));
    return assets.get(t?.id);
  }));
  // In the studio, live keys share this bank with the backing. Put the
  // overlap allowance and master level on the MIDI channels alone. The
  // SoundFont expression controller has a quadratic amplitude response.
  const mix=plan.mixScale*master;
  const expression=separateLevel?Math.max(1,Math.round(127*Math.sqrt(mix))):127;
  const us=Math.round(60000000/p.tempo),secondsPerTick=us/(p.ppqn*1e6);
  // Keep the note held beyond the natural sample end to accommodate ordinary
  // scheduler jitter. Extra channels prevent EK-1 same-key replacement.
  const guard=Math.ceil(.05/secondsPerTick),buffers=new Map();
  for(const [slot,t] of p.tracks.entries()){
    const a=assets.get(t.id);
    if(!a){kit.tracks[slot]={id:t.id,name:t.name,type:'midi',channel:1,program:0,gain:0,pan:0,mute:true,solo:false,events:[]};continue;}
    const b=a.buffer,key=60+slot,id='performance-slot-'+(slot+1);
    const baseGain=(a.peak>0?Math.min(4,.45/a.peak):0)*t.gain*(separateLevel?1:mix);
    buffers.set(id,{buffer:mixedBuffer(b,baseGain,t.pan)});
    kit.tracks[slot]={...t,sample:{source:'local',id}};
    if(!audible(t))continue;
    const ends=new Map(),used=new Set(),preferred=channels[slot];
    const ordered=[preferred,...channels.filter(c=>c!==preferred)];
    for(const e of t.events.map(e=>({...e,start:playbackTick(e.tick,p.stepTicks,p.swing)})).sort((a,b)=>a.start-b.start)){
      const c=ordered.find(c=>(ends.get(c)??-1)<=e.start);
      if(c===undefined)throw Error('Too many overlapping hits on '+t.name+' for 15 melodic MIDI channels.');
      const end=e.start+Math.ceil((b.length/b.sampleRate)/secondsPerTick)+guard;
      ends.set(c,end);used.add(c);notes.push({start:e.start,end,key,channel:c,velocity:e.velocity});
    }
    mapping.push({slot:slot+1,key,track:t.name,source:{...t.sample},duration:b.length/b.sampleRate,channels:[...used].map(c=>c+1),gain:t.gain,pan:t.pan});
  }
  const sf=StepUpSoundFont.exportSoundFont(kit,ref=>buffers.get(ref.id));
  const mid=midi(p,notes,us,guard,expression);
  const info=['StepUp SU-1 - Matching Performance','Load SU-1-performance.sf2 and SU-1-performance.mid together in EK-1, using Original instruments and original tempo.','One pattern cycle plus full final sample tails; MIDI loop repeats the entire extended file, not the original grid.','Sample-only performance. MIDI velocities retained; synthesiser velocity response, effects, output trim, envelopes and scheduling may differ.',separateLevel?'Master and preview scaling applied via MIDI expression.':'Mixer gain, pan, master, preview peak scaling and edge fades baked into stereo PCM; do not apply these again.','Bank 0 / program 0. Overlapping hits may use extra melodic channels; no channel 10.','Original sample files and JSON unchanged. PCM is 16-bit.','Tempo: '+p.tempo+' BPM; swing: '+p.swing+'; master: '+master+'; mix scale: '+plan.mixScale,'','Slot mapping:',...mapping.map(m=>JSON.stringify(m))].join('\n')+'\n';
  return {midi:mid,soundfont:sf.bytes,mapping,notes,info,scale:sf.scale};
}
// Standard uncompressed ZIP (CRC-32, local headers, central directory, EOCD).
function crc32(bytes){let crc=0xffffffff;for(const x of bytes){crc^=x;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function zip(entries){
  const locals=[],central=[];let offset=0,centralSize=0;
  for(const [name,data] of entries){
    const n=enc.encode(name),crc=crc32(data),h=new Uint8Array(30+n.length),v=new DataView(h.buffer);
    v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,n.length,true);h.set(n,30);
    const c=new Uint8Array(46+n.length),w=new DataView(c.buffer);
    w.setUint32(0,0x02014b50,true);w.setUint16(4,20,true);w.setUint16(6,20,true);w.setUint16(14,33,true);w.setUint32(16,crc,true);w.setUint32(20,data.length,true);w.setUint32(24,data.length,true);w.setUint16(28,n.length,true);w.setUint32(42,offset,true);c.set(n,46);
    locals.push(h,data);central.push(c);offset+=h.length+data.length;centralSize+=c.length;
  }
  const end=new Uint8Array(22),v=new DataView(end.buffer);
  v.setUint32(0,0x06054b50,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
  return new Blob([...locals,...central,end],{type:'application/zip'});
}
function packagePerformance(r){return zip([['SU-1-performance.mid',r.midi],['SU-1-performance.sf2',r.soundfont],['READ-ME.txt',enc.encode(r.info)]]);}
globalThis.StepUpPerformance=Object.freeze({exportPerformance,packagePerformance});
})();
