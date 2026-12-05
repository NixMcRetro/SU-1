/* SPDX-License-Identifier: GPL-3.0-only */
(function(){
'use strict';
const MAX_FILE=16*1024*1024, MAX_MEMORY=64*1024*1024, MAX_DURATION=30;
function inspectBuffer(buffer){
  const {duration,numberOfChannels:channels,length,sampleRate}=buffer;
  if(!Number.isFinite(duration)||duration<=0||duration>MAX_DURATION||![1,2].includes(channels)||!Number.isSafeInteger(length)||length<=0||!Number.isFinite(sampleRate)||sampleRate<=0||sampleRate>192000)throw Error('Use mono or stereo audio no longer than 30 seconds.');
  const bytes=length*channels*4;
  if(bytes>MAX_MEMORY)throw Error('Decoded sample exceeds memory limit.');
  let peak=0;
  for(let c=0;c<channels;c++)for(const x of buffer.getChannelData(c)){if(!Number.isFinite(x))throw Error('Sample contains invalid audio data.');peak=Math.max(peak,Math.abs(x));}
  return {duration,bytes,peak,buffer};
}
function createAssets(){
  const entries=new Map();let memory=0;
  function resolve(ref){if(ref.source!=='local')return null;const a=entries.get(ref.id);return a&&(!ref.sha256||a.sha256===ref.sha256)?a:null;}
  function add(id,sha256,name,buffer,budget=MAX_MEMORY){
    if(!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)||!(/^[a-f0-9]{64}$/).test(sha256))throw Error('Invalid sample reference.');
    const old=entries.get(id);if(old){if(old.sha256!==sha256)throw Error('This sample ID is already attached to different audio. Choose a new ID or unload it first.');return old;}
    const a=inspectBuffer(buffer);if(memory+a.bytes>Math.min(MAX_MEMORY,budget))throw Error('Sample memory limit reached. Unload an unused sample first.');
    const asset=Object.freeze({...a,sha256,name});entries.set(id,asset);memory+=asset.bytes;return asset;
  }
  function remove(id){const a=entries.get(id);if(a){entries.delete(id);memory-=a.bytes;}}
  return Object.freeze({resolve,add,remove,get memory(){return memory;}});
}
globalThis.StepUpAssets=Object.freeze({MAX_FILE,MAX_MEMORY,MAX_DURATION,createAssets});
})();
