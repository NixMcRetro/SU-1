/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';import assert from 'node:assert/strict';import * as exchange from '../src/exchange.mjs';
globalThis.StepUpExchange=exchange;await import('../src/preview.js');
const {mixPlan}=StepUpPreview;
const sample=(time,duration,peak=.02,channels=1)=>({time,duration,asset:{peak,buffer:{numberOfChannels:channels}},gain:1,velocity:127});
test('quiet single sample gains up to 4x rather than fixed attenuation',()=>{const e=sample(0,.2),p=mixPlan({duration:2,events:[e]});assert.equal(p.events[0].outputGain,4);assert.equal(p.mixScale,1);assert.equal(e.outputGain,undefined);});
test('overlapping stereo tails across repeated cycles remain bounded',()=>{const p=mixPlan({duration:1,events:[sample(.9,2.2,1,2),sample(.1,.2,1,2)]});assert(p.mixScale<1);assert(2*(3*p.events[0].outputGain+p.events[1].outputGain)<=.60000001);});
test('non-overlapping notes retain individual gain',()=>{const p=mixPlan({duration:1,events:[{time:0,duration:.1,gain:1,velocity:127},{time:.1,duration:.1,gain:1,velocity:127}]});assert.equal(p.mixScale,1);assert.equal(p.events[0].outputGain,.3);});
test('silent samples stay silent',()=>{assert.equal(mixPlan({duration:1,events:[sample(0,.1,0)]}).events[0].outputGain,0);});
