// McRetro Music Studio v1. Keep this file identical in all three distributions.
(() => {
  'use strict';
  const routes = {sb:'Sounds', su:'Beats', ek:'Keyboard'};
  const actions = {
    sb:{su:'Make a Beat', ek:'Play on Keyboard'},
    su:{sb:'Edit Sounds', ek:'Jam Along'},
    ek:{sb:'Choose Sounds', su:'Edit Beat'}
  };
  const makeId = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), n=>n.toString(16).padStart(8,'0')).join('');
  function fresh(name='My Bird Jam') {
    return {format:'mms-1', version:1, id:makeId(), revision:0, name, master:50};
  }
  function slots(pattern) {
    return Array.from({length:12}, (_,i)=>{
      const ref=pattern?.tracks[i]?.sample;
      return ref?.source==='soundborb' ? ref.id : null;
    });
  }
  function build(pattern, ids, profile) {
    const next=structuredClone(pattern || {format:'stepup-pattern',version:1,ppqn:480,tempo:120,
      timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:0,tracks:[]});
    for(let i=0;i<12;i++) {
      const old=next.tracks[i], id=ids[i];
      // Leave MIDI, local audio and programmed rows intact when a bank is shorter.
      if(!id && old && (old.events.length || old.sample?.source!=='soundborb')) continue;
      if(id && old && old.sample?.source!=='soundborb' && (old.events.length || old.sample)) {
        throw Error('Pad '+(i+1)+' belongs to another instrument. Choose an empty pad or start a new project.');
      }
      let unique='mms'+i;
      while(next.tracks.some(t=>t.id===unique)) unique+='x';
      const base=old || {id:unique,gain:.8,pan:0,mute:false,solo:false,events:[]};
      if(id && old?.sample?.id===id && old.sample.profile===profile) continue;
      const {channel,program,sample,...row}=base;
      next.tracks[i]=id ? {...row,name:id,type:'sample',sample:{source:'soundborb',id,profile}}
        : {...row,name:'Empty slot '+(i+1),type:'midi',channel:i+1,program:0};
    }
    return next;
  }
  function demo() {
    const p=fresh('First Flock');
    p.pattern=build(null,['beep-boop-004','beep-boop-001','beep-boop-003','beep-boop-002'],'original');
    p.pattern.tempo=108;
    [[0,4,8,12],[2,7,10],[5,13],[11,15]].forEach((steps,i)=>{
      p.pattern.tracks[i].events=steps.map(t=>({tick:t*120,velocity:t%4?82:106}));
    });
    return p;
  }
  function database() {
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('McRetro Music Studio',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('projects',{keyPath:'id'});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  function commit(db,p) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('projects','readwrite'), store=tx.objectStore('projects');
      const read=store.get(p.id);
      read.onsuccess=()=>{
        if((read.result?.revision||0)!==p.revision) {
          reject(Error('Changed in another tab. Export your copy before reloading.'));
          tx.abort();
          return;
        }
        store.put({...p, revision:p.revision+1, updated:Date.now()});
      };
      tx.oncomplete=()=>{p.revision++;resolve();};
      tx.onabort=()=>reject(tx.error || Error('Save failed. Export a copy.'));
    });
  }
  async function mount(key,adapter) {
    // Standalone downloads and mirrors have no sibling routes.
    if(!/^https?:$/.test(location.protocol)||!location.pathname.startsWith('/projects/'+key+'-1/')) return;
    const bar=document.createElement('section');
    bar.id='mms';
    bar.setAttribute('aria-label','McRetro Music Studio');
    bar.innerHTML=`<div class="brand"><strong>MMS-1 · McRetro Music Studio</strong><span>Pick your birds. Build your beat. Play your tune.</span></div>
      <div class="routes" role="navigation" aria-label="Studio instruments"></div><div class="session"><span></span><button type="button">Try a Bird Jam</button></div>
      <div class="extras"></div><div role="status"></div>
      <details><summary>Projects</summary><label>Name <input maxlength="60"></label>
      <button data-save>Export project</button><button data-open>Open project</button><input hidden type="file" accept=".json">
      <p>Saved in this browser. Project files reference recordings. Keep local samples separately.</p><div class="recent"></div></details>`;
    if(key==='sb') document.getElementById('soundborb').before(bar);
    else document.body.prepend(bar);
    const find=q=>bar.querySelector(q), status=s=>find('[role=status]').textContent=s;
    const button=(parent,label,fn)=>{
      const b=document.createElement('button'); b.type='button'; b.textContent=label;
      b.onclick=fn; find(parent).append(b); return b;
    };
    let db,p=fresh(),ready=false,previous='',chain=Promise.resolve(),timer;
    const name=find('input');
    function describe() {
      const pat=p.pattern;
      find('.session span').textContent=p.name+' · '+slots(pat).filter(Boolean).length+' sounds'+
        (pat?' · '+pat.tempo+' BPM · '+pat.lengthTicks/pat.stepTicks+' steps':'');
    }
    function snapshot() {
      p.name=name.value.trim().slice(0,60)||'My Bird Jam';
      adapter.read(p);
      describe();
      return JSON.stringify([p.name,p.pattern,p.master,p.keyboard]);
    }
    function save(force=false) {
      chain=chain.catch(()=>{}).then(async()=>{
        if(!ready) throw Error('Wait for the project to load.');
        const data=snapshot();
        if(data===previous && (!force || p.revision)) return;
        if(!db) throw Error('Local storage unavailable. Export a project file.');
        await commit(db,p);
        if(new URLSearchParams(location.search).get('mms')!==p.id){
          const here=new URL(location.href);here.searchParams.set('mms',p.id);history.replaceState(null,'',here);
        }
        previous=data;
        status('Saved locally'+(p.pattern?.tracks.some(t=>t.sample?.source==='local')?' · Reattach local samples after switching.':''));

      });
      return chain;
    }
    const report=e=>status(e.message);
    async function go(target,next) {
      try {
        await save(!next);
        if(next && !db)throw Error('Storage unavailable. Use manual export instead.');
        if(next && !next.revision) await commit(db,next);
        const url=new URL('/projects/'+target+'-1/',location.origin);
        url.searchParams.set('mms',(next||p).id);
        location.assign(url);
      } catch(e) {report(e);}
    }
    for(const [target,title] of Object.entries(routes)) {
      const b=button('.routes',target.toUpperCase()+'-1 · '+title,()=>go(target));
      if(key===target) { b.setAttribute('aria-current','page'); b.disabled=true; }
      else b.append(document.createElement('br'),actions[key][target]+' →');
    }
    find('.session button').onclick=()=>go(key==='sb'?'su':key,demo());
    find('[data-save]').onclick=()=>{
      try {
        if(!ready) return;
        snapshot();
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(p)],{type:'application/json'}));
        a.download='MMS-1.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      } catch(e){report(e);}
    };
    const picker=find('[type=file]');
    find('[data-open]').onclick=()=>picker.click();
    picker.onchange=async()=>{
      try {
        const file=picker.files[0]; if(!file)return;
        if(file.size>2097152) throw Error('Project exceeds 2 MiB.');
        const data=JSON.parse(await file.text());
        if(data.format!=='mms-1'||data.version!==1||typeof data.name!=='string'||
          !Number.isInteger(data.master)||data.master<0||data.master>100)throw Error('Invalid MMS-1 project.');
        const copy=fresh(data.name.slice(0,60));
        if(data.pattern) copy.pattern=StepUpExchange.importPattern(JSON.stringify(data.pattern));
        copy.master=data.master;
        if(data.keyboard && (!Array.isArray(data.keyboard.take)||data.keyboard.take.length>4096))
          throw Error('Invalid keyboard take or more than 4096 notes.');
        copy.keyboard=data.keyboard;
        await go(key,copy);
      } catch(e){report(e);} finally {picker.value='';}
    };
    name.value=p.name;
    describe();
    bar.inert=true;
    try {
      db=await database();
      const list=await new Promise((resolve,reject)=>{
        const req=db.transaction('projects').objectStore('projects').getAll();
        req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
      });
      const id=new URLSearchParams(location.search).get('mms');
      for(const item of list.sort((a,b)=>b.updated-a.updated)) {
        if(item.id===id) {p=item;continue;}
        button('.recent',item.name+' · '+new Date(item.updated).toLocaleString(),()=>go(key,item));
      }
      if(id&&!p.revision) status('Project missing in this browser. Open an exported copy.');
      if(p.revision) {
        name.value=p.name;
        describe();
        status('Opening project…');
        const message=await adapter.load(p,(label,fn)=>button('.extras',label,fn),status);
        status(message||'Restored locally');
      }
      previous=snapshot();
      ready=true;
    } catch(e) {
      if(!db) {ready=true;status('Storage unavailable. Use Export project.');}
      else {
        status('Cannot open project. '+e.message);
        const reset=document.createElement('a');
        reset.href=location.pathname; reset.textContent='Open a fresh instrument'; reset.style.color='white';
        bar.after(reset);return;
      }
    }
    bar.inert=false;
    function changed(){
      clearTimeout(timer);
      timer=setTimeout(()=>save().catch(report),350);
    }
    for(const event of ['click','input','change','keyup','mms-edit'])document.addEventListener(event,changed,true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)save().catch(report);});
    window.addEventListener('pageshow',e=>{if(e.persisted && p.revision) location.reload();});
  }
  window.MMS={mount,build,slots};
})();
