import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate,clueIdentity} from '../js/generator.js';
import {createDifficulty} from '../js/difficulty.js';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url)));
const easy=read('complements/faciles.json'),rate=createDifficulty(easy),themes=read('themes/index.json').map(id=>read('themes/'+id+'.json'));
const base=['2','3','4','5','longs'].flatMap(x=>read('complements/'+x+'.json')).map(([word,clue])=>({word,clue,filler:true}));
const neutral=w=>!/(?:symbole (?:du|de|chimique)|code pays|en (?:anglais|russe|allemand|espagnol|italien)|\b(?:latin|grec ancien|acronyme|sigle)\b|astronomi|exoplan|orbital|petrolog|stratigraph|volcanolog|electrochimi)/i.test(w.clue.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
for(const [id,width,height,seed] of [['sexe',16,12,'9e499caffc4dc'],['sexe',12,16,'transpose'],['drogues',16,12,'regression'],['insultes',16,12,'regression'],['espace',16,12,'regression']]){
 const t=themes.find(t=>t.id===id),core=new Set(t.core||[]),words=t.rows.map(([word,clue])=>({word,clue,core:core.has(word),difficulty:rate({word,clue})}));
 const excluded=new Set(themes.filter(t=>t.id!=='culture-facile'&&t.id!==id).flatMap(t=>t.rows.map(r=>r[0])));
 const generic=[...new Map([...base.filter(w=>neutral(w)&&!excluded.has(w.word)),...easy.map(([word,clue])=>({word,clue,filler:true}))].map(w=>[w.word,{...w,difficulty:rate(w)}])).values()];
 const begin=Date.now();let first=null;
 const g=generate(words,width,height,{baseFillers:generic,strictOnly:true,budgetMs:12000,themeTarget:.45,seed,onBest(){first??=Date.now()-begin}});
 assert.equal(g.stats.coverage,100);assert.equal(g.stats.crossingCoverage,100);assert.equal(g.stats.components,1);assert.equal(g.stats.separationBars,0);
 const themeWords=new Set(words.map(w=>w.word)),generalWords=new Set(generic.map(w=>w.word));assert(g.placed.every(w=>w.filler?generalWords.has(w.word):themeWords.has(w.word)));
 assert.equal(new Set(g.placed.map(w=>clueIdentity(w.clue))).size,g.placed.length);assert(first!==null);
 console.log(id,width,height,'first',first,'ms',g.stats.theme+'/'+g.placed.length,'theme',g.shapeFingerprint);
}
