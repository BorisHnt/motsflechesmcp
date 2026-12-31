import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate,clueIdentity} from '../js/generator.js';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url)));
const baseFillers=['2','3','4','5','longs'].flatMap(x=>read('complements/'+x+'.json')).map(([word,clue])=>({word,clue,filler:true}));
const bankFillers=[...new Map(read('themes/index.json').flatMap(x=>{const t=read('themes/'+x+'.json');return t.adult?[]:t.rows.map(([word,clue])=>[word,{word,clue}])})).values()];
const inputs=theme=>read('themes/'+theme+'.json').rows.map(([word,clue])=>({word,clue}));
function validate(g,w,h,theme){
 assert.equal(g.width,w);assert.equal(g.height,h);assert(g.stats.strict);
 assert.equal(g.cells.size,w*h);assert.equal(g.stats.empty,0);assert.equal(g.stats.crossingCoverage,100);
 assert.equal(g.stats.components,1);assert.equal(g.stats.separationBars,0);
 assert.equal(new Set(g.placed.map(v=>v.word)).size,g.placed.length);
 assert.equal(new Set(g.placed.map(v=>clueIdentity(v.clue))).size,g.placed.length);
 const allowed=new Set([...inputs(theme),...baseFillers,...bankFillers].map(v=>v.word));
 for(const [pos,c] of g.cells){if(c.type==='letter'){assert(c.words.h&&c.words.v);assert(allowed.has(c.words.h)&&allowed.has(c.words.v))}else assert(c.items.length>=1&&c.items.length<=2)}
}
function test(w,h,theme,seed,budgetMs=2500,avoidFingerprints=[]){
 let first;const g=generate(inputs(theme),w,h,{baseFillers,bankFillers,seed,budgetMs,strictOnly:true,avoidFingerprints,onBest:c=>{validate(c,w,h,theme);first??=Date.now()-t}});
 validate(g,w,h,theme);assert(!avoidFingerprints.includes(g.fingerprint));console.log(w+'x'+h,theme,first+' ms first candidate',g.stats.theme+' thematic words',g.fingerprint);return g;
}
let t=Date.now();const g=test(20,15,'espace','test-space');t=Date.now();test(20,15,'espace','test-space-2',2500,[g.fingerprint]);
for(const [w,h,theme] of [[15,20,'code'],[20,20,'mer'],[25,15,'trains'],[15,25,'espace'],[16,15,'espace'],[25,20,'mer'],[30,20,'code'],[20,30,'espace'],[20,10,'trains'],[10,20,'mer'],[10,10,'espace'],[16,12,'code'],[12,8,'trains']]){t=Date.now();test(w,h,theme,'regression',w*h>=150?5000:3000)}
// Strict mode must never replace a missing solution with an invalid dense board.
let threw=false;try{generate([{word:'ZZ',clue:'Test'}],20,15,{seed:'impossible',strictOnly:true,allowFiller:false,budgetMs:1000})}catch{threw=true}assert(threw);
console.log('Strict generator regression passed.');
