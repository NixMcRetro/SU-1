/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import {SB1,importSampleBank,importPattern,resolveSoundBorbReferences,playbackTick} from '../src/exchange.mjs';
const ids=new Set(['beep-boop-001']);
const bank=()=>({format:'soundborb-sample-bank',version:1,...SB1,slots:['beep-boop-001',null,null,'beep-boop-001',...Array(8).fill(null)]});
const pattern=()=>({format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:0,tracks:[{id:'t1',name:'Borb',type:'sample',sample:{source:'soundborb',id:'beep-boop-001',profile:'original'},gain:.8,pan:0,mute:false,solo:false,events:[{tick:0,velocity:100}]},{id:'t2',name:'Keys',type:'midi',channel:1,program:0,gain:1,pan:0,mute:false,solo:false,events:[{tick:480,note:60,velocity:90,gateTicks:240}]}]});
const read=p=>importPattern(JSON.stringify(p));
test('bank retains nulls, duplicates and ordering',()=>assert.deepEqual(importSampleBank(JSON.stringify(bank()),ids),bank()));
for(const [name,mutate] of [['foreign URL',b=>b.catalogue='https://example.com/'],['unknown ID',b=>b.slots[0]='unknown'],['wrong slot count',b=>b.slots.pop()],['new version',b=>b.version=2],['path as ID',b=>b.slots[0]='../x'],['unknown field',b=>b.extra=true]])test('reject bank '+name,()=>{const b=bank();mutate(b);assert.throws(()=>importSampleBank(JSON.stringify(b),ids));});
test('pattern round trip',()=>assert.deepEqual(read(pattern()),pattern()));
test('stable event sorting without modifying input',()=>{const p=pattern();p.tracks[0].events=[{tick:120,velocity:20},{tick:0,velocity:40},{tick:120,velocity:30}];assert.deepEqual(read(p).tracks[0].events.map(e=>e.velocity),[40,20,30]);assert.equal(p.tracks[0].events[0].tick,120);});
test('trusted ID resolution',()=>{assert.deepEqual(resolveSoundBorbReferences(read(pattern()),ids),pattern());assert.throws(()=>resolveSoundBorbReferences(read(pattern()),new Set()));});
test('local portable IDs and digest',()=>{const p=pattern();p.tracks[0].sample={source:'local',id:'kick-1',sha256:'a'.repeat(64)};assert.deepEqual(read(p),p);});
test('integer swing, off-grid events unchanged',()=>{assert.equal(playbackTick(120,120,.25),150);assert.equal(playbackTick(240,120,.25),240);assert.equal(playbackTick(121,120,.25),121);});
test('gate ending at pattern boundary allowed',()=>{const p=pattern();p.tracks[1].events[0].tick=1680;assert.deepEqual(read(p),p);});
for(const [name,mutate] of [['unknown version',p=>p.version=2],['out of range tempo',p=>p.tempo=301],['invalid step grid',p=>p.lengthTicks=1919],['duplicate track',p=>p.tracks[1].id='t1'],['zero velocity',p=>p.tracks[1].events[0].velocity=0],['bad channel',p=>p.tracks[1].channel=0],['negative gate',p=>p.tracks[1].events[0].gateTicks=-1],['crossing boundary',p=>p.tracks[1].events[0].tick=1800],['swing crossing boundary',p=>{p.swing=.5;p.tracks[1].events[0].tick=1800;p.tracks[1].events[0].gateTicks=120;}],['absolute local path',p=>p.tracks[0].sample={source:'local',id:'/tmp/foo'}],['arbitrary sample URL',p=>p.tracks[0].sample.url='https://example.com/'],['invalid profile',p=>p.tracks[0].sample.profile='magic'],['too many tracks',p=>p.tracks=Array(13).fill(p.tracks[0])],['too many events',p=>p.tracks[0].events=Array(4097).fill(p.tracks[0].events[0])]])test('reject pattern '+name,()=>{const p=pattern();mutate(p);assert.throws(()=>read(p));});
test('malformed and oversized JSON rejected',()=>{assert.throws(()=>importPattern('{'));assert.throws(()=>importPattern(' '.repeat(1048577)));});
