// Reviewed pairs are the only entries admitted in force 0 or 1.
// Levels 2–4 are conservative clue-based estimates, not measured solve times.
export const difficultyLabels=['Très facile','Facile','Moyen','Difficile','Expert'];
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9]/g,'');
const key=(word,clue)=>word+'|'+norm(clue);
export function createDifficulty(rows=[]){
 const reviewed=new Map(rows.map(([word,clue,level])=>[key(word,clue),level])),familiar=new Set(rows.map(r=>r[0]));
 return ({word,clue})=>{
  const exact=reviewed.get(key(word,clue));if(exact!==undefined)return exact;
  const c=norm(clue),text=String(clue).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(/\b(sigle|abreviation|abrege|symbole|code pays|latin|grec ancien|anciennement|heraldique|mythologie|scrabble|dialecte|designation|archa[iï]que|vieilli|obsolete)\b/.test(text)||/en (anglais|russe|allemand|espagnol|italien|japonais|chinois|arabe)/.test(text))return 4;
  if(/\b(espece|molecule|minerai|enzyme|taxon|famille|genre botanique|chimique|toponyme|philosophie|mathematique|physique|unite|periode|conjugue|subjonctif|participe|imparfait|passe simple|terme|designation)\b/.test(text)||word.length<=2||word.length>=10||c.length<7)return 3;
  // Unreviewed short definitions are not certified "easy".
  return familiar.has(word)?2:3;
 }
}
export function forceSummary(placed,rate){
 const counts=[0,0,0,0,0];for(const w of placed)counts[rate(w)]++;
 const total=placed.length,mean=total?counts.reduce((sum,n,i)=>sum+n*i,0)/total:0;
 let peak=-1;for(let i=0;i<counts.length;i++)if(counts[i])peak=i;
 return {counts,total,mean:Math.round(mean*100)/100,force:Math.max(0,peak)};
}
