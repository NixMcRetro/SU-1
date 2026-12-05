/* SPDX-License-Identifier: GPL-3.0-only */
// Generic MIDI-note preview and decoded local sample one-shots.
(function(){
'use strict';
const {previewPlan,previewWindow}=globalThis.StepUpExchange;
const VOICES=32, LOOKAHEAD=.12, MIN_LEAD=.012;
// Compute a conservative bound on repeating voices, including tails from earlier
// cycles. Stereo panning can sum two channels; bound each by twice the source peak.
function mixPlan(plan){
  let baseline=0,maximum=0;const edges=[];
  const events=plan.events.map(e=>{
    const peak=e.asset?e.asset.peak:1;
    const gain=(e.asset?(peak>0?Math.min(4,.45/peak):0):.30)*e.gain*e.velocity/127;
    const weight=gain*peak*(e.asset?.buffer?.numberOfChannels===2?2:1);
    const full=Math.floor(e.duration/plan.duration),rest=e.duration-full*plan.duration;
    baseline+=full*weight;
    if(rest>0){
      const end=e.time+rest;
      edges.push([e.time,weight]);
      if(end>plan.duration){baseline+=weight;edges.push([end-plan.duration,-weight]);}
      else edges.push([end,-weight]);
    }
    return {...e,outputGain:gain};
  });
  let sum=baseline;maximum=sum;
  edges.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const [,change] of edges){sum+=change;maximum=Math.max(maximum,sum);}
  const scale=maximum>0?Math.min(1,.60/maximum):1;
  return {...plan,events:events.map(e=>({...e,outputGain:e.outputGain*scale})),mixScale:scale};
}
function createPreview(onState,onPosition,onNotice,resolveSample,onDropped=()=>{},onMeter=()=>{}){
  let ctx,master,analyser,plan,state='stopped',anchor=0,position=0,frontier=0,timer=null,frame=null,generation=0,volume=.5,dropped=0;
  const voices=new Set();
  function update(next){state=next;onState(next);}
  function clear(){clearInterval(timer);cancelAnimationFrame(frame);timer=frame=null;for(const voice of voices){try{voice.source.stop();}catch{}voice.source.disconnect();voice.amp.disconnect();voice.pan.disconnect();}voices.clear();}
  function stop(message='Stopped.'){generation++;clear();position=0;plan=null;update('stopped');onPosition(-1);onMeter(0);onNotice(message);}
  function pause(message='Paused. Resume continues from this position; held preview notes are not retriggered.'){
    if(state==='starting'){stop(message);return;}
    if(state!=='playing')return;
    position=Math.max(position,ctx.currentTime-anchor);generation++;clear();update('paused');onMeter(0);onNotice(message);
  }
  function voice(event,when){
    if(voices.size>=VOICES){dropped++;onDropped(dropped);return;}
    const source=event.asset?ctx.createBufferSource():ctx.createOscillator(),amp=ctx.createGain(),pan=ctx.createStereoPanner();
    const v={source,amp,pan};voices.add(v);
    if(event.asset)source.buffer=event.asset.buffer;else{source.type='triangle';source.frequency.value=440*2**((event.note-69)/12);}
    pan.pan.value=event.pan;
    const level=event.outputGain,end=when+event.duration;
    const attack=Math.min(event.asset ? .003 : .006,event.duration*.3),release=Math.min(event.asset ? .005 : .025,event.duration*.3);
    amp.gain.setValueAtTime(0,when);amp.gain.linearRampToValueAtTime(level,when+attack);amp.gain.setValueAtTime(level,end-release);amp.gain.linearRampToValueAtTime(0,end);
    source.connect(amp);amp.connect(pan);pan.connect(master);
    source.onended=()=>{voices.delete(v);source.disconnect();amp.disconnect();pan.disconnect();};source.start(when);source.stop(end);
  }
  function pump(){
    if(state!=='playing')return;
    if(ctx.state!=='running'){pause('Audio interrupted. Press Play to resume.');return;}
    // Skip stale windows rather than fire a burst of late notes after throttling.
    const now=ctx.currentTime,from=Math.max(frontier,now+MIN_LEAD-anchor,0),to=now+LOOKAHEAD-anchor;
    if(to<=from)return;
    for(const e of previewWindow(plan,from,to))voice(e,anchor+e.time);
    frontier=to;
  }
  function paint(){if(state!=='playing')return;const elapsed=Math.max(position,ctx.currentTime-anchor);onPosition(Math.min(Math.round(plan.duration/plan.stepDuration)-1,Math.floor((elapsed%plan.duration)/plan.stepDuration)));onMeter(peak());frame=requestAnimationFrame(paint);}
  function ensureContext(){
    if(!ctx){const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;if(!Audio)throw Error('Web Audio is unavailable');ctx=new Audio();master=ctx.createGain();analyser=ctx.createAnalyser();master.gain.value=volume;master.connect(analyser);analyser.connect(ctx.destination);ctx.addEventListener('statechange',()=>{if(state==='playing'&&ctx.state!=='running')pause('Audio interrupted. Press Play to resume.');});}
    return ctx;
  }
  async function decode(bytes){if(state!=='stopped')throw Error('Stop before loading audio.');return ensureContext().decodeAudioData(bytes);}
  async function play(pattern){
    if(state==='playing'||state==='starting')return;
    const resume=state==='paused';const token=++generation;update('starting');
    try{
      if(!resume){plan=mixPlan(previewPlan(pattern,resolveSample));position=0;if(!plan.events.length)throw Error('Add an unmuted MIDI or sample step before playing.');dropped=0;onDropped(0);}
      ensureContext();
      await ctx.resume();if(token!==generation)return;if(ctx.state!=='running')throw Error('Audio is blocked; press Play again.');
      anchor=ctx.currentTime+.06-position;frontier=position;update('playing');pump();timer=setInterval(pump,25);paint();onNotice('Playing sequence. MIDI notes use generic preview tones; samples use attached local or SoundBorb audio.');
    }catch(error){if(token===generation)stop(error.message);}
  }
  function setVolume(n){volume=Math.max(0,Math.min(1,n));if(master)master.gain.setTargetAtTime(volume,ctx.currentTime,.01);}
  function rms(){if(!analyser)return 0;const a=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(a);return Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length);}
  function peak(){if(!analyser)return 0;const a=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(a);return a.reduce((m,x)=>Math.max(m,Math.abs(x)),0);}
  return Object.freeze({play,pause,stop,setVolume,rms,peak,decode,get state(){return state;},get dropped(){return dropped;},get time(){return ctx?.currentTime||0;},get elapsed(){return state==='playing'?ctx.currentTime-anchor:position;}});
}
globalThis.StepUpPreview=Object.freeze({createPreview,mixPlan});
})();
