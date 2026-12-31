import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate,shapeIdentity,clueIdentity} from '../js/generator.js';
import {createDifficulty,forceSummary} from '../js/difficulty.js';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url)));
const easy=read('complements/faciles.json'),rate=createDifficulty(easy);
assert.equal(new Set(easy.map(r=>r[0])).size,easy.length);
assert.equal(rate({word:'AA',clue:'Lave volcanique rugueuse'}),3);
assert.equal(rate({word:'AA',clue:'Sigle obscur'}),4);
const theme=read('themes/culture-facile.json').rows.map(([word,clue])=>({word,clue}));
assert(theme.every(w=>rate(w)===0));
const safe=easy.filter(r=>r[2]===0).map(([word,clue])=>({word,clue,filler:true}));
let prior=[];
for(let i=0;i<2;i++){
 const g=generate(theme,10,10,{baseFillers:safe,strictOnly:true,budgetMs:2500,seed:'easy-'+i,avoidShapeFingerprints:prior});
 assert(g.stats.strict);assert.equal(forceSummary(g.placed,rate).force,0);assert.equal(g.stats.duplicateClues,0);assert.equal(g.shapeFingerprint,shapeIdentity(g.cells,10,10));assert(!prior.includes(g.shapeFingerprint));prior.push(g.shapeFingerprint);
 console.log('Force 0',g.shapeFingerprint,g.placed.length);
}
const baseFillers=['2','3','4','5','longs'].flatMap(x=>read('complements/'+x+'.json')).map(([word,clue])=>({word,clue,filler:true}));
const bankFillers=[...new Map(read('themes/index.json').flatMap(x=>{const t=read('themes/'+x+'.json');return t.adult?[]:t.rows.map(([word,clue])=>[word,{word,clue}])})).values()];
const words=read('themes/espace.json').rows.map(([word,clue])=>({word,clue}));prior=[];
for(let i=0;i<3;i++){
 const g=generate(words,20,15,{baseFillers,bankFillers,strictOnly:true,budgetMs:2500,seed:'shape-'+i,avoidShapeFingerprints:prior});
 assert(g.stats.strict);assert(!prior.includes(g.shapeFingerprint));assert(!g.repeatedShape);assert.equal(new Set(g.placed.map(w=>clueIdentity(w.clue))).size,g.placed.length);prior.push(g.shapeFingerprint);
 console.log('20x15',g.shapeFingerprint,g.stats.crossingCoverage);
}
console.log('PASS easy cap and actual shape diversity');
