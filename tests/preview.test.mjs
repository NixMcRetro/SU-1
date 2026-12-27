/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import {importPattern,previewPlan,previewWindow} from '../src/exchange.mjs';
const track={id:'t1',name:'Notes',type:'midi',channel:1,program:0,gain:1,pan:0,mute:false,solo:false,events:[{tick:0,note:60,velocity:100,gateTicks:60},{tick:120,note:62,velocity:80,gateTicks:60}]};
const base=()=>structuredClone({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:.5,tracks:[track]});
const plan=p=>previewPlan(importPattern(JSON.stringify(p)));
test('score timing and gate duration follow tempo and integer swing',()=>{const a=plan(base());assert.equal(a.duration,2);assert.equal(a.stepDuration,.125);assert.equal(a.events[1].time,.1875);assert.equal(a.events[1].duration,.0625);});
test('half-open windows partition events exactly and do not accumulate drift',()=>{const a=plan(base());assert.deepEqual(previewWindow(a,0,.1875).map(e=>e.time),[0]);assert.deepEqual(previewWindow(a,.1875,.2).map(e=>e.time),[.1875]);assert.deepEqual(previewWindow(a,1999.99,2000.2).map(e=>e.time),[2000,2000.1875]);});
test('mute takes precedence over solo, and zero gain is silent',()=>{const p=base();p.tracks[0].mute=true;p.tracks[0].solo=true;assert.equal(plan(p).events.length,0);p.tracks[0].mute=false;p.tracks[0].gain=0;assert.equal(plan(p).events.length,0);});
test('solo excludes other tracks and preserves stereo pan',()=>{const p=base();p.tracks.push({...structuredClone(p.tracks[0]),id:'t2',pan:-.7,solo:true});assert.equal(plan(p).events.length,2);assert.equal(plan(p).events[0].pan,-.7);});
test('unresolved audible sample tracks fail explicitly rather than silently omit notes',()=>{const p=base();p.tracks.push({id:'t2',name:'Sample',type:'sample',gain:1,pan:0,mute:false,solo:false,sample:{source:'local',id:'test'},events:[{tick:0,velocity:100}]});assert.throws(()=>plan(p),/Unresolved sample/);p.tracks[1].mute=true;assert.equal(plan(p).events.length,2);});
test('preview bounds dense scores and scheduling windows',()=>{const p=base();p.tracks[0].events=Array.from({length:513},()=>({tick:0,note:60,velocity:100,gateTicks:60}));assert.throws(()=>plan(p),/512/);assert.throws(()=>previewWindow(plan(base()),0,2),/window/);});

test('resolved one-shot uses sample duration and the same swing clock',()=>{const p=base();p.tracks[0]={id:'t1',name:'Sample',type:'sample',sample:{source:'local',id:'kick'},gain:1,pan:.5,mute:false,solo:false,events:[{tick:120,velocity:80}]};const a={duration:.25};const q=previewPlan(importPattern(JSON.stringify(p)),ref=>ref.id==='kick'?a:null);assert.equal(q.events[0].time,.1875);assert.equal(q.events[0].duration,.25);assert.equal(q.events[0].asset,a);assert.equal(q.events[0].pan,.5);assert.equal(previewWindow(q,2,2.3)[0].time,2.1875);});

test('partition fast short loops over many cycles without duplicate scheduling',()=>{const p=base();p.tempo=300;p.lengthTicks=480;const a=plan(p),hits=[];for(let i=0;i<1000;i++)hits.push(...previewWindow(a,i*.02,(i+1)*.02).map(e=>e.time));assert.equal(hits.length,200);assert.equal(new Set(hits).size,hits.length);assert(hits.every((t,i)=>i===0||t>hits[i-1]));});
test('short loops skip stored hits and clip sounding gates without changing the saved pattern',()=>{
  const p=base();
  p.storedTicks=p.lengthTicks;
  p.lengthTicks=120;
  p.tracks[0].events[0].gateTicks=360;
  const saved=importPattern(JSON.stringify(p));
  const loop=previewPlan(saved);
  assert.equal(loop.duration,.125);
  assert.equal(loop.events.length,1);
  assert.equal(loop.events[0].duration,.125);
  assert.deepEqual(previewWindow(loop,0,.5).map(e=>e.time),[0,.125,.25,.375]);
  assert.deepEqual(saved,p);
  saved.lengthTicks=saved.storedTicks;
  delete saved.storedTicks;
  assert.equal(plan(saved).events.length,2);
  assert.equal(plan(saved).events[0].duration,.375);
});
test('stored steps are bounded and sample generation flags are booleans',()=>{
  const p=base();
  p.lengthTicks=120;
  assert.throws(()=>plan(p));
  for(const storedTicks of [120,241,7800])assert.throws(()=>plan({...p,storedTicks}));
  p.storedTicks=1920;
  p.tracks.push({id:'s',name:'Sample',type:'sample',sample:{source:'local',id:'s'},
    mute:false,solo:false,gain:1,pan:0,events:[{tick:120,velocity:100,generated:true}]});
  assert.equal(plan(p).events.length,1);
  p.tracks[1].events[0].generated='yes';
  assert.throws(()=>plan(p),/generated/);
});
