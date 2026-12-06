/* SPDX-License-Identifier: GPL-3.0-only */
// Standalone SF2.01 bank: one melodic preset, twelve fixed, unlooped key slots.
(function(){
'use strict';
const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
function join(...parts){const b=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let o=0;for(const p of parts){b.set(p,o);o+=p.length;}return b;}
function le(n,size=2){const b=new Uint8Array(size),v=new DataView(b.buffer);if(size===2)v.setUint16(0,n,true);else v.setUint32(0,n,true);return b;}
const u32=n=>le(n,4),zero=n=>new Uint8Array(n);
const chunk=(id,data)=>join(ascii(id),u32(data.length),data,zero(data.length%2));
const list=(type,...chunks)=>chunk('LIST',join(ascii(type),...chunks));
const clean=s=>String(s).replace(/[^\x20-\x7e]/g,'_');
const name=s=>join(ascii(clean(s).slice(0,19)),zero(20-Math.min(19,clean(s).length)));
const ztext=s=>{const a=ascii(clean(s)+'\0');return join(a,zero(a.length%2));};
const phdr=(s,program,bank,bag)=>join(name(s),le(program),le(bank),le(bag),zero(12));
const inst=(s,bag)=>join(name(s),le(bag));
const bag=g=>join(le(g),le(0));
const gen=(op,value)=>join(le(op),le(value));
const shdr=(s,start,end,loopStart,loopEnd,rate,key,link,type)=>join(name(s),u32(start),u32(end),u32(loopStart),u32(loopEnd),u32(rate),Uint8Array.of(key,0),le(link),le(type));
function exportSoundFont(input,resolve){
  const p=StepUpExchange.importPattern(JSON.stringify(input));
  const slots=[];let samples=0,peak=0;
  for(const [slot,t] of p.tracks.entries()){
    if(t.type!=='sample')continue;
    const a=resolve(t.sample),b=a?.buffer;
    if(!b)throw Error('Attach audio for '+t.name+' before exporting the kit.');
    if(!Number.isInteger(b.sampleRate)||b.sampleRate<400||b.sampleRate>48000||!Number.isInteger(b.length)||b.length<48||b.duration>30||![1,2].includes(b.numberOfChannels))throw Error('SoundFont requires mono/stereo samples of 48 or more frames, up to 30 seconds and 48 kHz.');
    samples+=(b.length+46)*b.numberOfChannels;
    if(samples*2>64*1024*1024)throw Error('SoundFont sample data exceeds 64 MiB.');
    for(let c=0;c<b.numberOfChannels;c++)for(const x of b.getChannelData(c)){if(!Number.isFinite(x))throw Error('Invalid sample data.');peak=Math.max(peak,Math.abs(x));}
    slots.push({slot,key:60+slot,track:t,buffer:b});
  }
  if(!slots.length)throw Error('Attach at least one sample track before exporting a SoundFont.');
  const scale=1/Math.max(1,peak),pcm=zero(samples*2),view=new DataView(pcm.buffer),headers=[],bags=[],gens=[],mapping=[];let start=0;
  for(const {slot,key,track,buffer:b} of slots){
    const stereo=b.numberOfChannels===2,first=headers.length;
    mapping.push({slot:slot+1,key,name:track.name,source:{...track.sample},duration:b.length/b.sampleRate,channels:b.numberOfChannels});
    for(let c=0;c<b.numberOfChannels;c++){
      const index=headers.length,end=start+b.length,base=clean(track.name).slice(0,stereo?17:19);
      const data=b.getChannelData(c);
      for(let i=0;i<b.length;i++){const x=data[i]*scale;view.setInt16((start+i)*2,Math.round(x*(x<0?32768:32767)),true);}
      headers.push(shdr(base+(stereo?(c?' R':' L'):''),start,end,start+8,end-8,b.sampleRate,key,stereo?first+1-c:0,stereo?(c?2:4):1));
      bags.push(bag(gens.length));
      // Key range first, sampleID last. Unlooped sample at its assigned root key.
      gens.push(gen(43,key|(key<<8)),gen(33,-12000),gen(34,-12000),gen(35,-12000),gen(36,-12000),gen(37,0),gen(38,-12000),gen(54,0));
      if(stereo)gens.push(gen(17,c?500:-500));
      gens.push(gen(53,index));start=end+46;
    }
  }
  bags.push(bag(gens.length));gens.push(gen(0,0));headers.push(shdr('EOS',start,start,start,start,0,0,0,1));
  const info=list('INFO',chunk('ifil',join(le(2),le(1))),chunk('isng',ztext('EMU8000')),chunk('INAM',ztext('SU-1 Sample Kit')));
  const pdta=list('pdta',chunk('phdr',join(phdr('SU-1 Sample Kit',0,0,0),phdr('EOP',0,0,1))),chunk('pbag',join(bag(0),bag(1))),chunk('pmod',zero(10)),chunk('pgen',join(gen(41,0),gen(0,0))),chunk('inst',join(inst('SU-1 Samples',0),inst('EOI',bags.length-1))),chunk('ibag',join(...bags)),chunk('imod',zero(10)),chunk('igen',join(...gens)),chunk('shdr',join(...headers)));
  return {bytes:chunk('RIFF',join(ascii('sfbk'),info,list('sdta',chunk('smpl',pcm)),pdta)),mapping,scale};
}
globalThis.StepUpSoundFont=Object.freeze({exportSoundFont});
})();
