// Display-only camera: the original interactive grid and its session are never replaced.
export function createGridView(grid){
  const $=s=>document.querySelector(s),panel=$('#grid-panel'),viewport=$('#grid-viewport'),stage=$('#grid-stage');
  const toolbar=$('#grid-toolbar'),full=$('#grid-full'),minus=$('#zoom-out'),plus=$('#zoom-in'),fitButton=$('#zoom-fit'),level=$('#zoom-level');
  let scale=1,ready=false,fitMode=true,expanded=false,drag=null,previousFocus=null,previousView=null;
  const minScale=.15,maxScale=6;
  function size(){return {w:grid.offsetWidth,h:grid.offsetHeight}}
  function padding(){const c=getComputedStyle(viewport);return {x:(parseFloat(c.paddingLeft)||0)+(parseFloat(c.paddingRight)||0),y:(parseFloat(c.paddingTop)||0)+(parseFloat(c.paddingBottom)||0)}}
  function update(){
    const {w,h}=size();
    stage.style.width=Math.ceil(w*scale)+'px';stage.style.height=Math.ceil(h*scale)+'px';
    grid.style.transform=`scale(${scale})`;
    level.textContent=Math.round(scale*100)+' %';minus.disabled=scale<=minScale+.001;plus.disabled=scale>=maxScale-.001;
  }
  function fit(){
    fitMode=true;
    const {w,h}=size(),p=padding();
    if(!w||!h)return;
    const availableW=Math.max(1,viewport.clientWidth-p.x);
    // In normal mode max-height is a viewport limit, not the current content height.
    const availableH=expanded?Math.max(1,viewport.clientHeight-p.y):Math.max(1,window.innerHeight*.7-p.y-2);
    scale=Math.max(minScale,Math.min(expanded?maxScale:1,availableW/w,availableH/h));
    update();viewport.scrollLeft=0;viewport.scrollTop=0;
  }
  function zoom(target,x,y){
    if(!ready)return;
    target=Math.max(minScale,Math.min(maxScale,target));if(Math.abs(target-scale)<.0001)return;
    const old=stage.getBoundingClientRect(),box=viewport.getBoundingClientRect();
    x=x??(box.left+viewport.clientLeft+viewport.clientWidth/2);y=y??(box.top+viewport.clientTop+viewport.clientHeight/2);
    const localX=(x-old.left)/scale,localY=(y-old.top)/scale;
    fitMode=false;scale=target;update();
    const next=stage.getBoundingClientRect();
    viewport.scrollLeft+=next.left+localX*scale-x;
    viewport.scrollTop+=next.top+localY*scale-y;
  }
  function endDrag(e){
    if(!drag||(e&&e.pointerId!==drag.id))return;
    const id=drag.id;drag=null;viewport.classList.remove('panning');
    if(viewport.hasPointerCapture?.(id))viewport.releasePointerCapture(id);
  }
  function setFull(value){
    if(value===expanded)return;
    if(value&&!ready)return;
    endDrag();
    if(value){previousFocus=document.activeElement;previousView={scale,fitMode,x:viewport.scrollLeft,y:viewport.scrollTop};}
    expanded=value;
    panel.classList.toggle('full-page',value);document.body.classList.toggle('grid-full-page',value);
    full.setAttribute('aria-pressed',String(value));full.textContent=value?'⛶ Quitter la pleine page':'⛶ Pleine page';
    if(value){fit();full.focus({preventScroll:true});}
    else if(previousView&&ready){const saved=previousView;previousView=null;scale=saved.scale;fitMode=saved.fitMode;if(fitMode)fit();else{update();viewport.scrollLeft=saved.x;viewport.scrollTop=saved.y;}if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});}
    else previousView=null;
  }
  function setReady(value){
    ready=!!value;toolbar.hidden=!ready;
    if(!ready&&expanded)setFull(false);
  }
  full.addEventListener('click',()=>setFull(!expanded));
  fitButton.addEventListener('click',fit);
  minus.addEventListener('click',()=>zoom(scale/1.2));
  plus.addEventListener('click',()=>zoom(scale*1.2));
  viewport.addEventListener('wheel',e=>{
    if(!ready||e.ctrlKey||e.metaKey||e.shiftKey||!e.deltaY)return;
    e.preventDefault();
    const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?viewport.clientHeight:1);
    zoom(scale*Math.exp(-Math.max(-200,Math.min(200,delta))*.0025),e.clientX,e.clientY);
  },{passive:false});
  // Capture only the middle mouse button. Ordinary click, keyboard input and touch scroll remain native.
  viewport.addEventListener('pointerdown',e=>{
    if(!ready||e.button!==1)return;
    e.preventDefault();e.stopPropagation();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
    viewport.classList.add('panning');viewport.setPointerCapture?.(e.pointerId);
  },true);
  viewport.addEventListener('pointermove',e=>{
    if(!drag||e.pointerId!==drag.id)return;
    if(!(e.buttons&4)){endDrag(e);return}
    e.preventDefault();viewport.scrollLeft=drag.left+drag.x-e.clientX;viewport.scrollTop=drag.top+drag.y-e.clientY;
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(name,endDrag);
  viewport.addEventListener('auxclick',e=>{if(e.button===1)e.preventDefault()});
  window.addEventListener('blur',()=>endDrag());
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded){e.preventDefault();setFull(false)}});
  window.addEventListener('resize',()=>{if(!grid.children.length)return;if(fitMode)fit();else update()});
  function preview(){viewport.classList.add('has-grid');fit()}
  function mount(){viewport.classList.add('has-grid');setReady(true);fit()}
  function clear(){setReady(false);viewport.classList.remove('has-grid');stage.style.removeProperty('width');stage.style.removeProperty('height');grid.style.removeProperty('transform');scale=1;fitMode=true}
  return {mount,clear,preview,setReady};
}
