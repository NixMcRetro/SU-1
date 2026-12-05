/* SPDX-License-Identifier: GPL-3.0-only */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as exchange from '../src/exchange.mjs';
const sandbox={TextEncoder};
runInNewContext(readFileSync(new URL('../src/exchange.browser.js',import.meta.url),'utf8'),sandbox);
const browser=sandbox.StepUpExchange;
test('classic script exposes exactly the exchange API',()=>assert.deepEqual(Object.keys(browser).sort(),Object.keys(exchange).sort()));
test('classic script and module agree for valid and invalid patterns',()=>{
 const pattern={format:'stepup-pattern',version:1,ppqn:480,tempo:120,timeSignature:[4,4],lengthTicks:1920,stepTicks:120,swing:.25,tracks:[]};
 const json=JSON.stringify(pattern);assert.equal(JSON.stringify(browser.importPattern(json)),JSON.stringify(exchange.importPattern(json)));
 assert.equal(browser.playbackTick(120,120,.25),exchange.playbackTick(120,120,.25));
 assert.throws(()=>browser.importPattern(JSON.stringify({...pattern,version:2})),/unsupported value/);
});
