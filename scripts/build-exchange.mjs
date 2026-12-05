/* SPDX-License-Identifier: GPL-3.0-only */
import {readFileSync,writeFileSync} from 'node:fs';
const input=new URL('../src/exchange.mjs',import.meta.url);
const output=new URL('../src/exchange.browser.js',import.meta.url);
const source=readFileSync(input,'utf8');
const names=[];
const body=source.replace(/^export (const|function) ([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>{names.push(name);return `${kind} ${name}`;});
if(/^(?:export|import)\b/m.test(body)||!names.length)throw Error('Unsupported exchange source module syntax');
const result='/* Generated from exchange.mjs by scripts/build-exchange.mjs; do not edit. SPDX-License-Identifier: GPL-3.0-only */\n(function(){\n"use strict";\n'+body+'\n  globalThis.StepUpExchange=Object.freeze({'+names.join(',')+'});\n})();\n';
if(process.argv.includes('--check')){if(readFileSync(output,'utf8')!==result)throw Error('Browser exchange build is stale');}
else writeFileSync(output,result);
