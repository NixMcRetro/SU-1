/* SPDX-License-Identifier: GPL-3.0-only */
(function(){
  'use strict';
  const {importPattern,LIMITS,playbackTick,activePattern}=globalThis.StepUpExchange;
  const $=id=>document.getElementById(id);
  const copy=value=>JSON.parse(JSON.stringify(value));
  const valid=value=>importPattern(JSON.stringify(value));
  const pad=n=>String(n).padStart(2,'0');
  const track=(i,id=`t${i+1}`)=>({id,name:`Track ${pad(i+1)}`,type:'midi',channel:i+1,program:0,gain:.8,pan:0,mute:false,solo:false,events:[]});
  const blank=()=>valid({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:0,tracks:Array.from({length:12},(_,i)=>track(i))});
  let demoRevision=-1;
  function shuffle(values){
    for(let i=values.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [values[i],values[j]]=[values[j],values[i]];
    }
    return values;
  }
  // Keep each part's density, but give every row a fresh rhythm in each bar.
  function example(){
    const p=blank();
    p.lengthTicks=pattern.lengthTicks;
    p.tempo=pattern.tempo;
    p.swing=pattern.swing;
    if(pattern.storedTicks)p.storedTicks=pattern.storedTicks;
    const names=['Kick sketch','Snare sketch','Hat sketch','Percussion','Bass line','Chords','Lead','Accent'];
    const density=[4,2,8,4,3,4,4,2];
    p.tracks.forEach((t,i)=>{
      const old=pattern.tracks[i]?.events||[];
      t.events=old.filter(e=>e.tick>=p.lengthTicks);
      if(!names[i])return;
      t.name=names[i];
      const previous=new Set(old.map(e=>e.tick));
      for(let start=0;start<count();start+=16){
        const size=Math.min(16,count()-start);
        const hits=Math.max(1,Math.round(size*density[i]/16));
        // Group the busier parts in pairs so they have more than two rhythms.
        const groups=Math.min(hits,4);
        for(let n=0;n<groups;n++){
          const first=start+Math.floor(n*size/groups);
          const end=start+Math.floor((n+1)*size/groups);
          const slots=shuffle(Array.from({length:end-first},(_,j)=>(first+j)*p.stepTicks));
          const amount=Math.floor((n+1)*hits/groups)-Math.floor(n*hits/groups);
          const chosen=slots.slice(0,amount);
          const fresh=slots.find(tick=>!previous.has(tick));
          if(fresh!==undefined && chosen.every(tick=>previous.has(tick)))chosen[0]=fresh;
          for(const tick of chosen)t.events.push({tick,velocity:100,note:36+i*5,gateTicks:60});
        }
      }
    });
    return valid(p);
  }

  function rollSamples(p,hasPads){
    const kit=p.tracks.filter(t=>hasPads?t.sample?.source==='soundborb':t.type==='sample');
    const occupied=new Set(),previous=new Map();
    for(const t of kit){
      // Only replace generated hits inside the active loop. Hand edits survive
      // saving and reloading, and shortening the loop never erases the rest.
      t.events=t.events.filter(e=>{
        if(e.tick>=p.lengthTicks)return true;
        const step=Math.floor(e.tick/p.stepTicks);
        if(e.generated)previous.set(step,t);
        else occupied.add(step);
        return !e.generated;
      });
    }
    for(let start=0;start<count();start+=16){
      const size=Math.min(count()-start,16);
      const free=shuffle(Array.from({length:size},(_,i)=>i+start).filter(s=>!occupied.has(s)));
      const capacity=kit.length===1 && free.length>1 ? free.length-1 : free.length;
      const hits=Math.min(Math.ceil(free.length*.75),kit.length+4,capacity);
      const rows=[];
      while(rows.length<hits)rows.push(...shuffle([...kit]));
      // Give every pad a turn, including the first pad. Swap a repeated cell
      // with another hit or a rest when that moves both off their old cells.
      for(let i=0;i<hits;i++){
        if(previous.get(free[i])!==rows[i])continue;
        const j=free.findIndex((s,k)=>previous.get(s)!==rows[i] && (k>=hits||rows[k]!==rows[i]));
        if(j>=0)[free[i],free[j]]=[free[j],free[i]];
      }
      for(let i=0;i<hits;i++){
        const s=free[i];
        rows[i].events.push({tick:s*p.stepTicks,velocity:s%4?82:106,generated:true});
      }
    }
  }
  let pattern=blank(),selected=0,page=0,revision=0,playingStep=-1,loading=false,pickerTarget=null;
  const assets=StepUpAssets.createAssets();
  let borbAssets=StepUpAssets.createAssets();
  const resolveAudio=ref=>ref.source==='soundborb'?borbAssets.resolve({source:'local',id:StepUpBorb.key(ref)}):assets.resolve(ref);
  const noteChoices=new Map();
  const say=text=>{$('status').textContent=text;};
  const current=()=>pattern.tracks[selected];
  const count=()=>pattern.lengthTicks/pattern.stepTicks;
  const total=()=>activePattern(pattern).tracks.reduce((n,t)=>n+t.events.length,0);
  const fmtPan=n=>n===0?'C':`${Math.round(Math.abs(n)*1000)/10}% ${n<0?'L':'R'}`;
  function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
  function focusKey(key){if(key){const target=[...$('matrix').querySelectorAll('button')].find(b=>b.dataset.focus===key);target?.focus({preventScroll:true});}}
  function mutate(fn,message,focus,refresh=render){
    if(preview.state==='starting'||loading)return false;
    try{const p=copy(pattern);fn(p);const checked=valid(p);const boundary=preview.revise(checked);pattern=checked;revision++;refresh(focus);say(message+(preview.state==='playing'?(boundary?' Applies at the next loop boundary.':' Applies at the next unscheduled step; existing tails continue.') :''));return true;}
    catch(error){render(focus);say(`Not changed: ${error.message}`);return false;}
  }
  function replace(p,message){if(preview.state!=='stopped'||loading)return;pattern=valid(p);page=0;selected=0;noteChoices.clear();revision++;render();say(message);}
  function ask(message){return revision===0||window.confirm(message);}
  function appendTrack(){if(pattern.tracks.length>=LIMITS.tracks)return;const i=pattern.tracks.length;let n=1;while(pattern.tracks.some(t=>t.id===`t${n}`))n++;if(mutate(p=>p.tracks.push(track(i,`t${n}`)),'Track added.')){selected=i;render(`track-${i}`);}}
  function chooseTrack(i){selected=i;render(`track-${i}`);say(`Editing ${current().name}.`);}
  function toggle(i,s){const t=pattern.tracks[i],tick=s*120,events=t.events.filter(e=>e.tick>=tick&&e.tick<tick+120);const focus=`step-${i}-${s}`;
    if(events.length&&(events.length>1||events[0].tick!==tick)&&!window.confirm(`Remove all ${events.length} events in step ${s+1} of ${t.name}?`))return;
    selected=i;
    mutate(p=>{const tr=p.tracks[i];if(events.length)tr.events=tr.events.filter(e=>e.tick<tick||e.tick>=tick+120);else tr.events.push({tick,velocity:100,...(tr.type==='midi'?{note:noteChoices.get(tr.id)??60,gateTicks:60}:{})});},`${t.name}: step ${s+1} ${events.length?'cleared':'added'}.`,focus);
  }
  function matrix(){const table=$('matrix');
    // Keep button nodes stable across edits, so blur/change cannot discard a click
    // on the matrix and keyboard focus survives updating a step.
    if(!table.tHead){const header=table.createTHead(),row=header.insertRow();const name=el('th','TRACK / SOURCE');name.scope='col';row.append(name);
      for(let j=0;j<16;j++){const h=el('th',undefined,j%4===0?'beat':'');h.scope='col';row.append(h);}
      const body=table.createTBody();for(let i=0;i<12;i++){const tr=body.insertRow(),th=el('th',undefined,'track-cell');th.scope='row';const select=el('button',undefined,'track-select');select.type='button';select.dataset.focus=`track-${i}`;select.append(el('span',pad(i+1),'track-num'),el('span',undefined,'track-title'),el('span',undefined,'track-badge'));select.addEventListener('click',()=>pattern.tracks[i]?chooseTrack(i):appendTrack());th.append(select);tr.append(th);
        for(let j=0;j<16;j++){const td=tr.insertCell();if(j%4===0)td.className='beat';const b=el('button',undefined,'step');b.type='button';b.dataset.track=String(i);b.addEventListener('click',()=>toggle(i,Number(b.dataset.step)));td.append(b);}}
    }
    for(let j=0;j<16;j++){
      const column=table.tHead.rows[0].cells[j+1],step=page*16+j;
      column.textContent=pad(step+1);
      column.classList.toggle('outside',step>=count());
    }
    const soloActive=pattern.tracks.some(t=>t.solo);
    for(let i=0;i<12;i++){const tr=table.tBodies[0].rows[i],t=pattern.tracks[i],select=tr.cells[0].firstElementChild;tr.classList.toggle('suppressed',Boolean(t&&(t.mute||(soloActive&&!t.solo))));tr.classList.toggle('soloed',Boolean(t?.solo));select.querySelector('.track-title').textContent=t?t.name:'Empty track';select.querySelector('.track-badge').textContent=t?(t.mute?'M':t.solo?'S':soloActive?'OFF':t.type==='midi'?'MIDI':'SMP'):'+';select.setAttribute('aria-label',t?`Select track ${i+1}: ${t.name}`:`Add track ${i+1}`);select.setAttribute('aria-pressed',String(Boolean(t&&i===selected)));select.disabled=!t&&i!==pattern.tracks.length;
      for(let j=0;j<16;j++){const s=page*16+j,tick=s*120,b=tr.cells[j+1].firstElementChild,n=t?t.events.filter(e=>e.tick>=tick&&e.tick<tick+120).length:0;b.dataset.step=String(s);b.dataset.focus=`step-${i}-${s}`;b.textContent=n>1?String(n):'';b.disabled=!t||s>=count();b.classList.toggle('outside',s>=count());b.setAttribute('aria-pressed',String(n>0));b.setAttribute('aria-label',`Track ${i+1}${t?': '+t.name:''}, step ${s+1}, ${n} ${n===1?'event':'events'}${s>=count()?', outside the loop':''}`);}
    }
  }
  function trackControls(){const t=current();$('trackHeading').firstChild.nodeValue=t?`TRACK ${pad(selected+1)} `:'NO TRACK ';$('trackTypeLabel').textContent=t?(t.type==='midi'?'MIDI':'SAMPLE'):'EMPTY';const controls=$('trackHeading').closest('section').querySelector('.track-controls');controls.querySelectorAll('input,button,select').forEach(x=>x.disabled=!t);$('localAudio').hidden=false;$('loadSample').disabled=!t;$('unloadSample').disabled=true;$('sampleStatus').textContent=t?'Open audio to use this track as a local sample.':'Select or add a track first.';if(!t)return;
    $('trackName').value=t.name;$('type').value=t.type==='midi'?'midi':t.sample.source;$('midiFields').hidden=t.type!=='midi';$('sampleFields').hidden=t.type!=='sample';
    if(t.type==='midi'){$('channel').value=t.channel;$('program').value=t.program;$('note').value=noteChoices.get(t.id)??60;}else{$('sampleId').value=t.sample.id;$('profileField').hidden=t.sample.source!=='soundborb';$('profile').value=t.sample.profile||'original';if(t.sample.source==='soundborb'){const a=resolveAudio(t.sample);$('sampleStatus').textContent=a?a.name+', '+t.sample.profile+', '+a.duration.toFixed(2)+' s, attached':'SoundBorb audio not loaded. Press RELOAD BORB AUDIO.';}if(t.sample.source==='local'){const a=assets.resolve(t.sample);$('sampleStatus').textContent=a?`${a.name}, ${a.duration.toFixed(2)} s, attached`:'No matching audio attached.';$('unloadSample').disabled=!a;}}
    $('gain').value=t.gain*100;$('gainValue').textContent=`${Math.round(t.gain*1000)/10}%`;$('pan').value=t.pan*100;$('panValue').textContent=fmtPan(t.pan);$('mute').setAttribute('aria-pressed',String(t.mute));$('solo').setAttribute('aria-pressed',String(t.solo));
  }
  // Moving the slider should not repaint all 192 step buttons.
  function renderTempo(){
    $('tempo').value=pattern.tempo;
    $('tempoValue').textContent=pattern.tempo+' BPM';
    $('lcdBpm').textContent=String(Math.round(pattern.tempo*10)/10);
  }
  function renderLength(){
    const steps=count();
    const label=steps+(steps===1?' STEP':' STEPS');
    $('length').value=steps;
    $('length').setAttribute('aria-valuetext',label);
    $('lengthValue').textContent=label;
    $('lcdSteps').textContent=label;
  }
  function render(focus){page=Math.min(page,Math.max(0,Math.ceil(count()/16)-1));selected=Math.min(selected,Math.max(0,pattern.tracks.length-1));renderTempo();$('swing').value=pattern.swing*100;$('swingValue').textContent=`${Math.round(pattern.swing*1000)/10}%`;renderLength();$('lcdTrack').textContent=current()?`TRACK ${pad(selected+1)}`:'NO TRACK';$('lcdEvents').textContent=`${String(total()).padStart(3,'0')} EVENTS`;$('pageNumber').textContent=`${pad(page*16+1)}-${pad(Math.min(count(),(page+1)*16))}`;$('prev').disabled=page===0;$('next').disabled=(page+1)*16>=count();matrix();trackControls();lockEditor();paintStep(playingStep);focusKey(focus);}
  function bindNumber(id,fn,message){$(id).addEventListener('change',e=>{const value=e.target.valueAsNumber;mutate(p=>fn(p,value),message);});}
  const editTrack=(fn,message)=>mutate(p=>fn(p.tracks[selected]),message);
  $('tempo').addEventListener('input',e=>{
    const value=e.target.valueAsNumber;
    if(value!==pattern.tempo)mutate(p=>p.tempo=value,'Tempo updated.',null,renderTempo);
  });
  $('length').addEventListener('input',e=>{
    const n=e.target.valueAsNumber;
    if(n===count())return;
    mutate(p=>{
      const end=p.storedTicks??p.lengthTicks;
      p.lengthTicks=n*p.stepTicks;
      if(p.lengthTicks<end)p.storedTicks=end;
      else delete p.storedTicks;
    },'Pattern length updated.');
  });
  $('swing').addEventListener('input',e=>$('swingValue').textContent=`${e.target.value}%`);$('swing').addEventListener('change',e=>mutate(p=>p.swing=Number(e.target.value)/100,'Swing updated.'));
  $('trackName').addEventListener('change',e=>editTrack(t=>t.name=e.target.value,'Track name updated.'));
  function sourceOf(t){return t.type==='midi'?'midi':t.sample.source;}
  function confirmSource(t,type){
    if(sourceOf(t)===type||!t.events.length)return true;
    const detail=t.type==='midi'?'MIDI pitches and gates will be discarded; event timing and velocity will be retained.':type==='midi'?'Events will become MIDI notes using the selected new note, with gates limited by the pattern boundary. Timing and velocity will be retained.':'Event timing and velocity will be retained, but the sample reference will change.';
    return window.confirm(`Change ${t.name} to ${type==='midi'?'MIDI':type==='local'?'Local sample':'SoundBorb sample'}? ${detail}`);
  }
  function changeSource(p,i,type){
    const t=p.tracks[i];if(sourceOf(t)===type)return;
    const wasMidi=t.type==='midi';delete t.sample;delete t.channel;delete t.program;
    if(type==='midi'){
      t.type='midi';t.channel=i+1;t.program=0;
      t.events=t.events.map(e=>({tick:e.tick,velocity:e.velocity,note:noteChoices.get(t.id)??60,gateTicks:Math.min(60,(p.storedTicks??p.lengthTicks)-playbackTick(e.tick,p.stepTicks,p.swing))}));
    }else{
      t.type='sample';t.sample={source:type,id:`sample-${t.id}`,...(type==='soundborb'?{profile:'original'}:{})};
      if(wasMidi)t.events=t.events.map(e=>({tick:e.tick,velocity:e.velocity}));
    }
  }
  $('type').addEventListener('change',e=>{
    const type=e.target.value,t=current();if(!t||preview.state!=='stopped'||loading){render();return;}
    if(sourceOf(t)===type)return;
    if(!confirmSource(t,type)){render();say('Source change cancelled. Existing events retained.');return;}
    mutate(p=>changeSource(p,selected,type),type==='local'?'Local sample selected. Press OPEN AUDIO to attach a recording.':'Source updated. Event timing and velocity retained.');
  });
  bindNumber('channel',(p,n)=>p.tracks[selected].channel=n,'MIDI channel updated.');bindNumber('program',(p,n)=>p.tracks[selected].program=n,'MIDI program updated.');
  $('note').addEventListener('change',e=>{const n=e.target.valueAsNumber;if(Number.isInteger(n)&&n>=0&&n<=127){noteChoices.set(current().id,n);say('New step note updated. Existing notes unchanged.');}else{render();say('Not changed: note must be an integer from 0 to 127.');}});
  $('sampleId').addEventListener('change',e=>preview.state==='stopped'&&editTrack(t=>{if(t.sample.id!==e.target.value){delete t.sample.sha256;t.sample.id=e.target.value;}},'Sample reference updated. Check the attachment status.'));
  $('profile').addEventListener('change',e=>preview.state==='stopped'&&editTrack(t=>t.sample.profile=e.target.value,'Sample profile updated.'));
  for(const id of ['gain','pan']){$(id).addEventListener('input',e=>$(id+'Value').textContent=id==='gain'?`${e.target.value}%`:fmtPan(Number(e.target.value)/100));$(id).addEventListener('change',e=>editTrack(t=>t[id]=Number(e.target.value)/100,`${id==='gain'?'Level':'Pan'} updated.`));}
  $('mute').addEventListener('click',()=>editTrack(t=>t.mute=!t.mute,'Mute updated.'));
  $('solo').addEventListener('click',()=>{const t=current();if(!t)return;const turnOn=!t.solo||pattern.tracks.some((other,i)=>i!==selected&&other.solo);mutate(p=>p.tracks.forEach((tr,i)=>tr.solo=turnOn&&i===selected),turnOn?'Solo: '+t.name+(t.mute?' (muted; unmute to hear).':'. Other tracks silent.'):'Solo cleared.');});
  $('prev').addEventListener('click',()=>{page--;render();});$('next').addEventListener('click',()=>{page++;render();});
  $('example').addEventListener('click',()=>{
    if(preview.state!=='stopped'||loading)return;
    const hasPads=pattern.tracks.some(t=>t.sample?.source==='soundborb');
    if(!pattern.tracks.some(t=>t.type==='sample')){
      if(revision===demoRevision||ask('Replace the current pattern with the example?')){
        replace(example(),'Example loaded. Press Play to listen.');
        demoRevision=revision;
      }
      return;
    }
    mutate(p=>rollSamples(p,hasPads),'Example applied to your samples. Press Play to listen.');
  });
  $('clear').addEventListener('click',()=>{
    if(preview.state!=='stopped'||loading)return;
    if(ask('Clear every step, including greyed out steps? Track settings will be retained.')){
      mutate(p=>{for(const t of p.tracks)t.events=[];delete p.storedTicks;},'All steps cleared. Track settings retained.');
    }
  });
  $('open').addEventListener('click',()=> $('file').click());
  $('file').addEventListener('change',async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const at=revision;try{if(f.size>LIMITS.bytes)throw Error('Pattern exceeds 1 MiB');const p=importPattern(await f.text());if(at!==revision||preview.state!=='stopped'||loading)throw Error('Pattern or transport changed while the file was opening; stop and try again');if(!ask('Replace the current pattern with the selected file?'))return;replace(p,`Opened ${f.name}.`);}catch(error){say(`Could not open pattern: ${error.message}`);}});
  $('save').addEventListener('click',()=>{try{const p=valid(pattern),blob=new Blob([JSON.stringify(p,null,2)+'\n'],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='SU-1-pattern.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);say('Pattern download requested. Sample references only; audio is not included.');}catch(error){say(`Could not save pattern: ${error.message}`);}});
  $('exportMidi').addEventListener('click',()=>{
    try{
      const result=StepUpMidi.exportMidi(pattern);
      const warnings=[];
      if(result.omitted)warnings.push(result.omitted+' populated sample track(s) will not be included in the MIDI file.');
      if(result.percussion)warnings.push('Channel 10 may be rendered as percussion by General MIDI players.');
      if(warnings.length&&!window.confirm(warnings.join(' ')+' Export MIDI notes only?')){say('MIDI export cancelled. Pattern unchanged.');return;}
      const url=URL.createObjectURL(new Blob([result.bytes],{type:'audio/midi'})),a=el('a');a.href=url;a.download='SU-1-pattern.mid';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      say('MIDI download requested: '+result.notes+' notes, one pattern cycle. Samples remain in the pattern.');
    }catch(error){say('Could not export MIDI: '+error.message);}
  });
  $('exportSoundFont').addEventListener('click',()=>{
    if(loading||preview.state!=='stopped')return;
    try{
      const result=StepUpSoundFont.exportSoundFont(pattern,resolveAudio);
      const url=URL.createObjectURL(new Blob([result.bytes],{type:'application/octet-stream'})),a=el('a');a.href=url;a.download='SU-1-sample-kit.sf2';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      say('SoundFont download requested: '+result.mapping.length+' sample slots, MIDI keys 60-71 (C4-B4). Hold keys for full sounds.');
    }catch(error){say('Could not export SoundFont: '+error.message);}
  });
  $('exportPerformance').addEventListener('click',()=>{
    if(loading||preview.state!=='stopped')return;
    try{
      const result=StepUpPerformance.exportPerformance(pattern,resolveAudio,Number($('master').value)/100);
      const url=URL.createObjectURL(StepUpPerformance.packagePerformance(result)),a=el('a');a.href=url;a.download='SU-1-performance.zip';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
      say('Matching performance download requested: '+result.notes.length+' sample hits. Unzip and open both files in EK-1.');
    }catch(error){say('Could not export performance: '+error.message);}
  });
  $('matrix').addEventListener('keydown',e=>{const b=e.target;if(!b.matches('.step')||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;const i=Number(b.dataset.track)+(e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0),s=Number(b.dataset.step)+(e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0);const target=$('matrix').querySelector(`[data-track="${i}"][data-step="${s}"]`);e.preventDefault();if(target&&!target.disabled)target.focus();});
  function lockEditor(){
    const locked=preview.state!=='stopped'||loading,editLocked=loading||preview.state==='starting';
    $('exportSoundFont').disabled=locked;$('exportPerformance').disabled=locked;$('exportMidi').disabled=loading;$('play').disabled=loading||preview.state==='playing'||preview.state==='starting';
    for(const id of ['example','clear','open','openBank','bankProfile','reloadBank'])$(id).disabled=locked;
    for(const id of ['tempo','swing','length'])$(id).disabled=editLocked;
    if(locked)for(const id of ['type','sampleId','profile','loadSample','unloadSample'])$(id).disabled=true;
    if(editLocked){document.querySelectorAll('.track-controls input,.track-controls select,.track-controls button,#matrix button').forEach(b=>b.disabled=true);}
  }
  function paintStep(step){if(step>=count())step=-1;playingStep=step;for(const b of $('matrix').querySelectorAll('.step'))b.classList.toggle('playhead',Number(b.dataset.step)===step);for(let j=0;j<16;j++)$('matrix').tHead?.rows[0].cells[j+1].classList.toggle('playhead',page*16+j===step);}
  const preview=StepUpPreview.createPreview(state=>{
    $('lcdMode').textContent={stopped:'STOP',starting:'WAIT',playing:'PLAY',paused:'PAUSE'}[state];
    $('play').disabled=state==='playing'||state==='starting';$('play').textContent=state==='paused'?'► RESUME':'► PLAY';$('pause').disabled=state!=='playing';$('stop').disabled=state==='stopped';
    render();
  },paintStep,say,resolveAudio,count=>{const warning=$('voiceWarning');warning.hidden=count===0;warning.textContent=count?`VOICE LIMIT: ${count} event${count===1?'':'s'} skipped. Reduce overlapping notes or sample tails.`:'';},peak=>{const db=peak>0?20*Math.log10(peak):-Infinity;$('outputMeter').value=Math.max(0,Math.min(1,(db+60)/60));$('outputDb').textContent=Number.isFinite(db)?`${Math.round(db)} dBFS`:'−∞ dBFS';});
  $('loadSample').addEventListener('click',()=>{if(!loading&&preview.state==='stopped'&&current()){pickerTarget={revision,selected,id:current().id};$('sampleFile').click();}});
  $('sampleFile').addEventListener('change',async e=>{
    const f=e.target.files[0];e.target.value='';const target=pickerTarget;pickerTarget=null;const t=current();
    if(!f||loading||preview.state!=='stopped'||!t)return;
    if(target&&(target.revision!==revision||target.selected!==selected||target.id!==t.id)){say('Track changed while the picker was open. Select the intended track and try again.');return;}
    const converting=sourceOf(t)!=='local';
    if(converting&&!confirmSource(t,'local')){say('Audio attachment cancelled. Existing track retained.');return;}
    loading=true;render();say('Reading local audio...');
    try{
      if(f.size===0||f.size>StepUpAssets.MAX_FILE)throw Error('Choose an audio file of at most 16 MiB.');
      const bytes=await f.arrayBuffer();
      if(!globalThis.crypto?.subtle)throw Error('SHA-256 is unavailable in this browser context.');
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
      if(!converting&&t.sample.sha256&&t.sample.sha256!==digest)throw Error('Audio does not match the saved SHA-256.');
      const buffer=await preview.decode(bytes);
      const next=copy(pattern);
      if(converting){changeSource(next,selected,'local');next.tracks[selected].sample.id='audio-'+digest;}
      const ref=next.tracks[selected].sample;ref.sha256=digest;
      const checked=valid(next);assets.add(ref.id,digest,f.name,buffer,StepUpAssets.MAX_MEMORY-borbAssets.memory);pattern=checked;revision++;
      say(`Attached ${f.name}. Original audio unchanged; pattern stores its SHA-256 reference.`);
    }catch(error){say(`Could not attach audio: ${error.message}`);}finally{loading=false;render();document.dispatchEvent(new Event('mms-edit'));}
  });
  $('unloadSample').addEventListener('click',()=>{const t=current();if(loading||preview.state!=='stopped'||t?.sample?.source!=='local')return;if(!window.confirm(`Unload audio for ${t.sample.id} from memory? All tracks referencing it will need the audio again.`))return;assets.remove(t.sample.id);render();say('Audio unloaded. Pattern references and original file retained.');});
  let bankTarget=null;
  $('openBank').addEventListener('click',()=>{if(!loading&&preview.state==='stopped'){bankTarget=revision;$('bankFile').click();}});
  async function loadBorb(file){
    if(loading||preview.state!=='stopped')return;
    const target=bankTarget;bankTarget=null;if(file&&target!==null&&target!==revision){say('Pattern changed while the bank picker was open. Try again.');return;}
    if(file&&!ask('Open this SoundBorb bank? This replaces all 12 tracks and clears their events, retaining tempo, length and swing. Save the current pattern first if needed.'))return;
    loading=true;render();say('Loading approved SoundBorb audio...');
    try{
      if(file&&file.size>LIMITS.bytes)throw Error('Bank exceeds 1 MiB.');
      const result=await StepUpBorb.prepare({text:file?await file.text():undefined,pattern,profile:$('bankProfile').value,decode:b=>preview.decode(b),localBytes:assets.memory});
      pattern=result.pattern;borbAssets=result.store;
      if(file){selected=page=0;noteChoices.clear();revision++;}
      say('SoundBorb ready: '+result.count+' occupied slots / tracks. Original recordings unchanged.');
    }catch(error){$('bankTools').open=true;say('Could not load SoundBorb: '+error.message+'. Check network access; local file browsers may block cross-origin requests. Existing pattern retained.');}
    finally{loading=false;render();document.dispatchEvent(new Event('mms-edit'));}
  }
  $('bankFile').addEventListener('change',e=>{const file=e.target.files[0];e.target.value='';if(file)loadBorb(file);});
  $('reloadBank').addEventListener('click',()=>loadBorb());
  $('play').addEventListener('click',()=>{if(!loading)preview.play(pattern);});$('pause').addEventListener('click',()=>preview.pause());$('stop').addEventListener('click',()=>preview.stop());
  $('master').addEventListener('input',e=>{preview.setVolume(Number(e.target.value)/100);$('masterValue').textContent=e.target.value+'%';});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)preview.pause('Playback paused while hidden. Press Play to resume.');});
  window.addEventListener('pagehide',()=>preview.stop());
  // Read-only diagnostics for browser tests; no mutable pattern or audio graph exposed.
  globalThis.StepUpDiagnostics=Object.freeze({get state(){return preview.state;},get time(){return preview.time;},get elapsed(){return preview.elapsed;},get pendingEdit(){return preview.pending;},get dropped(){return preview.dropped;},get assetBytes(){return assets.memory+borbAssets.memory;},get soloTracks(){return pattern.tracks.filter(t=>t.solo).map(t=>t.id);},get audibleTracks(){const solo=pattern.tracks.some(t=>t.solo);return activePattern(pattern).tracks.filter(t=>!t.mute&&(!solo||t.solo)&&t.gain>0&&t.events.length).map(t=>t.id);},rms:()=>preview.rms(),peak:()=>preview.peak()});
  render();
  window.MMS?.mount('su',{
    read(project){
      if(loading) throw Error('Finish loading audio before switching instruments.');
      project.pattern=pattern;
      project.master=Number($('master').value);
    },
    async load(project){
      if(!project.pattern)return 'Choose sounds or add notes to start.';
      pattern=valid(project.pattern);
      $('master').value=project.master;
      $('master').dispatchEvent(new Event('input'));
      revision++;
      render();
      const first=pattern.tracks.find(t=>t.sample?.source==='soundborb');
      if(first){
        $('bankProfile').value=first.sample.profile;
        await loadBorb();
        if(!borbAssets.memory)return 'Audio unavailable. Check your connection and use Reload Borb Audio.';
      }
      if(pattern.tracks.some(t=>t.sample?.source==='local'))return 'Reattach local audio before playing.';
      return total()?'Press Play to hear your beat.':'Tap steps on a sample row, then press Play.';
    }
  });
})();
