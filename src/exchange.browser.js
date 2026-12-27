/* Generated from exchange.mjs by scripts/build-exchange.mjs; do not edit. SPDX-License-Identifier: GPL-3.0-only */
(function(){
"use strict";
/* SPDX-License-Identifier: GPL-3.0-only */
// Pure validation and timing primitives. No browser, network or audio side effects.
const LIMITS = Object.freeze({ bytes: 1048576, tracks: 12, steps: 64, events: 4096 });
const SB1 = Object.freeze({
  catalogue: 'https://mcretro.net/chirp/soundborb/tags.json',
  manifest: 'https://mcretro.net/chirp/soundborb/clips.json'
});
const fail = (path, reason) => { throw new TypeError(`${path}: ${reason}`); };
const object = (v, path) => { if (!v || typeof v !== 'object' || Array.isArray(v)) fail(path, 'expected object'); };
const exact = (v, required, optional, path) => {
  object(v, path);
  for (const k of required) if (!Object.prototype.hasOwnProperty.call(v,k)) fail(`${path}.${k}`, 'required');
  for (const k of Object.keys(v)) if (!required.includes(k) && !optional.includes(k)) fail(`${path}.${k}`, 'unknown field');
};
const integer = (v,min,max,p) => { if (!Number.isSafeInteger(v) || v<min || v>max) fail(p,`expected integer ${min}..${max}`); };
const number = (v,min,max,p) => { if (!Number.isFinite(v) || v<min || v>max) fail(p,`expected number ${min}..${max}`); };
const id = (v,p) => { if(typeof v !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v)) fail(p,'invalid portable ID'); };
const boolean = (v,p) => { if(typeof v !== 'boolean') fail(p,'expected boolean'); };
const choice = (v,options,p) => { if(!options.includes(v)) fail(p,'unsupported value'); };
function parseJSON(text) {
  if(typeof text !== 'string' || new TextEncoder().encode(text).length > LIMITS.bytes) fail('file','expected JSON text of at most 1 MiB');
  return JSON.parse(text);
}
function importSampleBank(text, approvedIds) {
  if (!(approvedIds instanceof Set)) fail('catalogue','approved recording ID set required');
  const v=parseJSON(text);
  exact(v,['format','version','catalogue','manifest','slots'],[],'bank');
  choice(v.format,['soundborb-sample-bank'],'bank.format');
  choice(v.version,[1],'bank.version');
  choice(v.catalogue,[SB1.catalogue],'bank.catalogue');
  choice(v.manifest,[SB1.manifest],'bank.manifest');
  if(!Array.isArray(v.slots)||v.slots.length!==12) fail('bank.slots','expected 12 ordered slots');
  v.slots.forEach((s,i)=>{if(s===null)return; id(s,`slots[${i}]`);if(!approvedIds.has(s)) fail(`slots[${i}]`,'unknown or excluded recording');});
  return v;
}
// Swing delays exact odd grid positions. Off-grid events stay where authored.
// Delay is rounded to an integer tick; MIDI duration is preserved.
function playbackTick(tick,stepTicks,swing) {
  return tick%stepTicks===0 && (tick/stepTicks)%2===1 ? tick+Math.round(stepTicks*swing) : tick;
}
function importPattern(text) {
  const p=parseJSON(text);
  exact(p,['format','version','ppqn','tempo','timeSignature','lengthTicks','stepTicks','swing','tracks'],['storedTicks'],'pattern');
  choice(p.format,['stepup-pattern'],'format'); choice(p.version,[1],'version'); choice(p.ppqn,[480],'ppqn');
  number(p.tempo,30,300,'tempo'); number(p.swing,0,.5,'swing');
  // Initial contract supports 4/4, sixteenth-note steps only.
  if(!Array.isArray(p.timeSignature)||p.timeSignature.length!==2||p.timeSignature[0]!==4||p.timeSignature[1]!==4) fail('timeSignature','initial contract supports 4/4');
  choice(p.stepTicks,[120],'stepTicks'); integer(p.lengthTicks,120,120*LIMITS.steps,'lengthTicks');
  if(p.lengthTicks%p.stepTicks!==0) fail('lengthTicks','must align to steps');
  // Shortening a loop never changes the authored event positions or note lengths.
  if ('storedTicks' in p) {
    integer(p.storedTicks,p.lengthTicks+1,p.stepTicks*LIMITS.steps,'storedTicks');
    if (p.storedTicks%p.stepTicks) fail('storedTicks','must align to steps');
  }
  const end=p.storedTicks??p.lengthTicks;
  if(!Array.isArray(p.tracks)||p.tracks.length>LIMITS.tracks) fail('tracks','expected at most 12 tracks');
  let count=0;const ids=new Set();
  p.tracks.forEach((t,i)=>{
    const path=`tracks[${i}]`;object(t,path);choice(t.type,['sample','midi'],`${path}.type`);
    exact(t,['id','name','type','gain','pan','mute','solo','events',...(t.type==='sample'?['sample']:['channel','program'])],[],path);
    id(t.id,`${path}.id`);if(ids.has(t.id)) fail(`${path}.id`,'duplicate track ID');ids.add(t.id);
    if(typeof t.name!=='string'||!t.name.trim()||t.name.length>80)fail(`${path}.name`,'expected 1..80 characters');
    number(t.gain,0,1,`${path}.gain`);number(t.pan,-1,1,`${path}.pan`);boolean(t.mute,`${path}.mute`);boolean(t.solo,`${path}.solo`);
    if(t.type==='sample') {
      object(t.sample,`${path}.sample`);choice(t.sample.source,['soundborb','local'],`${path}.sample.source`);
      if(t.sample.source==='soundborb'){exact(t.sample,['source','id','profile'],[],`${path}.sample`);choice(t.sample.profile,['original','balanced'],`${path}.sample.profile`);}
      else {exact(t.sample,['source','id'],['sha256'],`${path}.sample`);if(Object.prototype.hasOwnProperty.call(t.sample,'sha256')&&(typeof t.sample.sha256!=='string'||!(/^[a-f0-9]{64}$/).test(t.sample.sha256)))fail(`${path}.sample.sha256`,'invalid SHA-256');}
      id(t.sample.id,`${path}.sample.id`);
    }else{integer(t.channel,1,16,`${path}.channel`);integer(t.program,0,127,`${path}.program`);}
    if(!Array.isArray(t.events)||(count+=t.events.length)>LIMITS.events)fail(`${path}.events`,'event limit exceeded');
    t.events.forEach((e,j)=>{
      const ep=`${path}.events[${j}]`;exact(e,t.type==='sample'?['tick','velocity']:['tick','velocity','note','gateTicks'],t.type==='sample'?['generated']:[],ep);
      if ('generated' in e) boolean(e.generated,`${ep}.generated`);
      integer(e.tick,0,end-1,`${ep}.tick`);integer(e.velocity,1,127,`${ep}.velocity`);
      if(t.type==='midi'){integer(e.note,0,127,`${ep}.note`);integer(e.gateTicks,1,end,`${ep}.gateTicks`);if(playbackTick(e.tick,p.stepTicks,p.swing)+e.gateTicks>end)fail(ep,'note crosses pattern boundary after swing');}
    });
    t.events.sort((a,b)=>a.tick-b.tick);
  });
  return p;
}
// Playback, exports and the studio summary all use the same loop boundary.
// Leave the saved pattern intact, including any gate crossing the loop end.
function activePattern(pattern) {
  if (!pattern.storedTicks) return pattern;
  const {storedTicks,...loop}=pattern;
  loop.tracks=pattern.tracks.map(track=>{
    let events=track.events.filter(e=>e.tick<loop.lengthTicks);
    if (track.type==='midi') events=events.map(e=>{
      const remaining=loop.lengthTicks-playbackTick(e.tick,loop.stepTicks,loop.swing);
      return e.gateTicks>remaining ? {...e,gateTicks:remaining} : e;
    });
    return {...track,events};
  });
  return loop;
}
function resolveSoundBorbReferences(pattern,approvedIds){
  if(!(approvedIds instanceof Set))fail('catalogue','approved recording ID set required');
  for(const t of pattern.tracks)if(t.type==='sample'&&t.sample.source==='soundborb'&&!approvedIds.has(t.sample.id))fail(`track ${t.id}`,'unknown or excluded recording');
  return pattern;
}

// Input is a validated pattern. Resolve audible samples against an explicit
// local asset store; never fetch or silently omit an unresolved reference.
function previewPlan(pattern, resolveSample = () => null) {
  pattern=activePattern(pattern);
  const secondsPerTick=60/(pattern.tempo*pattern.ppqn);
  const solo=pattern.tracks.some(t=>t.solo);
  const events=[];
  for(const t of pattern.tracks){
    if(t.mute||(solo&&!t.solo)||t.gain===0)continue;
    if(!t.events.length)continue;
    let asset=null;
    if(t.type==='sample'){
      asset=resolveSample(t.sample);
      if(!asset||!Number.isFinite(asset.duration)||asset.duration<=0||asset.duration>30)throw new Error(`Unresolved sample on ${t.name}: ${t.sample.id}. Load the matching audio or mute the track.`);
    }
    for(const e of t.events)events.push({time:playbackTick(e.tick,pattern.stepTicks,pattern.swing)*secondsPerTick,duration:asset?asset.duration:e.gateTicks*secondsPerTick,...(asset?{asset}:{note:e.note}),velocity:e.velocity,gain:t.gain,pan:t.pan});
  }
  events.sort((a,b)=>a.time-b.time);
  if(events.length>512)throw new Error('Preview supports at most 512 audible events per pattern.');
  return {duration:pattern.lengthTicks*secondsPerTick,stepDuration:pattern.stepTicks*secondsPerTick,events};
}
function previewWindow(plan,from,to){
  if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||to<from||to-from>1)throw new RangeError('Invalid preview window');
  const result=[];
  for(let cycle=Math.floor(from/plan.duration);cycle<=Math.floor(to/plan.duration);cycle++){
    const base=cycle*plan.duration;
    for(const event of plan.events){const time=base+event.time;if(time>=from&&time<to)result.push({...event,time});}
  }
  return result;
}

  globalThis.StepUpExchange=Object.freeze({LIMITS,SB1,parseJSON,importSampleBank,playbackTick,importPattern,activePattern,resolveSoundBorbReferences,previewPlan,previewWindow});
})();
