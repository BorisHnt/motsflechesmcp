// A player owns only the letters entered by the user, never changes the generated grid.
export const normaliseLetters=value=>String(value??'').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/Œ/g,'OE').replace(/Æ/g,'AE').replace(/[^A-Z]/g,'');
const position=(x,y)=>`${x},${y}`;
const wordPositions=item=>{
  const [x,y]=item.start.split(',').map(Number);
  return Array.from({length:item.length},(_,i)=>position(x+(item.dir==='h'?i:0),y+(item.dir==='v'?i:0)));
};
// Include the exact letter map as a collision-resistant fallback for old grids without a fingerprint.
const identity=g=>JSON.stringify([g.width,g.height,g.fingerprint??null,[...g.cells].filter(([,c])=>c.type==='letter').map(([p,c])=>[p,c.char]).sort((a,b)=>a[0].localeCompare(b[0]))]);
export function createPlayer(root,{bar,status,checkButton,resetButton,onChange=()=>{}}){
  let board=null,boardId=null,values=new Map(),inputs=new Map(),wordLinks=[],members=new Map();
  let activeWord=null,activePos=null,direction='h',enabled=false,checked=false;
  function progress(){
    const filled=values.size,total=inputs.size;
    bar.hidden=!board;
    checkButton.disabled=!enabled||!filled;
    resetButton.disabled=!enabled||!filled;
    if(!board){status.textContent='';return}
    if(!checked)status.textContent=filled===total&&total?'Toutes les cases sont remplies !':`${filled} / ${total} lettres remplies`;
  }
  function clearCheck(){
    if(!checked)return;
    checked=false;
    for(const input of inputs.values())input.parentElement.classList.remove('play-correct','play-wrong');
  }
  function setLetter(pos,value){
    const input=inputs.get(pos);if(!input)return;
    const letter=normaliseLetters(value).slice(0,1);
    if(letter)values.set(pos,letter);else values.delete(pos);
    input.value=letter;
  }
  function changed(){clearCheck();progress();onChange()}
  function chooseWord(pos,dir=direction){
    const list=members.get(pos)||[];
    return list.find(w=>w.item.dir===dir)||list[0]||null;
  }
  function decorate(){
    for(const [pos,input] of inputs)input.parentElement.classList.toggle('play-selected',enabled&&activePos===pos);
    for(const word of wordLinks){const on=enabled&&word===activeWord;word.part.classList.toggle('play-clue',on);word.arrow?.classList.toggle('play-arrow',on)}
    const selected=new Set(enabled&&activeWord?activeWord.positions:[]);
    for(const [pos,input] of inputs)input.parentElement.classList.toggle('play-word',selected.has(pos));
  }
  function select(pos,dir=direction,word=null){
    activePos=pos;activeWord=word||chooseWord(pos,dir);direction=activeWord?.item.dir||dir;
    decorate();
  }
  function focus(pos,dir=direction,word=null){
    const input=inputs.get(pos);if(!input||!enabled)return;
    select(pos,dir,word);input.focus();input.select();
  }
  function step(pos,delta){
    const word=activeWord?.positions.includes(pos)?activeWord:chooseWord(pos);
    if(!word)return null;
    return word.positions[word.positions.indexOf(pos)+delta]||null;
  }
  function cycle(pos){
    const list=members.get(pos)||[];if(list.length<2)return;
    const next=list[(Math.max(0,list.indexOf(activeWord))+1)%list.length];select(pos,next.item.dir,next);
  }
  function enter(pos,text){
    const letters=normaliseLetters(text);if(!letters)return;
    const word=activeWord?.positions.includes(pos)?activeWord:chooseWord(pos);
    const positions=word?word.positions.slice(word.positions.indexOf(pos)):[pos];
    const count=Math.min(positions.length,letters.length);
    for(let i=0;i<count;i++)setLetter(positions[i],letters[i]);
    changed();
    const next=positions[count]||positions[count-1];if(next)focus(next,word?.item.dir||direction,word);
  }
  function onKey(e,pos){
    if(!enabled||e.isComposing)return;
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    const key=e.key;
    if(key==='Backspace'||key==='Delete'){
      e.preventDefault();
      if(values.has(pos)){setLetter(pos,'');changed();return}
      if(key==='Backspace'){const prev=step(pos,-1);if(prev){setLetter(prev,'');changed();focus(prev,direction)}}
      return;
    }
    if(key===' '||key==='Enter'){e.preventDefault();cycle(pos);return}
    const moves={ArrowLeft:[-1,0,'h'],ArrowRight:[1,0,'h'],ArrowUp:[0,-1,'v'],ArrowDown:[0,1,'v']};
    if(moves[key]){
      e.preventDefault();const [dx,dy,dir]=moves[key],[x,y]=pos.split(',').map(Number),next=position(x+dx,y+dy);
      if(inputs.has(next))focus(next,dir);else select(pos,dir);
    }
  }
  function mount(g,nodes,links,restored){
    const id=identity(g),old=boardId===id?values:new Map();
    board=g;boardId=id;values=new Map();inputs=new Map();wordLinks=[];members=new Map();activeWord=null;activePos=null;direction='h';checked=false;
    // Assign only valid entries to this exact grid (session restore yields entries for its own grid).
    const saved=Array.isArray(restored)?new Map(restored.filter(x=>Array.isArray(x)&&x.length===2)):old;
    for(const [pos,c] of g.cells){
      if(c.type!=='letter')continue;
      const node=nodes.get(pos);if(!node)continue;
      const input=document.createElement('input');input.className='play-input';input.type='text';input.inputMode='text';input.maxLength=1;
      input.autocomplete='off';input.autocapitalize='characters';input.spellcheck=false;
      const [x,y]=pos.split(',').map(Number);input.setAttribute('aria-label',`Case ligne ${y+1}, colonne ${x+1}`);
      inputs.set(pos,input);node.append(input);setLetter(pos,saved.get(pos)||'');
      input.addEventListener('focus',()=>{if(!enabled)return;if(activePos!==pos)select(pos);input.select()});
      input.addEventListener('pointerdown',e=>{if(e.button===0&&enabled&&document.activeElement===input)cycle(pos)});
      input.addEventListener('click',()=>input.select());
      input.addEventListener('keydown',e=>onKey(e,pos));
      input.addEventListener('input',e=>{
        if(!enabled||e.isComposing)return;
        let raw=input.value;
        // A mobile keyboard may supply an accented letter; an invalid character does not erase existing work.
        if(!raw){setLetter(pos,'');changed();return}
        if(!normaliseLetters(raw)){input.value=values.get(pos)||'';return}
        enter(pos,raw);
      });
      input.addEventListener('compositionend',()=>{if(enabled)enter(pos,input.value)});
      input.addEventListener('paste',e=>{if(!enabled)return;e.preventDefault();enter(pos,e.clipboardData?.getData('text')||'')});
    }
    for(const link of links){
      const positions=wordPositions(link.item).filter(pos=>inputs.has(pos));if(!positions.length)continue;
      const word={...link,positions};wordLinks.push(word);
      for(const pos of positions){if(!members.has(pos))members.set(pos,[]);members.get(pos).push(word)}
      const activate=()=>{if(enabled)focus(positions.find(p=>!values.has(p))||positions[0],word.item.dir,word)};
      link.part.addEventListener('click',activate);
      link.part.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();activate()}});
    }
    setAvailable(enabled);
  }
  function setAvailable(value){
    enabled=!!value&&!!board;
    for(const input of inputs.values())input.disabled=!enabled;
    decorate();progress();
  }
  function clearGrid(){
    board=null;boardId=null;values.clear();inputs.clear();wordLinks=[];members.clear();activeWord=null;activePos=null;enabled=false;checked=false;progress();
  }
  function check(){
    if(!enabled||!board)return;
    let good=0,bad=0;
    for(const [pos,input] of inputs){const v=values.get(pos),correct=!!v&&v===board.cells.get(pos)?.char;input.parentElement.classList.toggle('play-correct',correct);input.parentElement.classList.toggle('play-wrong',!!v&&!correct);if(correct)good++;else if(v)bad++}
    checked=true;const remaining=inputs.size-values.size;
    status.textContent=good===inputs.size?'Bravo, grille résolue !':`${good} lettre(s) juste(s) · ${bad} à corriger · ${remaining} vide(s)`;
  }
  function reset(){
    if(!enabled||!values.size||!window.confirm('Effacer toutes les lettres que tu as saisies ?'))return;
    for(const pos of inputs.keys())setLetter(pos,'');changed();const first=activeWord?.positions[0]||inputs.keys().next().value;if(first)focus(first);
  }
  checkButton.addEventListener('click',check);resetButton.addEventListener('click',reset);
  return {mount,setAvailable,clearGrid,serialise:()=>[...values]};
}
