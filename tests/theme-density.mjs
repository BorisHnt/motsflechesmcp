import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generate,clueIdentity} from '../js/generator.js';
import {createDifficulty} from '../js/difficulty.js';
const read=p=>JSON.parse(readFileSync(new URL('../data/'+p,import.meta.url)));
const easy=read('complements/faciles.json'),rate=createDifficulty(easy);
const themes=read('themes/index.json').map(id=>read('themes/'+id+'.json'));
const base=['2','3','4','5','longs'].flatMap(x=>read('complements/'+x+'.json')).map(([word,clue])=>({word,clue,filler:true}));
const neutral=w=>!/(?:symbole (?:du|de|chimique)|code pays|en (?:anglais|russe|allemand|espagnol|italien)|\b(?:latin|grec ancien|acronyme|sigle)\b|astronomi|exoplan|orbital|petrolog|stratigraph|volcanolog|electrochimi)/i.test(w.clue.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
for(const id of ['drogues','espace','trains']){
 const current=themes.find(t=>t.id===id),core=new Set(current.core||[]);
 const themeWords=current.rows.map(([word,clue])=>({word,clue,core:core.has(word),difficulty:rate({word,clue})}));
 const excluded=new Set(themes.filter(t=>t.id!=='culture-facile'&&t.id!==id).flatMap(t=>t.rows.map(r=>r[0])));
 const generic=[...new Map([...base.filter(w=>neutral(w)&&!excluded.has(w.word)),...easy.map(([word,clue])=>({word,clue,filler:true}))].map(w=>[w.word,{...w,difficulty:rate(w)}])).values()];
 const selected=new Set(themeWords.map(w=>w.word)),general=new Set(generic.map(w=>w.word));
 const g=generate(themeWords,12,8,{baseFillers:generic,strictOnly:false,budgetMs:10000,themeTarget:0.6,themeMinimum:true,seed:'density-'+id});
 assert(g.stats.themeShare>=0.6);assert(g.stats.coverage>=90);assert.equal(g.stats.components,1);
 assert(g.placed.every(w=>w.filler?general.has(w.word):selected.has(w.word)));assert.equal(new Set(g.placed.map(w=>clueIdentity(w.clue))).size,g.placed.length);
 console.log(id,g.stats.theme+'/'+g.placed.length,'theme',g.stats.core,'core',g.stats.coverage+'% filled');
}
assert.throws(()=>generate([{word:'ZZ',clue:'Test impossible'}],12,8,{strictOnly:true,themeMinimum:true,themeTarget:1,budgetMs:500,seed:'impossible'}));
console.log('PASS thematic isolation and honest minimum');
