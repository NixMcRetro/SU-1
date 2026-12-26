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
    return {format:'mms-1', version:1, id:makeId(), revision:0, name, master:100};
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
    // Two bars of call and response. Each pad gets a turn, with space for live keys.
    const kit=[
      ['beep-boop-004','#004 Clicks',[0,8,16,24]],
      ['beep-boop-001','#001 Chirps',[4,12,20,28]],
      ['beep-boop-003','#003 Imitations',[2,10,18,26]],
      ['beep-boop-002','#002 Imitations',[6,22]],
      ['beep-boop-013','#013 Clicks',[14,30]],
      ['chips-here-064','#230 Chirps',[3,19]],
      ['chirperz-038','#269 Imitations',[7]],
      ['noiezes-009','#069 Squawks & Squeals',[11]],
      ['chirperzz-033','#120 Chirps',[15]],
      ['blerckerz-003','#029 Chirps',[21]],
      ['chips-here-040','#207 Clicks',[25]],
      ['chirps-sleep-002','#338 Chirps',[31]]
    ];
    p.pattern=build(null,kit.map(([id])=>id),'original');
    p.pattern.tempo=108;
    p.pattern.lengthTicks=32*p.pattern.stepTicks;
    kit.forEach(([,name,steps],i)=>{
      const track=p.pattern.tracks[i];
      track.name=name;
      track.events=steps.map(t=>({tick:t*p.pattern.stepTicks,velocity:t%4?82:106}));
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
  // Prune and list in one transaction so a concurrent edit cannot be lost.
  function listProjects(db) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('projects','readwrite'), store=tx.objectStore('projects');
      const read=store.getAll(), list=[], now=Date.now();
      read.onsuccess=()=>{
        for(const item of read.result) {
          if([7,30,90].includes(item.expiryDays) && Number.isFinite(item.updated) &&
              item.updated>0 && now-item.updated>=item.expiryDays*86400000) store.delete(item.id);
          else list.push(item);
        }
      };
      tx.oncomplete=()=>resolve(list);
      tx.onabort=()=>reject(tx.error || Error('Cannot list projects.'));
    });
  }
  function commit(db,p,remove=false) {
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('projects','readwrite'), store=tx.objectStore('projects');
      const read=store.get(p.id);
      read.onsuccess=()=>{
        if((read.result?.revision||0)!==p.revision) {
          reject(Error('Changed in another tab. Export your copy before reloading.'));
          tx.abort();
          return;
        }
        if(remove) store.delete(p.id);
        else store.put({...p, revision:p.revision+1, updated:Date.now()});
      };
      tx.oncomplete=()=>{if(!remove) p.revision++;resolve();};
      tx.onabort=()=>reject(tx.error || Error('Save failed. Export a copy.'));
    });
  }
  // Match the performance exporter's solo/mute rules. A MIDI or local row
  // cannot travel as part of an automatically generated bird backing.
  function beatInfo(project) {
    const tracks=project.pattern?.tracks||[];
    const pads=slots(project.pattern).filter(Boolean).length;
    const solo=tracks.some(t=>t.solo);
    const rows=tracks.filter(t=>t.events.length && !t.mute && t.gain>0 && (!solo||t.solo));
    const hits=rows.reduce((sum,t)=>sum+t.events.length,0);
    const issue=rows.some(t=>t.sample?.source!=='soundborb')?'Mute MIDI and local rows in SU-1 to send a bird beat.':
      hits && !project.master?'Turn up SU-1 volume to send your beat.':
      !hits && tracks.some(t=>t.sample?.source==='soundborb' && t.events.length)?
        'Check Mute, Solo and Level in SU-1. No pad hits are audible.':'';
    return {pads,hits,issue,ready:!!hits&&!issue};
  }
  async function mount(key,adapter) {
    // Standalone downloads and mirrors have no sibling routes.
    if(!/^https?:$/.test(location.protocol)||!location.pathname.startsWith('/projects/'+key+'-1/')) return;
    const bar=document.createElement('section');
    bar.id='mms';
    bar.setAttribute('aria-label','McRetro Music Studio');
    bar.dataset.instrument=key;
    bar.innerHTML=`<div class="routes" role="navigation" aria-label="Studio instruments"></div>
      <button class="memory" aria-haspopup="dialog" type="button">Projects ▾</button>
      <div class="extras"></div><div class="notice" role="status"></div>
      <dialog aria-label="Studio projects">
        <div class="title"><strong>McRetro Music Studio</strong><button type="button" class="close">Close</button></div>
        <p>Pick your birds. Build your beat. Play your tune.</p>
        <div class="session"><span></span><button type="button">Try a Bird Jam</button></div>
        <label>Project name<input maxlength="60"></label>
        <div class="files"><button data-save>Export project</button><button data-open>Open project</button></div>
        <input hidden type="file" accept=".json">
        <div class="storage">
          <label>Auto-delete after last edit
            <select data-expiry>
              <option value="0">Keep indefinitely</option>
              <option value="7">7 days</option>
              <option value="30">30 days</option>
              <option value="90">90 days</option>
            </select>
          </label>
          <button type="button" data-delete hidden>Delete</button>
        </div>
        <p>Saved in this browser. Expired projects are removed when the studio opens. Export a backup and keep local samples separately.</p>
        <div class="message" aria-live="polite"></div><div class="recent"></div>
      </dialog>`;
    const plate=document.querySelector('.instrument .nameplate');
    plate.insertBefore(bar,plate.lastElementChild);
    const guide=document.createElement('section');
    guide.className='mms-guide';
    guide.dataset.instrument=key;
    guide.setAttribute('aria-label','Studio workflow');
    guide.innerHTML='<strong></strong><span></span><button type="button" hidden></button>';
    const [step,hint,next]=guide.children;
    step.textContent={sb:'1 · Choose sounds',su:'2 · Build a beat',ek:'3 · Play along'}[key];
    if(key==='su'){
      const tools=document.getElementById('bankTools');
      tools.open=false;
      tools.before(guide);
    } else plate.after(guide);
    function guideProject(){
      const {pads,hits,issue,ready}=beatInfo(p);
      const kit=pads+(pads===1?' pad':' pads');
      let action='',target='',message;
      if(key==='sb'){
        message=pads?'Tap a pad to hear it. Pick a library sound and press Set to replace it.':
          'Select an empty pad, choose a library sound and press Set.';
        if(pads){action='Send '+kit+' to SU-1 →';target='su';}
      } else if(!pads){
        message=key==='su'?'Each SB-1 pad becomes a row here.':'Bring in pads from SB-1 or a beat from SU-1.';
        action='Choose sounds in SB-1';target='sb';
      } else if(key==='su'){
        message=issue || (ready ? kit+' · '+hits+(hits===1?' hit':' hits')+'. Press Play to listen.':
          kit+' loaded. Press Example or tap squares, then Play.');
        action='Send beat to EK-1 →';
        if(ready)target='ek';
      } else {
        message=ready?'Press Play beat, then play the keys. Use Bird keys for your pads on C4–B4.':
          (issue || 'Press Bird keys to play your pads on C4–B4.');
        if(!ready){action=issue?'Edit beat in SU-1':'Build a beat in SU-1';target='su';}
      }
      hint.textContent=message;
      guide.dataset.next=target;
      next.hidden=!action;
      next.disabled=!target;
      next.textContent=action;
      next.onclick=target?()=>go(target):null;
    }
    const find=q=>bar.querySelector(q);
    const dialog=find('dialog');
    find('.memory').onclick=()=>{
      find('.notice').hidden=true;
      dialog.showModal();
    };
    find('.close').onclick=()=>dialog.close();
    let timeout;
    function status(message){
      clearTimeout(timeout);
      find('.message').textContent=message;
      const notice=find('.notice');
      notice.textContent=message;
      notice.hidden=!message||dialog.open;
      if(!notice.hidden) timeout=setTimeout(()=>notice.hidden=true,5000);
    }
    find('.notice').hidden=true;
    const button=(parent,label,fn)=>{
      const b=document.createElement('button'); b.type='button'; b.textContent=label;
      b.onclick=fn; find(parent).append(b); return b;
    };
    let db,p=fresh(),ready=false,previous='',chain=Promise.resolve(),timer;
    const name=find('input'), expiry=find('[data-expiry]'), remove=find('[data-delete]');
    async function deleteProject(item,row) {
      if(!db || !item.revision) return;
      const current=item===p;
      const title=current?name.value:item.name;
      if(!confirm('Delete “'+title+'” from this browser? This cannot be undone.')) return;
      try {
        if(current) {
          clearTimeout(timer);
          bar.inert=true;
          await chain.catch(()=>{});
        }
        await commit(db,item,true);
        if(current) {
          ready=false;
          location.replace(location.pathname);
        } else {
          row.remove();
          status('Project deleted.');
        }
      } catch(e) {bar.inert=false;report(e);}
    }
    remove.onclick=()=>deleteProject(p);
    expiry.onchange=()=>save(true).catch(report);
    function describe() {
      guideProject();
      const pat=p.pattern;
      find('.memory').title='MMS-1 · '+p.name;
      find('.session span').textContent=p.name+' · '+slots(pat).filter(Boolean).length+' sounds'+
        (pat?' · '+pat.tempo+' BPM · '+pat.lengthTicks/pat.stepTicks+' steps':'');
    }
    function snapshot() {
      p.name=name.value.trim().slice(0,60)||'My Bird Jam';
      p.expiryDays=Number(expiry.value);
      adapter.read(p);
      describe();
      return JSON.stringify([p.name,p.pattern,p.master,p.keyboard,p.expiryDays]);
    }
    function save(force=false) {
      chain=chain.catch(()=>{}).then(async()=>{
        if(!ready) throw Error('Wait for the project to load.');
        const data=snapshot();
        if(data===previous && (!force || p.revision)) return;
        if(!db) throw Error('Local storage unavailable. Export a project file.');
        await commit(db,p);
        remove.hidden=false;
        if(new URLSearchParams(location.search).get('mms')!==p.id){
          const here=new URL(location.href);here.searchParams.set('mms',p.id);history.replaceState(null,'',here);
        }
        previous=data;
        if(p.pattern?.tracks.some(t=>t.sample?.source==='local')) status('Saved locally · Reattach local samples after switching.');
        else find('.message').textContent='Saved locally';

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
      const model=target.toUpperCase()+'-1';
      const b=button('.routes',title,()=>go(target));
      const label=document.createElement('small');
      label.textContent=model;
      b.prepend(label);
      b.title=actions[key][target] || 'Current instrument';
      b.setAttribute('aria-label',model+' '+title+(key===target?'':', '+b.title));
      if(key===target) { b.setAttribute('aria-current','page'); b.disabled=true; }

    }
    find('.session button').onclick=()=>go(key==='sb'?'su':key,demo());
    find('[data-save]').onclick=()=>{
      try {
        if(!ready) return;
        snapshot();
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify({...p,expiryDays:undefined})],{type:'application/json'}));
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
    guide.inert=bar.inert=true;
    try {
      db=await database();
      const list=await listProjects(db);
      const id=new URLSearchParams(location.search).get('mms');
      for(const item of list.sort((a,b)=>b.updated-a.updated)) {
        if(item.id===id) {p=item;continue;}
        const row=document.createElement('div');
        const open=button('.recent',item.name,()=>go(key,item));
        const date=document.createElement('small');
        date.textContent=new Date(item.updated).toLocaleString();
        open.append(date);
        const del=button('.recent','Delete',()=>deleteProject(item,row));
        del.dataset.delete='';
        del.setAttribute('aria-label','Delete '+item.name+' · '+date.textContent);
        row.append(open,del);
        find('.recent').append(row);
      }
      if(id&&!p.revision) status('Project missing in this browser. Open an exported copy.');
      if(p.revision) {
        name.value=p.name;
        expiry.value=String(p.expiryDays||0);
        remove.hidden=false;
        remove.setAttribute('aria-label','Delete current project');
        describe();
        status('Opening project…');
        const message=await adapter.load(p,(label,fn)=>{
          const b=button('.extras',label.startsWith('Bird')?'Bird keys':'► Play beat',fn);
          b.title=label;
          b.setAttribute('aria-label',label);
          return b;
        },status);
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
    guide.inert=bar.inert=false;
    function changed(){
      clearTimeout(timer);
      timer=setTimeout(()=>save().catch(report),350);
    }
    for(const event of ['click','input','change','keyup','mms-edit'])document.addEventListener(event,changed,true);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)save().catch(report);});
    window.addEventListener('pageshow',e=>{if(e.persisted && p.revision) location.reload();});
  }
  window.MMS={mount,build,slots,beatInfo};
})();
