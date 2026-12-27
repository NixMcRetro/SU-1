/* SPDX-License-Identifier: GPL-3.0-only */
(function(){
'use strict';
const {SB1,importSampleBank,importPattern}=StepUpExchange;
const ROOT='https://mcretro.net/chirp/soundborb/';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id);
const own=(o,k)=>o&&Object.prototype.hasOwnProperty.call(o,k);
const require=(condition,message)=>{if(!condition)throw Error(message);};
function catalogue(manifest,tags){
  require(manifest?.version===4&&Array.isArray(manifest.clips)&&manifest.clips.length<=4096&&tags?.version===1&&Array.isArray(tags.categories)&&tags.clips&&Object.keys(tags.clips).length===manifest.clips.length,'Invalid SoundBorb catalogue');
  const numbers=new Set(),ids=new Set(),approved=new Map();
  require(tags.categories.length>0&&tags.categories.length<=12&&new Set(tags.categories).size===tags.categories.length&&tags.categories.every(c=>typeof c==='string'&&c.length>0&&c.length<=80),'Invalid categories');
  for(const clip of manifest.clips){
    const id=clip?.id,tag=own(tags.clips,id)?tags.clips[id]:null;
    require(validId(id)&&!ids.has(id)&&tag&&Number.isSafeInteger(tag.number)&&tag.number>0&&!numbers.has(tag.number)&&['keep','exclude'].includes(tag.disposition)&&Array.isArray(tag.categories)&&new Set(tag.categories).size===tag.categories.length&&tag.categories.every(c=>tags.categories.includes(c)),'Invalid SoundBorb classification');
    ids.add(id);numbers.add(tag.number);
    if(tag.disposition==='exclude'){require(!tag.categories.length,'Excluded recording has categories');continue;}
    require(tag.categories.length>0&&clip.src==='audio/'+id+'.mp3'&&Number.isFinite(clip.duration)&&clip.duration>0&&clip.duration<=30,'Invalid approved recording');
    const prefix='#'+String(tag.number).padStart(3,'0');
    const oldName=(prefix+' - '+tag.categories.join(' / ')).slice(0,80);
    const sound=globalThis.SoundBorbNames?.lookup(id,tag.number);
    approved.set(id,{id,number:tag.number,duration:clip.duration,name:sound?.name||oldName,
      aliases:[...(sound?.aliases||[]).map(label=>prefix+' '+label),oldName,prefix+' '+clip.collection,prefix+' '+tag.categories.join(' / ')]});
  }
  require(approved.size>0,'No approved recordings');
  return approved;
}
function validateBalanced(data,tags,approved){
  require(data?.version===1&&data.profile==='balanced'&&typeof tags.manifest_sha256==='string'&&/^[a-f0-9]{64}$/.test(tags.manifest_sha256)&&data.manifest_sha256===tags.manifest_sha256&&data.clips&&Object.keys(data.clips).length===approved.size&&[...approved.keys()].every(id=>own(data.clips,id)&&Number.isFinite(data.clips[id].gain_db)),'Balanced audio catalogue is unavailable or mismatched. Choose Original explicitly.');
}
function key(ref){return ref.profile+'-'+ref.id;}
function url(ref,approved){
  require(ref?.source==='soundborb'&&validId(ref.id)&&approved.has(ref.id)&&['original','balanced'].includes(ref.profile),'Unknown or excluded SoundBorb recording');
  return ROOT+(ref.profile==='balanced'?'audio-balanced-v1/':'audio/')+ref.id+'.mp3';
}
function bankPattern(pattern,bank,approved,profile){
  require(['original','balanced'].includes(profile),'Choose a valid audio profile');
  const next=JSON.parse(JSON.stringify(pattern));
  next.tracks=bank.slots.map((id,i)=>{const base={id:'t'+(i+1),name:id===null?'Empty slot '+String(i+1).padStart(2,'0'):approved.get(id).name,gain:.8,pan:0,mute:false,solo:false,events:[]};return id===null?{...base,type:'midi',channel:i+1,program:0}:{...base,type:'sample',sample:{source:'soundborb',id,profile}};});
  return importPattern(JSON.stringify(next));
}
async function bytes(address,limit,signal){
  const r=await fetch(address,{signal,redirect:'error',credentials:'omit',cache:'no-cache'});
  require(r.status===200,'Expected a complete SoundBorb response (HTTP 200); received '+r.status+'.');
  const reader=r.body?.getReader();require(reader,'Streaming download unavailable');
  let size=0;const chunks=[];
  try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;require(size<=limit,'SoundBorb response exceeds size limit');chunks.push(value);}}catch(e){await reader.cancel().catch(()=>{});throw e;}
  const result=new Uint8Array(size);let offset=0;for(const c of chunks){result.set(c,offset);offset+=c.length;}return result.buffer;
}
async function json(address,signal){return JSON.parse(new TextDecoder().decode(await bytes(address,1048576,signal)));}
async function loadCatalogue(signal){
  const [manifest,tags]=await Promise.all([json(SB1.manifest,signal),json(SB1.catalogue,signal)]);
  return {approved:catalogue(manifest,tags),tags};
}
async function prepare({text,pattern,profile,decode,localBytes}){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),60000);
  try{
    const {approved,tags}=await loadCatalogue(controller.signal);
    // Refresh legacy automatic labels without changing custom track names.
    let next=structuredClone(pattern);
    for(const track of next.tracks){
      if(track.sample?.source!=='soundborb')continue;
      const clip=approved.get(track.sample.id);
      if(clip?.aliases.includes(track.name))track.name=clip.name;
    }
    if(text!==undefined){const bank=importSampleBank(text,new Set(approved.keys()));next=bankPattern(pattern,bank,approved,profile);}
    const refs=next.tracks.filter(t=>t.type==='sample'&&t.sample.source==='soundborb').map(t=>t.sample);
    if(!refs.length&&text===undefined)throw Error('No SoundBorb references in this pattern.');
    for(const ref of refs)url(ref,approved);
    if(refs.some(r=>r.profile==='balanced'))validateBalanced(await json(ROOT+'loudness.json',controller.signal),tags,approved);
    const store=StepUpAssets.createAssets();
    for(const ref of refs){
      if(store.resolve({source:'local',id:key(ref)}))continue;
      const raw=await bytes(url(ref,approved),StepUpAssets.MAX_FILE,controller.signal);
      require(globalThis.crypto?.subtle,'SHA-256 unavailable');
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),v=>v.toString(16).padStart(2,'0')).join('');
      const buffer=await decode(raw);
      const expected=approved.get(ref.id).duration;
      require(Number.isFinite(buffer.duration)&&Math.abs(buffer.duration-expected)<=Math.max(.12,expected*.04),'Decoded recording '+ref.id+' has '+buffer.duration.toFixed(2)+' s, expected about '+expected.toFixed(2)+' s. Audio may be incomplete.');
      store.add(key(ref),digest,approved.get(ref.id).name,buffer,StepUpAssets.MAX_MEMORY-localBytes);
    }
    return {pattern:next,store,count:refs.length};
  }finally{clearTimeout(timeout);controller.abort();}
}
globalThis.StepUpBorb=Object.freeze({catalogue,loadCatalogue,validateBalanced,key,url,bankPattern,prepare});
})();
