import {createDifficulty,forceSummary,difficultyLabels} from './difficulty.js?v=4.4';
import {createPlayer} from './play.js?v=4.2';
import {createGridView} from './grid-view.js?v=4.2';
const $=s=>document.querySelector(s),data=$('#data'),grid=$('#grid'),status=$('#status');let show=false,lastGrid=null;
const view=createGridView(grid);
const play=createPlayer(grid,{bar:$('#play-bar'),status:$('#play-status'),checkButton:$('#play-check'),resetButton:$('#play-reset'),onChange:()=>saveGridSession()});
// Load editable, versioned static corpora. An incomplete load is an explicit error.
const json=async path=>{
  const response=await fetch(new URL('../data/'+path,import.meta.url),{cache:'no-cache'});
  if(!response.ok)throw Error(path+' : HTTP '+response.status);
  return response.json();
};
const validRow=r=>Array.isArray(r)&&r.length===2&&typeof r[0]==='string'&&/^[A-Z]{2,40}$/.test(r[0])&&typeof r[1]==='string'&&r[1].trim().length>0;
let themes,baseFillers,easyRows,rateDifficulty;
try{
  $('#status').textContent='Chargement des corpus…';
  const [ids,reserves,easy]=await Promise.all([json('themes/index.json'),Promise.all(['2','3','4','5','longs'].map(n=>json('complements/'+n+'.json'))),json('complements/faciles.json')]);
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!/^[a-z0-9_-]+$/.test(id)))throw Error('Index des thèmes invalide');
  themes=await Promise.all(ids.map(async id=>{const t=await json('themes/'+id+'.json');if(t.id!==id||typeof t.label!=='string'||typeof t.group!=='string'||!Array.isArray(t.rows)||!t.rows.every(validRow))throw Error('Corpus invalide : '+id);return t}));
  if(reserves.some(rows=>!Array.isArray(rows)||!rows.every(validRow)))throw Error('Réserve de compléments invalide');
  if(!Array.isArray(easy)||!easy.every(r=>Array.isArray(r)&&r.length===3&&validRow(r.slice(0,2))&&[0,1].includes(r[2])))throw Error('Corpus facile invalide');
  easyRows=easy;rateDifficulty=createDifficulty(easyRows);
  // Do not change clues in existing themes or normal mode: easy overrides are used only with a force ceiling.
  baseFillers=reserves.flat().map(([word,clue])=>({word,clue,filler:true}));
  $('#status').textContent='Prêt · '+themes.length+' thèmes · '+baseFillers.length+' mots de complément.';
  for(const id of ['theme-select','adult-toggle','generate'])$('#'+id).disabled=false;
}catch(err){
  $('#status').textContent='Impossible de charger le dictionnaire : '+err.message+'. Recharge la page.';
  throw err;
}
const themeSelect=$('#theme-select'),seedInput=$('#seed'),autoSeed=$('#auto-seed');
let showAdult=false;
const adultIds=new Set(themes.filter(t=>t.adult).map(t=>t.id));
const visibleThemes=()=>themes.filter(t=>!t.adult||showAdult);
function bankFor(theme){
  const authorized=t=>{
    const selected=theme===t.id||theme==='mix'&&selectedMix.has(t.id);
    // Adult themes are only ever used if explicitly selected and enabled.
    if(t.adult)return showAdult&&selected;
    return selected||$('#cross-themes').checked;
  };
  const bank=new Map();
  for(const t of themes.filter(authorized)){
    const thematic=theme===t.id||theme==='mix'&&selectedMix.has(t.id);
    for(const [word,clue] of t.rows){const w={word,clue,thematic,core:thematic&&Array.isArray(t.core)&&t.core.includes(word),...(thematic&&theme==='mix'?{mixTheme:t.id}:{})};if(!bank.has(word)||thematic&&!bank.get(word).thematic)bank.set(word,w)}
  }
  return [...bank.values()];
}
const themeGroups=new Map();for(const t of themes){let group=themeGroups.get(t.group);if(!group){group=document.createElement('optgroup');group.label=t.group;if(!t.adult)themeSelect.append(group);themeGroups.set(t.group,group)}const o=document.createElement('option');o.value=t.id;o.textContent=t.label+' ('+t.rows.length+')';group.append(o)}
function freshSeed(){const n=new Uint32Array(2);crypto.getRandomValues(n);return [...n].map(x=>x.toString(16).padStart(8,'0')).join('')}
seedInput.value=freshSeed();seedInput.addEventListener('input',()=>{autoSeed.checked=false;savePreferences()});
const csvCell=v=>'"'+String(v).replace(/"/g,'""')+'"';
let selectedMix=new Set(visibleThemes().map(t=>t.id)),mixedOrigins=new Map();
const mixPanel=$('#mix-panel'),mixOptions=$('#mix-themes');
const mixBoxes=new Map(),mixLabels=new Map();
for(const t of themes){const label=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.value=t.id;mixBoxes.set(t.id,input);mixLabels.set(t.id,label);label.hidden=!!t.adult;label.append(input,document.createTextNode(t.label));mixOptions.append(label);input.addEventListener('change',()=>{if(input.checked)selectedMix.add(t.id);else selectedMix.delete(t.id);mixChanged()})}
function mixHash(value){let h=2166136261;for(let i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619)}h^=h>>>16;h=Math.imul(h,0x85ebca6b);h^=h>>>13;return h>>>0}
function sampleMix(seed,limit=300){
  const groups=visibleThemes().filter(t=>selectedMix.has(t.id)).map(t=>({id:t.id,rows:t.rows.map(row=>({row,rank:mixHash(seed+'|'+t.id+'|'+row[0])})).sort((a,b)=>a.rank-b.rank).map(x=>x.row),cursor:0})).sort((a,b)=>mixHash(seed+'|'+a.id)-mixHash(seed+'|'+b.id));
  const result=[],seen=new Set(),origins=new Map();let more=true;
  while(more&&result.length<limit){more=false;for(const t of groups){while(t.cursor<t.rows.length){const row=t.rows[t.cursor++];if(seen.has(row[0]))continue;seen.add(row[0]);origins.set(row[0],t.id);result.push(row);more=true;break}if(result.length>=limit)break}}
  return {rows:result,origins};
}
function refreshMixPanel(){
  mixPanel.hidden=themeSelect.value!=='mix';
  for(const [id,el] of mixBoxes)el.checked=selectedMix.has(id);
  const total=new Set(visibleThemes().filter(t=>selectedMix.has(t.id)).flatMap(t=>t.rows.map(r=>r[0]))).size;
  $('#mix-count').textContent=selectedMix.size+' thème(s) · '+total+' mots distincts disponibles'+(total>300?' · jusqu’à 300 tirés par seed':'');
}
function applyMix(seed){const {rows,origins}=sampleMix(seed);mixedOrigins=origins;data.value=rows.map(row=>row.map(csvCell).join(';')).join('\n');return rows}
function mixChanged(){applyMix(seedInput.value);clearDisplayed();refreshMixPanel();status.textContent=selectedMix.size?selectedMix.size+' thèmes sélectionnés · '+entries().length+' mots prêts.':'Sélectionne au moins un thème.';savePreferences()}
$('#mix-all').onclick=()=>{selectedMix=new Set(visibleThemes().map(t=>t.id));mixChanged()};
$('#mix-none').onclick=()=>{selectedMix.clear();mixChanged()};
function refreshAdultUI(){
  const group=themeGroups.get('Thèmes +18');
  if(showAdult){if(!group.isConnected)themeSelect.append(group)}else if(group.isConnected)group.remove();
  for(const id of adultIds)mixLabels.get(id).hidden=!showAdult;
  $('#adult-toggle').setAttribute('aria-pressed',String(showAdult));
  $('#adult-toggle').title=showAdult?'Masquer les thèmes adultes':'Afficher les thèmes adultes';
}
$('#adult-toggle').onclick=()=>{
  showAdult=!showAdult;
  if(!showAdult){
    const wasAdult=adultIds.has(themeSelect.value),hadAdultMix=[...selectedMix].some(id=>adultIds.has(id));
    for(const id of adultIds)selectedMix.delete(id);
    if(wasAdult){themeSelect.value='';data.value='';clearDisplayed();status.textContent='Thèmes +18 masqués.'}
    else if(themeSelect.value==='mix'&&hadAdultMix){mixChanged()}
  }
  refreshAdultUI();savePreferences();
};
function clearDisplayed(){lastGrid=null;lastSignature=null;show=false;play.clearGrid();saveGridSession();grid.replaceChildren();view.clear();$('#print-document').replaceChildren();$('#metrics').replaceChildren();$('#unplaced').textContent='';$('#solution').disabled=true;$('#print').disabled=true}
themeSelect.addEventListener('change',()=>{$('#cross-themes').checked=false;if(themeSelect.value==='culture-facile')$('#difficulty').value='0';refreshMixPanel();if(themeSelect.value==='mix'){mixChanged();return}const t=themes.find(t=>t.id===themeSelect.value);if(!t){savePreferences();return}data.value=t.rows.map(row=>row.map(csvCell).join(';')).join('\n');clearDisplayed();status.textContent=t.label+' · '+t.rows.length+' mots prêts à être placés.';savePreferences()});
data.addEventListener('input',()=>{themeSelect.value='';lastSignature=null;savePreferences()});
function parse(text){let sep=text.split('\n')[0].includes(';')?';':',';let rows=[],row=[],field='',q=false;for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(q&&text[i+1]==='"'){field+='"';i++}else q=!q}else if(c===sep&&!q){row.push(field);field=''}else if((c==='\n'||c==='\r')&&!q){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field=''}else field+=c}row.push(field);if(row.some(x=>x.trim()))rows.push(row);return rows}
function entries(source=data){let rows=parse(source.value);if(rows[0]&&/^(mot|word)$/i.test(rows[0][0].trim()))rows.shift();return rows.map((r,i)=>({word:(r[0]||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\s\-']/g,''),clue:(r[1]||'').trim(),line:i+1})).filter(x=>x.word&&x.clue&&/^[A-Z]+$/.test(x.word))}
$('#file').onchange=async e=>{let f=e.target.files[0];if(!f)return;data.value=await f.text();themeSelect.value='';clearDisplayed();status.textContent=`${entries().length} mots valides importés.`;savePreferences()};
let generating=false, lastSignature=null;
const prefsKey='motsfleches.studio.v2',gridSessionKey='motsfleches.grid.session.v1',historyKey='motsfleches.seed-history.v1';
function readTab(key){try{return JSON.parse(sessionStorage.getItem(key)||'null')}catch{return null}}
function writeTab(key,value){try{sessionStorage.setItem(key,JSON.stringify(value));return true}catch{return false}}
function removeTab(key){try{sessionStorage.removeItem(key)}catch{}}
function recentHistory(){return readTab(historyKey)||[]}
function recordGrid(key,g){if(!g.fingerprint)return;const history=recentHistory().filter(r=>r.key!==key||r.fingerprint!==g.fingerprint);history.push({key,fingerprint:g.fingerprint,shapeFingerprint:g.shapeFingerprint,shapeMask:g.shapeMask});writeTab(historyKey,history.slice(-120))}
function saveGridSession(){
  if(!lastGrid){removeTab(gridSessionKey);return}
  writeTab(gridSessionKey,{grid:{...lastGrid,cells:[...lastGrid.cells]},signature:lastSignature,show,playEntries:play.serialise()});
}
function savePreferences(){
  const count=$('#custom-count');if(count)count.textContent=entries($('#custom-fillers')).length+' mot(s) de complément personnalisé(s).';
  refreshMixPanel();const prefs={theme:themeSelect.value,showAdult,mixThemes:[...selectedMix],seed:seedInput.value,autoSeed:autoSeed.checked,strictOnly:$('#strict-only').checked,data:data.value,customFillers:$('#custom-fillers').value,cols:$('#cols').value,rows:$('#rows').value,fillers:$('#fillers').checked,time:$('#search-time').value,difficulty:$('#difficulty').value,crossThemes:$('#cross-themes').checked,crossThemeFor:themeSelect.value,themeTarget:$('#theme-target').value,themeMinimum:$('#theme-minimum').checked};
  writeTab(prefsKey,prefs);try{localStorage.setItem(prefsKey,JSON.stringify(prefs))}catch{}
}
try{const saved=readTab(prefsKey)||JSON.parse(localStorage.getItem(prefsKey)||'null');if(saved){showAdult=saved.showAdult===true;refreshAdultUI();data.value=saved.data||'';themeSelect.value=adultIds.has(saved.theme)&&!showAdult?'':saved.theme||'';seedInput.value=saved.seed||freshSeed();if(Array.isArray(saved.mixThemes))selectedMix=new Set(saved.mixThemes.filter(id=>mixBoxes.has(id)&&(showAdult||!adultIds.has(id))));if(themeSelect.value==='mix')applyMix(seedInput.value);else{const t=themes.find(t=>t.id===themeSelect.value);if(t)data.value=t.rows.map(row=>row.map(csvCell).join(';')).join('\n')}autoSeed.checked=saved.autoSeed!==false;$('#strict-only').checked=saved.strictOnly!==false;$('#custom-fillers').value=saved.customFillers||'';$('#cols').value=saved.cols||10;$('#rows').value=saved.rows||10;$('#fillers').checked=saved.fillers!==false;$('#search-time').value=saved.seed?(saved.time||15000):15000;if(!$('#search-time').value)$('#search-time').value='15000';$('#difficulty').value=['auto','0','1','2','3','4'].includes(saved.difficulty)?saved.difficulty:themeSelect.value==='culture-facile'?'0':'auto';$('#cross-themes').checked=saved.crossThemes===true&&saved.crossThemeFor===themeSelect.value;$('#theme-target').value=['0.6','0.45','0.25'].includes(saved.themeTarget)?saved.themeTarget:'0.45';$('#theme-minimum').checked=saved.themeMinimum===true;if(entries().length)status.textContent=entries().length+' mots restaurés.'}}catch{}
refreshAdultUI();refreshMixPanel();
for(const sel of ['#data','#custom-fillers','#cols','#rows','#fillers','#search-time','#seed','#auto-seed','#strict-only','#difficulty','#cross-themes','#theme-target','#theme-minimum']){
  $(sel).addEventListener('change',savePreferences);$(sel).addEventListener('input',savePreferences);
}

let stopCurrent=null,progressStarted=0;
function runGenerator(words,width,height,options){
  return new Promise((resolve,reject)=>{
    let worker;try{worker=new Worker(new URL('./worker.js?v=4.8',import.meta.url),{type:'module'})}catch(err){reject(err);return}
    let best=null,finished=false;
    const cleanup=()=>{if(finished)return;finished=true;clearTimeout(timer);worker.terminate();stopCurrent=null};
    const stop=()=>{cleanup();if(best&&best.placed.length){best.stopped=true;best.stats.elapsedMs=Date.now()-progressStarted;resolve(best)}else reject(Error('Recherche arrêtée, aucune proposition disponible.'))};
    stopCurrent=stop;
    const timer=setTimeout(()=>{if(best&&best.placed.length)stop();else{cleanup();reject(Error('Temps de recherche dépassé.'))}},options.budgetMs+5000);
    worker.onmessage=e=>{const m=e.data;if(m.type==='progress'){if(!best||best.stats.coverage<95)renderProgress(m.progress);return}if(m.type==='best'){if(!best||m.grid.score>best.score){best=m.grid;if(best.stats.coverage>=95){const cells=[...best.cells].map(([pos,c])=>[pos,c.type==='clue'?{type:'clue',items:c.items.map(({text,dir,exit,start,length})=>({text,dir,exit,start,length}))}:{type:'letter'}]);renderProgress({width:best.width,height:best.height,phase:best.repeatedShape?'best-repeat':'best',count:best.placed.length,themeCount:best.stats.theme,themeTarget:best.stats.themeTarget,coverage:best.stats.coverage,cells,active:[]});$('#stop').textContent='Jouer maintenant';}}return}cleanup();m.type==='done'?resolve(m.grid):reject(Error(m.error))};
    worker.onerror=e=>{cleanup();reject(Error(e.message||'Erreur du générateur'))};
    worker.postMessage([words,width,height,options]);
  });
}
function renderProgress(p){
  // The worker never includes answer letters in progress messages.
  const cells=new Map(p.cells),active=new Set(p.active),nodes=new Map(),links=[],fragment=document.createDocumentFragment();
  grid.className='grid building';grid.style.setProperty('--cols',p.width);grid.style.setProperty('--cell',Math.max(30,Math.min(64,Math.floor(740/p.width)))+'px');
  for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++){
    const pos=x+','+y,c=cells.get(pos),el=document.createElement('div');el.className='cell '+(c?.type||'progress-empty')+(active.has(pos)?' placed-now':'');nodes.set(pos,el);
    if(c?.type==='clue'){const layout=clueLayout(c.items);if(layout.columns)el.classList.add('split-columns');layout.items.forEach((item,index)=>{const part=document.createElement('div');part.className='clue-part';const t=document.createElement('span');t.className='clue-text';t.textContent=item.text;part.append(t);el.append(part);links.push({item,anchor:clueAnchor(layout,item,index)})})}
    fragment.append(el);
  }
  for(const {item,anchor} of links){const first=nodes.get(item.start);if(first)first.append(makeArrow(item,anchor))}
  grid.replaceChildren(fragment);view.preview();fitClues();
  $('#progress-label').textContent=p.phase==='best-repeat'?'Grille complète sur une forme déjà jouée · recherche d’une forme différente':p.phase==='best'?(p.coverage===100?'Grille complète trouvée · ':'Grille remplie à '+p.coverage+' % · ')+p.themeCount+'/'+p.count+' mots du thème (objectif '+Math.round((p.themeTarget||.45)*100)+' %) · optimisation en cours (Jouer maintenant pour conserver cette grille)':(p.phase==='structure'?'Recherche de structures sans séparateurs':p.phase==='crossed'?'Recherche sans séparateurs':'Remplissage et optimisation')+' · '+p.count+' mots dans le meilleur aperçu partiel';
}
function generationControls(active){
  for(const sel of ['#theme-select','#adult-toggle','#seed','#auto-seed','#cols','#rows','#fillers','#strict-only','#search-time','#difficulty','#cross-themes','#theme-target','#theme-minimum','#generate','#file','#data','#custom-fillers'])$(sel).disabled=active;
  for(const el of mixPanel.querySelectorAll('input,button'))el.disabled=active;
  $('#stop').hidden=!active;$('#stop').textContent='Arrêter';$('#progress-area').hidden=!active;
  $('#generate').textContent=active?'Recherche…':'Générer';
  $('#solution').disabled=active||!lastGrid;$('#print').disabled=active||!lastGrid;play.setAvailable(!active&&!show);if(active)$('#play-bar').hidden=true;view.setReady(!active&&!!lastGrid);
}
$('#stop').onclick=()=>stopCurrent?.();
async function generateGrid({allowFiller=$('#fillers').checked,strictOnly=$('#strict-only').checked,budgetMs=Number($('#search-time').value)}={}){
  if(generating)throw Error('Une génération est déjà en cours.');
  if(autoSeed.checked||!seedInput.value.trim())seedInput.value=freshSeed();
  const seed=seedInput.value.trim(),theme=themeSelect.value;
  if(theme==='mix')applyMix(seed);
  let words=entries(),width=Number($('#cols').value),height=Number($('#rows').value);
  const difficulty=$('#difficulty').value,cap=difficulty==='auto'?null:Number(difficulty);
  const allowed=w=>cap===null||rateDifficulty(w)<=cap;
  words=words.filter(allowed);
  if(theme==='mix')for(const w of words)w.mixTheme=mixedOrigins.get(w.word);
  if(!words.length)throw Error(cap!==null?'Aucun mot du thème ne correspond à cette force. Choisis Culture générale facile ou augmente la force.':'Ajoute au moins un mot et sa définition.');
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<3||height<3||width>30||height>30)throw Error('Choisis des dimensions entre 3 et 30 cases.');
  if(words.length>300)throw Error('Limite actuelle : 300 mots du thème.');const customFillers=entries($('#custom-fillers')).filter(allowed);if(customFillers.length>1000)throw Error('Limite actuelle : 1 000 compléments personnalisés.');
  if(!allowFiller&&!words.some(w=>w.word.length>=2&&w.word.length<=Math.max(width,height)))throw Error('Aucun mot ne tient dans ces dimensions.');
  if(typeof allowFiller!=='boolean'||!Number.isInteger(budgetMs)||budgetMs<1000||budgetMs>120000)throw Error('Options de génération invalides.');
  const crossThemes=$('#cross-themes').checked,themeTarget=Number($('#theme-target').value)||.45,themeMinimum=$('#theme-minimum').checked;
  const selectedIds=new Set(theme==='mix'?[...selectedMix]:theme?[theme]:[]);
  // Base dictionaries can also contain specialised terms. Do not let an
  // unrelated theme sneak in through the back door. Curated everyday words
  // remain available with their neutral reviewed definitions.
  const excluded=new Set(themes.filter(t=>t.id!=='culture-facile'&&!selectedIds.has(t.id)).flatMap(t=>t.rows.map(r=>r[0])));
  const coreWords=new Set(themes.filter(t=>selectedIds.has(t.id)).flatMap(t=>Array.isArray(t.core)?t.core:[]));
  const neutral=w=>!/(?:symbole (?:du|de|chimique)|code pays|en (?:anglais|russe|allemand|espagnol|italien)|\b(?:latin|grec ancien|acronyme|sigle)\b|astronomi|exoplan|orbital|petrolog|stratigraph|volcanolog|electrochimi)/i.test(w.clue.normalize('NFD').replace(/[\u0300-\u036f]/g,''));
  // General words first, then reviewed direct definitions override general dictionary definitions.
  // An explicit opt-in reactivates the historical wider bank.
  const general=baseFillers.filter(w=>allowed(w)&&(crossThemes||neutral(w)&&!excluded.has(w.word)));
  const forcedBase=[...new Map([...general,...easyRows.filter(r=>cap===null||r[2]<=cap).map(([word,clue])=>({word,clue,filler:true}))].map(w=>[w.word,{...w,difficulty:rateDifficulty(w)}])).values()];
  const bank=bankFor(theme).filter(allowed).map(w=>({...w,difficulty:rateDifficulty(w)}));
  const preferred=words.map(w=>({...w,core:coreWords.has(w.word),difficulty:rateDifficulty(w)}));
  const historyGroup=JSON.stringify({theme,words:theme==='mix'?[...selectedMix].sort():words.map(x=>x.word),width,height,difficulty,crossThemes,themeTarget,themeMinimum});
  const prior=autoSeed.checked?recentHistory().filter(r=>r.key===historyGroup):[];
  const avoidFingerprints=prior.map(r=>r.fingerprint),avoidShapeFingerprints=prior.map(r=>r.shapeFingerprint).filter(Boolean),avoidShapeMasks=prior.slice(-6).map(r=>r.shapeMask).filter(Boolean);
  // Include the visible previous shape, including saved v4.3 grids without a shape hash.
  if(autoSeed.checked&&lastGrid?.width===width&&lastGrid?.height===height){let mask='';for(let y=0;y<height;y++)for(let x=0;x<width;x++){const c=lastGrid.cells.get(x+','+y);mask+=c?.type==='clue'?'C':c?.type==='letter'?'L':'_'}let h=2166136261;for(const c of width+'x'+height+'|'+mask){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}avoidShapeFingerprints.push((h>>>0).toString(16).padStart(8,'0'));avoidShapeMasks.push(mask)}
  let signature=JSON.stringify({words,width,height,allowFiller,strictOnly,customFillers,seed,budgetMs,engine:19,difficulty,crossThemes,themeTarget,themeMinimum});
  const previous=lastGrid,previousShow=show;
  savePreferences();generating=true;generationControls(true);progressStarted=Date.now();status.textContent='Recherche de la meilleure grille…';$('#metrics').replaceChildren();$('#unplaced').textContent='';
  $('#print-document').replaceChildren();$('#progress-bar').value=0;$('#progress-label').textContent='Préparation de la recherche…';
  renderProgress({width,height,phase:'structure',count:0,cells:[],active:[]});
  const clock=setInterval(()=>{$('#progress-bar').value=Math.min(100,(Date.now()-progressStarted)*100/budgetMs)},150);
  try{
    const g=await runGenerator(preferred,width,height,{allowFiller,customFillers,baseFillers:forcedBase,bankFillers:bank,budgetMs,seed,avoidFingerprints,avoidShapeFingerprints,avoidShapeMasks,themeTarget,themeMinimum,preferFirst:!theme,strictOnly});
    if(themeMinimum&&g.stats.themeShare<themeTarget)throw Error('Objectif thématique non atteint : '+Math.round(g.stats.themeShare*100)+' % sur '+Math.round(themeTarget*100)+' %.');
    if(cap!==null&&g.placed.some(w=>rateDifficulty(w)>cap))throw Error('La grille dépasse la force maximale demandée.');
    g.theme=theme;g.difficultyCap=cap;g.crossThemes=crossThemes;g.themeTarget=themeTarget;g.mixThemes=theme==='mix'?[...selectedMix]:[];
    if(lastGrid&&lastSignature===signature&&lastGrid.score>g.score&&!g.stopped){render(lastGrid);status.textContent+=' · Meilleur essai précédent conservé';}
    else {lastSignature=signature;render(g)}
    recordGrid(historyGroup,lastGrid);
    if(g.stopped)status.textContent+=' · Recherche arrêtée, meilleur essai disponible';
    if(lastGrid.stats.themeShare<themeTarget)status.textContent+=' · Objectif thématique non atteint : '+Math.round(lastGrid.stats.themeShare*100)+' % / '+Math.round(themeTarget*100)+' %';
    if(lastGrid.repeated)status.textContent+=' · Aucune variante différente trouvée dans le temps imparti';
    else if(lastGrid.repeatedShape)status.textContent+=' · Nouvelle liste de mots, mais aucune nouvelle forme valide trouvée dans le temps imparti';
    return lastGrid;
  }catch(err){
    if(previous){render(previous);setSolution(previousShow);if(strictOnly&&!previous.stats.strict)throw Error(err.message+' Ancienne grille conservée : elle peut comporter des séparateurs.')}else{grid.replaceChildren();view.clear();$('#print-document').replaceChildren()}
    if(!previous){let guidance=cap!==null?' Force maximale '+cap+' maintenue : augmente-la, réduis la taille ou désactive « Sans séparateurs ».':' Réserve neutre maintenue : réduis la taille ou désactive « Sans séparateurs ».';if(!crossThemes&&cap===null)guidance+=' Tu peux aussi autoriser les autres thèmes, si tu le souhaites.';throw Error(err.message+guidance);}
    throw err;
  }finally{clearInterval(clock);generating=false;generationControls(false);preparePrint()}
}
$('#generate').onclick=()=>generateGrid().catch(err=>status.textContent=err.message);
// A split is determined by the actual exits, not by the generator's insertion order.
function clueLayout(items){
  if(items.length<2)return {columns:false,items:[...items]};
  const [a,b]=items,side=e=>e==='left'||e==='right';
  const columns=a.exit===b.exit?!side(a.exit):side(a.exit)&&side(b.exit);
  const priority=columns?{left:0,up:1,down:1,right:2}:{up:0,left:1,right:1,down:2};
  const bent=i=>i.dir==='h'?i.exit!=='right':i.exit!=='down';
  return {columns,items:[...items].sort((a,b)=>priority[a.exit]-priority[b.exit]||Number(bent(b))-Number(bent(a)))};
}
function clueAnchor(layout,item,index){
  if(layout.items.length<2)return 50;
  const side=item.exit==='left'||item.exit==='right';
  return (layout.columns?!side:side)?(index===0?25:75):50;
}
function arrowPath(exit,dir,anchor){
  // Start exactly on the common edge, then turn inside the first letter.
  // The final segment always points in the answer's reading direction.
  const a=anchor;
  if(exit==='right')return dir==='h'?[[0,a],[18,a]]:[[0,a],[12,a],[12,a+16]];
  if(exit==='left')return [[100,a],[88,a],[88,a+16]];
  if(exit==='down')return dir==='v'?[[a,0],[a,18]]:[[a,0],[a,12],[a+16,12]];
  if(exit==='up')return [[a,100],[a,88],[a+16,88]];
  throw Error('Sortie de flèche inconnue');
}
function makeArrow(item,anchor){
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
  svg.setAttribute('class','entry-arrow');svg.setAttribute('viewBox','0 0 100 100');svg.setAttribute('aria-hidden','true');
  const points=arrowPath(item.exit,item.dir,anchor),tip=points[points.length-1],prev=points[points.length-2];
  const dx=Math.sign(tip[0]-prev[0]),dy=Math.sign(tip[1]-prev[1]),base=[tip[0]-dx*8,tip[1]-dy*8];
  const line=document.createElementNS(ns,'polyline');line.setAttribute('points',points.slice(0,-1).concat([base]).map(p=>p.join(',')).join(' '));
  line.setAttribute('fill','none');line.setAttribute('stroke','currentColor');line.setAttribute('stroke-width','2.4');line.setAttribute('stroke-linejoin','round');line.setAttribute('stroke-linecap','square');
  const head=document.createElementNS(ns,'polygon');head.setAttribute('points',[tip,[base[0]-dy*4.5,base[1]+dx*4.5],[base[0]+dy*4.5,base[1]-dx*4.5]].map(p=>p.join(',')).join(' '));head.setAttribute('fill','currentColor');
  svg.append(line,head);return svg;
}
function fitClues(root=grid){
  // Fit each copy at its own cell size.
  for(const part of root.querySelectorAll('.clue-part')){
    const t=part.firstElementChild;if(!part.clientWidth||!part.clientHeight)continue;
    const style=getComputedStyle(part),maxHeight=part.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom);
    let scale=.15;
    t.style.overflowWrap='normal';
    for(;scale>=.055;scale-=.005){
      part.style.setProperty('--clue-scale',scale.toFixed(3));
      if(t.scrollWidth<=t.clientWidth+1&&t.scrollHeight<=maxHeight+1)break;
    }
    if(scale<.055){
      // Long unbreakable terms may need an emergency line break; never silently truncate.
      t.style.overflowWrap='anywhere';
      for(scale=.10;scale>=.035;scale-=.005){
        part.style.setProperty('--clue-scale',scale.toFixed(3));
        if(t.scrollHeight<=maxHeight+1)break;
      }
    }
  }
}
function preparePrint(){
  const target=$('#print-document');target.replaceChildren();if(!lastGrid||generating)return;
  for(const correction of [false,true]){
    const sheet=document.createElement('section');sheet.className='print-sheet'+(correction?' print-correction':'');
    if(correction){const title=document.createElement('h2');title.textContent='Correction';sheet.append(title)}
    const copy=grid.cloneNode(true);copy.removeAttribute('id');
    for(const input of copy.querySelectorAll('.play-input'))input.remove();
    for(const node of copy.querySelectorAll('.play-selected,.play-word,.play-clue,.play-arrow,.play-correct,.play-wrong'))node.classList.remove('play-selected','play-word','play-clue','play-arrow','play-correct','play-wrong');
    copy.className='grid print-grid'+(correction?' solution':'');
    copy.style.setProperty('--rows',lastGrid.height);
    copy.style.removeProperty('--cell');
    copy.style.removeProperty('transform');
    for(const node of copy.querySelectorAll('[tabindex],.active-clue,.active-word,.active-arrow')){
      node.removeAttribute('tabindex');node.classList.remove('active-clue','active-word','active-arrow');
    }
    sheet.append(copy);target.append(sheet);fitClues(copy);
  }
}
function render(g,restoredEntries){
  lastGrid=g;show=false;grid.innerHTML='';grid.className='grid';const cols=g.width;
  grid.style.setProperty('--cols',cols);grid.style.setProperty('--cell',Math.max(30,Math.min(64,Math.floor(740/cols)))+'px');
  const nodes=new Map(),links=[],highlights=new Map();
  for(let y=0;y<g.height;y++)for(let x=0;x<g.width;x++){
    const pos=x+','+y,c=g.cells.get(pos),el=document.createElement('div');el.className='cell '+(!c?'empty':c.type);nodes.set(pos,el);
    if(c?.type==='letter'){
      let a=document.createElement('span');a.className='answer';a.textContent=c.char;el.append(a);
      const right=g.cells.get((x+1)+','+y),below=g.cells.get(x+','+(y+1));
      if(right?.type==='letter'&&(!c.words.h||c.words.h!==right.words.h))el.classList.add('bar-right');
      if(below?.type==='letter'&&(!c.words.v||c.words.v!==below.words.v))el.classList.add('bar-bottom');
    }
    if(c?.type==='clue'){
      const layout=clueLayout(c.items);if(layout.columns)el.classList.add('split-columns');
      layout.items.forEach((item,index)=>{
        const part=document.createElement('div');part.className='clue-part';part.title=item.text;part.tabIndex=0;
        part.setAttribute('aria-label',item.text+' — '+(item.dir==='h'?'horizontal':'vertical')+', '+item.length+' lettres');
        const t=document.createElement('span');t.className='clue-text';t.textContent=item.text;part.append(t);el.append(part);
        links.push({part,item,anchor:clueAnchor(layout,item,index)});
      });
    }
    grid.append(el);
  }
  for(const link of links){
    const {part,item,anchor}=link;
    const first=nodes.get(item.start);if(!first)continue;
    const arrow=makeArrow(item,anchor);first.append(arrow);link.arrow=arrow;
    const [x,y]=item.start.split(',').map(Number),horizontal=item.dir==='h';
    const answerCells=Array.from({length:item.length},(_,i)=>nodes.get((x+(horizontal?i:0))+','+(y+(horizontal?0:i)))).filter(Boolean);
    let hovered=false,focused=false,active=false;
    const highlight=()=>{const on=hovered||focused;if(on===active)return;active=on;part.classList.toggle('active-clue',on);arrow.classList.toggle('active-arrow',on);for(const n of answerCells){const count=(highlights.get(n)||0)+(on?1:-1);highlights.set(n,count);n.classList.toggle('active-word',count>0)}};
    part.addEventListener('pointerenter',()=>{hovered=true;highlight()});
    part.addEventListener('pointerleave',()=>{hovered=false;highlight()});
    part.addEventListener('focus',()=>{focused=true;highlight()});
    part.addEventListener('blur',()=>{focused=false;highlight()});
  }
  play.mount(g,nodes,links,restoredEntries);play.setAvailable(!generating);
  fitClues();view.mount();preparePrint();
  $('#solution').textContent='Afficher le corrigé';$('#solution').disabled=false;$('#print').disabled=false;
  const st=g.stats;status.textContent=cols+' × '+g.height+' cases · '+st.coverage+' % de remplissage · '+st.empty+' case(s) noire(s) · '+st.crossingCoverage+' % de lettres croisées'+(st.strict?' · grille intégralement croisée':' · grille partiellement croisée');
  const metrics=$('#metrics');metrics.replaceChildren();for(const [t,className] of [[g.placed.length+' mots',''],[st.theme+' du thème',''],[st.fillers+' de complément',''],[st.crossings+'/'+st.letters+' lettres croisées',st.uncrossed===0?'crossing-good':'crossing-warn'],[st.components+' ensemble(s)',st.components===1?'crossing-good':'crossing-warn'],[st.separationBars+' séparateur(s)',st.separationBars===0?'crossing-good':'crossing-warn'],[st.bentArrows+' flèches coudées',''],[st.doubleClues+' cases doubles',''],[st.restarts+' recherches','']]){const el=document.createElement('span');el.textContent=t;if(className)el.className=className;metrics.append(el)}
  const force=forceSummary(g.placed,rateDifficulty),badge=document.createElement('span');
  badge.textContent='Force estimée : '+force.force+' · '+difficultyLabels[force.force];
  badge.title=force.counts.map((n,i)=>'Force '+i+' : '+n+' mot(s)').join(' · ')+' · moyenne '+force.mean+' / 4 (estimation)';
  metrics.append(badge);
  const themeShare=document.createElement('span');themeShare.textContent='Thème : '+Math.round(100*st.theme/Math.max(1,g.placed.length))+' % des mots'+(g.themeTarget?' (objectif '+Math.round(100*g.themeTarget)+' %)':'');metrics.append(themeShare);
  if(st.core){const coreBadge=document.createElement('span');coreBadge.textContent=st.core+' substances et catégories directes';metrics.append(coreBadge)}
  if(g.crossThemes!=null){const sourceBadge=document.createElement('span');sourceBadge.textContent=g.crossThemes?'Autres thèmes autorisés':'Compléments neutres';metrics.append(sourceBadge)}
  if(g.shapeFingerprint){const shapeBadge=document.createElement('span');shapeBadge.textContent='Forme : '+g.shapeFingerprint;shapeBadge.title='Empreinte de la disposition des cases, indépendante des mots';metrics.append(shapeBadge)}
  if(g.difficultyCap!=null){const capBadge=document.createElement('span');capBadge.textContent='Plafond demandé : '+g.difficultyCap;metrics.append(capBadge)}
  if(g.seed){const badge=document.createElement('span');badge.textContent='Seed : '+g.seed;metrics.append(badge)}
  updateUnplaced();
  saveGridSession();
}
window.addEventListener('resize',()=>fitClues());window.addEventListener('beforeprint',preparePrint);window.addEventListener('afterprint',()=>fitClues());
function updateUnplaced(){if(!lastGrid)return;const g=lastGrid,st=g.stats;$('#unplaced').textContent=show?(g.pending.length?'Mots importés non utilisés : '+g.pending.map(x=>x.word).join(', '):'Tous les mots importés ont été utilisés.')+(st.fillers?' · Compléments : '+g.placed.filter(w=>w.filler).map(w=>w.word).join(', '):''):`${g.pending.length} mot(s) importé(s) non utilisé(s) · ${st.fillers} complément(s) (listes visibles dans le corrigé).`}
function setSolution(value){show=!!value;grid.classList.toggle('solution',show);$('#solution').textContent=show?'Masquer le corrigé':'Afficher le corrigé';play.setAvailable(!show&&!generating);updateUnplaced();saveGridSession()}
$('#solution').onclick=()=>setSolution(!show);$('#print').onclick=()=>{preparePrint();window.print()};
try{
  const saved=readTab(gridSessionKey),g=saved?.grid;
  const clueId=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/œ/g,'oe').replace(/æ/g,'ae').replace(/[^a-z0-9]/g,'');
  if(g&&Array.isArray(g.placed)&&new Set(g.placed.map(w=>clueId(w.clue))).size!==g.placed.length){removeTab(gridSessionKey);status.textContent='Ancienne grille avec définitions répétées : relance la génération.';}
  else if(g&&Number.isInteger(g.width)&&Number.isInteger(g.height)&&g.width>=3&&g.width<=30&&g.height>=3&&g.height<=30&&Array.isArray(g.cells)&&g.stats&&Array.isArray(g.placed)&&Array.isArray(g.pending)){
    lastSignature=saved.signature||null;render({...g,cells:new Map(g.cells)},saved.playEntries);setSolution(saved.show);
  }
}catch{lastGrid=null;lastSignature=null;play.clearGrid();removeTab(gridSessionKey)}
const mcpOrigin='https://mots-fleches-mcp.boris-hanicotte.workers.dev',mcpSessionKey='motsfleches.mcp.session.v1';
let socket=null,mcpSession=readTab(mcpSessionKey),retryTimer=null,retryAttempt=0,pairEpoch=0,pairing=false,suspended=false;
const mcpStatus=text=>$('#mcp-status').textContent=text;
function validSession(){return mcpSession&&typeof mcpSession.token==='string'&&Number.isFinite(mcpSession.expiresAt)&&mcpSession.expiresAt>Date.now()}
function cancelRetry(){clearTimeout(retryTimer);retryTimer=null}
function detachSocket(){const old=socket;socket=null;if(old)try{old.close(1000,'Page closed')}catch{}}
function forgetSession(message='Déconnecté'){
  cancelRetry();detachSocket();mcpSession=null;removeTab(mcpSessionKey);retryAttempt=0;mcpStatus(message)
}
function retryConnection(){
  if(suspended||pairing||retryTimer!==null)return;
  if(!validSession()){forgetSession('Session expirée. Saisis la clé propriétaire.');return}
  if(navigator.onLine===false){mcpStatus('Hors ligne · reconnexion automatique au retour du réseau');return}
  if(retryAttempt>=6){mcpStatus('Reconnexion en attente · clique sur Connecter pour réessayer');return}
  const delay=Math.min(30000,1000*2**retryAttempt++);mcpStatus('Connexion interrompue · nouvelle tentative dans '+Math.ceil(delay/1000)+' s');
  retryTimer=setTimeout(()=>{retryTimer=null;connectSession()},delay);
}
function connectSession(){
  cancelRetry();if(suspended||pairing||socket)return;
  if(!validSession()){if(mcpSession)forgetSession('Session expirée. Saisis la clé propriétaire.');return}
  if(navigator.onLine===false){retryConnection();return}
  mcpStatus('Connexion au MCP…');
  let ws;try{ws=new WebSocket(mcpOrigin.replace('https:','wss:')+'/bridge',['motsfleches.v1',mcpSession.token])}catch{retryConnection();return}
  socket=ws;
  ws.onclose=e=>{
    if(socket!==ws)return;socket=null;
    if(e.code===4001){forgetSession('Session reprise dans un autre onglet.');return}
    if(e.code===1008){forgetSession('Session expirée ou clé modifiée. Reconnecte-toi.');return}
    retryConnection()
  };
  ws.onerror=()=>{if(socket===ws)mcpStatus('Connexion interrompue…')};
  ws.onmessage=e=>{if(socket!==ws)return;let m;try{m=JSON.parse(e.data)}catch{return}
    if(m.type==='ready'){retryAttempt=0;mcpStatus('Connecté · reconnexion automatique active');return}
    if(m.type==='command')handleCommand(ws,m)
  };
}
$('#mcp-connect').onclick=async()=>{
  if(pairing)return;
  const key=$('#mcp-key').value;
  if(!key){if(validSession()){retryAttempt=0;connectSession();return}mcpStatus('Saisis la clé propriétaire.');return}
  const epoch=++pairEpoch;pairing=true;$('#mcp-connect').disabled=true;cancelRetry();
  try{
    mcpStatus('Authentification…');
    const r=await fetch(mcpOrigin+'/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})});
    const result=await r.json();if(epoch!==pairEpoch)return;
    if(!r.ok||typeof result.token!=='string')throw Error(result.error||'Connexion refusée');
    $('#mcp-key').value='';detachSocket();
    const ttl=Number(result.expires_in)||86400;
    mcpSession={token:result.token,expiresAt:Date.now()+Math.min(ttl,86400)*1000};
    const stored=writeTab(mcpSessionKey,mcpSession);retryAttempt=0;pairing=false;connectSession();
    if(!stored)mcpStatus('Connexion en cours · ce navigateur bloque la reprise après rechargement.');
  }catch(err){if(epoch===pairEpoch){mcpStatus('Erreur : '+err.message);if(!socket&&validSession()){pairing=false;retryConnection()}}}
  finally{if(epoch===pairEpoch){pairing=false;$('#mcp-connect').disabled=false}}
};
$('#mcp-disconnect').onclick=()=>{
  pairEpoch++;pairing=false;$('#mcp-connect').disabled=false;$('#mcp-key').value='';forgetSession()
};
window.addEventListener('online',()=>{retryAttempt=0;connectSession()});
window.addEventListener('pagehide',()=>{suspended=true;cancelRetry();detachSocket();savePreferences();saveGridSession()});
window.addEventListener('pageshow',()=>{suspended=false;retryAttempt=0;connectSession()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&!socket&&validSession()){retryAttempt=0;connectSession()}});
if(mcpSession){if(validSession())connectSession();else forgetSession('Session expirée. Saisis la clé propriétaire.')}
async function handleCommand(ws,m){
  const respond=payload=>{if(socket===ws&&ws.readyState===1)try{ws.send(JSON.stringify({type:'result',id:m.id,...payload}))}catch{}};
  try{let value;if(Date.now()>m.deadline)throw Error('Commande expirée');if(m.name==='get_grid'){value={colonnes:Number($('#cols').value),lignes:Number($('#rows').value),mots:entries().map(x=>({mot:x.word,definition:x.clue})),moteur:'4.0',options:{mots_complementaires:$('#fillers').checked,sans_separateurs:$('#strict-only').checked,duree_ms:Number($('#search-time').value),duree_mcp_max:8000,theme:themeSelect.value,themes_melanges:themeSelect.value==='mix'?[...selectedMix]:[],seed:seedInput.value,seed_automatique:autoSeed.checked},reserve_complementaire:entries($('#custom-fillers')).map(x=>({mot:x.word,definition:x.clue})),grille:lastGrid?{seed:lastGrid.seed??null,theme:lastGrid.theme??null,themes_melanges:lastGrid.mixThemes??[],statistiques:lastGrid.stats,cases:[...lastGrid.cells].map(([position,c])=>({position,...c})),mots_places:lastGrid.placed.map(x=>x.word),mots_complementaires:lastGrid.placed.filter(x=>x.filler).map(x=>x.word),mots_non_places:lastGrid.pending.map(x=>x.word)}:null}}else if(m.name==='set_words'){if(generating)throw Error('Génération en cours');const words=m.args.mots;if(!Array.isArray(words)||!words.length||words.length>300||words.some(w=>typeof w.mot!=='string'||typeof w.definition!=='string'||!w.mot.trim()||!w.definition.trim()||w.mot.length>40||w.definition.length>150))throw Error('Liste invalide');const csv=v=>'"'+v.replace(/"/g,'""')+'"';data.value=words.map(w=>csv(w.mot)+';'+csv(w.definition)).join('\n');themeSelect.value='';clearDisplayed();savePreferences();status.textContent=words.length+' mots prêts à être placés.';value={mots:words.length}}else if(m.name==='add_words'){
 if(generating)throw Error('Génération en cours');
 const {mots,complementaires=true}=m.args;if(typeof complementaires!=='boolean'||!Array.isArray(mots)||!mots.length||mots.length>100||mots.some(w=>typeof w.mot!=='string'||typeof w.definition!=='string'||!w.mot.trim()||!w.definition.trim()||w.mot.length>40||w.definition.length>150))throw Error('Liste invalide');
 const target=complementaires?$('#custom-fillers'):data,existing=entries(target),all=new Map(existing.map(w=>[w.word,w.clue]));
 const themed=new Set(entries().map(w=>w.word));const csv=v=>'"'+v.replace(/"/g,'""')+'"';let added=0;
 for(const w of mots){const mot=w.mot.trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[\s\-']/g,'');if(!/^[A-Z]{2,40}$/.test(mot))continue;if(!all.has(mot)&&(!complementaires||!themed.has(mot))){all.set(mot,w.definition.trim());added++}}
 if(all.size>(complementaires?1000:300))throw Error('Réserve pleine');
 target.value=[...all].map(([mot,def])=>csv(mot)+';'+csv(def)).join('\n');if(!complementaires)themeSelect.value='';savePreferences();lastSignature=null;saveGridSession();status.textContent=added+' nouveau(x) mot(s) ajouté(s). Relance la génération.';
 value={ajoutes:added,total:all.size,complementaires};
}else if(m.name==='generate_grid'){const {colonnes,lignes}=m.args;if(!Number.isInteger(colonnes)||!Number.isInteger(lignes)||colonnes<3||colonnes>30||lignes<3||lignes>30)throw Error('Dimensions invalides');if(!entries().length)throw Error('Aucun mot valide');$('#cols').value=colonnes;$('#rows').value=lignes;if(m.args.mots_complementaires!==undefined)$('#fillers').checked=m.args.mots_complementaires;const g=await generateGrid({allowFiller:m.args.mots_complementaires??$('#fillers').checked,budgetMs:m.args.duree_ms??Math.min(8000,Number($('#search-time').value))});value={colonnes,lignes,moteur:'4.0',seed:g.seed,theme:g.theme,statistiques:g.stats,mots_places:g.placed.map(x=>x.word),mots_complementaires:g.placed.filter(x=>x.filler).map(x=>x.word),mots_non_places:g.pending.map(x=>x.word)}}else throw Error('Commande inconnue');respond({ok:true,value})
  }catch(err){respond({ok:false,error:String(err.message||err)})}
}
