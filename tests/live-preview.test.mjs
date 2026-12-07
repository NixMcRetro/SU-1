/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;
await import('../src/preview.js');

const sample={duration:.6,peak:.2,buffer:{numberOfChannels:1}};
const track=(id,events)=>({id,name:id,type:'midi',channel:1,program:0,gain:1,pan:0,mute:false,solo:false,events});
const note=tick=>({tick,note:60,velocity:127,gateTicks:60});
const pattern=()=>({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:480,stepTicks:120,swing:0,tracks:[
  {id:'sample',name:'Sample',type:'sample',sample:{source:'local',id:'s'},gain:1,pan:0,mute:false,solo:false,events:[{tick:0,velocity:127}]},
  track('note',[])
]});
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,'Expected '+b+'; got '+a);

async function harness(fn){
  let clock=0,pump,paint;const starts=[],stops=[],levels=[],positions=[],states=[];
  const originals={AudioContext:globalThis.AudioContext,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,requestAnimationFrame:globalThis.requestAnimationFrame,cancelAnimationFrame:globalThis.cancelAnimationFrame};
  const node=()=>({connect(){},disconnect(){}});
  const param=()=>({value:0,setValueAtTime(){},linearRampToValueAtTime(v){levels.push(v);},setTargetAtTime(){}});
  const voice=type=>({...node(),frequency:{value:0},start(when){starts.push({type,when});},stop(when){stops.push({type,when});}});
  globalThis.AudioContext=class{
    state='running';get currentTime(){return clock;}async resume(){}addEventListener(){}
    createGain(){return {...node(),gain:param()};}createStereoPanner(){return {...node(),pan:{value:0}};}
    createAnalyser(){return {...node(),fftSize:32,getFloatTimeDomainData(){}};}
    createBufferSource(){return voice('sample');}createOscillator(){return voice('note');}
  };
  globalThis.setInterval=f=>{pump=f;return 1;};globalThis.clearInterval=()=>{pump=null;};
  globalThis.requestAnimationFrame=f=>{paint=f;return 1;};globalThis.cancelAnimationFrame=()=>{paint=null;};
  const preview=StepUpPreview.createPreview(s=>states.push(s),p=>positions.push(p),()=>{},ref=>ref.id==='s'?sample:null);
  const advance=target=>{while(clock+1e-9<target){clock=Math.min(target,clock+.025);pump?.();paint?.();}};
  try{await fn({preview,advance,starts,stops,levels,positions,states});}finally{preview.stop();Object.assign(globalThis,originals);}
}
test('live tempo and step edits preserve committed starts, clock and sample tail',async()=>harness(async({preview,advance,starts,stops,states,positions})=>{
  const p=pattern();await preview.play(p);advance(.10);
  near(starts[0].when,.06);near(stops[0].when,.66);
  const elapsed=preview.elapsed;
  p.tempo=60;p.tracks[1].events=[note(240)];
  assert.equal(preview.revise(p),false);assert(preview.pending);
  advance(.32);assert.equal(preview.state,'playing');assert(!preview.pending);
  near(starts.find(x=>x.type==='note').when,.31);
  assert.equal(stops.filter(x=>x.type==='sample').length,1);
  near(stops[0].when,.66);assert(preview.elapsed>elapsed);assert.equal(positions.at(-1),2);
  advance(.9);near(starts.filter(x=>x.type==='sample')[1].when,.81);
  assert.deepEqual(states,['starting','playing']);
}));
test('length edit commits at old loop boundary, newest pending edits win, pause is editable',async()=>harness(async({preview,advance,starts,states})=>{
  const p=pattern();await preview.play(p);advance(.10);
  p.lengthTicks=960;p.tracks[1].events=[note(0)];assert(preview.revise(p));
  p.tracks[1].events=[note(120)];assert(preview.revise(p));
  advance(.55);assert(preview.pending);assert(!starts.some(x=>x.type==='note'));
  advance(.72);assert(!preview.pending);near(starts.find(x=>x.type==='note').when,.685);
  const elapsed=preview.elapsed;preview.pause();assert.equal(preview.state,'paused');
  p.tracks[0].mute=true;p.tracks[1].mute=true;preview.revise(p);await preview.play(p);
  advance(1);assert.equal(preview.state,'playing');assert(preview.elapsed>elapsed);
  assert.deepEqual(states,['starting','playing','paused','starting','playing']);
}));
test('unresolved live edit is rejected without changing the current plan',async()=>harness(async({preview,advance,starts})=>{
  const p=pattern();await preview.play(p);advance(.1);p.tracks[0].sample.id='missing';
  assert.throws(()=>preview.revise(p),/Unresolved sample/);assert(!preview.pending);
  advance(.6);near(starts.filter(x=>x.type==='sample')[1].when,.56);
}));
