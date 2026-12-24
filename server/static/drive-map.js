'use strict';

// Project once into level-18 Web Mercator pixels. The route, split marker and
// visible tile grid share the same viewport, including after a resize or pan.
const DriveMap=(()=>{
 const unit=256*2**18, limit=85.05112878;
 const tileHost='https://tile.openstreetmap.org';
 const svgNS='http://www.w3.org/2000/svg';
 function project(point,near){
  const lat=Math.max(-limit,Math.min(limit,point.latitude))*Math.PI/180;
  let x=(point.longitude+180)/360;
  if(near!=null)x+=Math.round(near/unit-x); // Unwrap crossings of the date line.
  return [unit*x,unit*(1-Math.asinh(Math.tan(lat))/Math.PI)/2];
 }
 function mount(root,route,{split=false}={}){
  const recorded=route?.recorded||[],planned=route?.planned||[];
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity,anchor;
  function convert(p){
   const [x,y]=project(p,anchor);
   anchor??=x;
   left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
   return [x,y];
  }
  const lines=[...recorded.map(line=>line.map(convert)),...planned.map(line=>line.points.map(convert))];
  if(!lines.some(line=>line.length)){
   root.innerHTML='<p class="footnote">No route recorded. Verify the distance.</p>';
   return;
  }
  root.classList.add('drive-map');
  root.innerHTML=`
   <div class="drive-viewport">
    <div class="drive-layer">
     <div class="drive-tiles" aria-hidden="true"></div>
     <svg class="drive-overlay" role="img" preserveAspectRatio="none"></svg>
    </div>
    <div class="drive-controls">
     <button type="button" data-zoom="1" aria-label="Zoom in">+</button>
     <button type="button" data-zoom="-1" aria-label="Zoom out">−</button>
     <button type="button" data-zoom="0">Fit route</button>
    </div>
    <a class="drive-credit" href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer" target="_blank" hidden>© OpenStreetMap contributors</a>
   </div>
   <div class="drive-map-options">
    <button type="button" class="secondary drive-map-toggle"></button>
    <span class="footnote drive-privacy">OpenStreetMap receives the visible area, your IP and this site's origin. This browser remembers your choice for this account.</span>
    <span class="drive-map-error" role="status" hidden>Some map tiles could not load. <button type="button" class="secondary">Retry</button></span>
   </div>
   <p class="footnote drive-key"><span>GPS</span> <span>Planned or estimated</span> Gaps remain separate.</p>`;
  const get=selector=>root.querySelector(selector);
  const viewport=get('.drive-viewport'),layer=get('.drive-layer'),tiles=get('.drive-tiles'),svg=get('svg');
  svg.setAttribute('aria-label',split?'Recorded route and selected split point':'Drive route preview');
  function shape(tag,attrs){
   const el=document.createElementNS(svgNS,tag);
   for(const [key,value] of Object.entries(attrs))el.setAttribute(key,value);
   svg.append(el);
   return el;
  }
  lines.forEach((line,i)=>{
   const stroke=i<recorded.length?'#6350e8':'#d97706';
   if(!line.length)return;
   // A one-fix section is a dot, never a bridge between two recordings.
   const points=line.map(([x,y])=>[(x-(left+right)/2).toFixed(2),(y-(top+bottom)/2).toFixed(2)].join(','));
   if(points.length===1)points.push(points[0]);
   shape('polyline',{points:points.join(' '),fill:'none',stroke,'stroke-linejoin':'round',
    'stroke-width':3.5,'stroke-linecap':'round','vector-effect':'non-scaling-stroke'});
  });
  const originX=(left+right)/2,originY=(top+bottom)/2;
  const marker=split?shape('circle',{id:'route-split-marker','vector-effect':'non-scaling-stroke'}):null;
  const key='expense-pilot.street-map.'+S.instance_id+'.'+S.user.id;
  let enabled=false;
  try{enabled=localStorage.getItem(key)==='on';}catch{/* Storage may be disabled. */}
  const toggle=get('.drive-map-toggle'),warning=get('.drive-map-error');
  let cx=originX,cy=originY,scale,fit,width,height;
  const images=new Map();
  function showFailures(){
   warning.hidden=!Array.from(images.values()).some(img=>img.hidden);
  }
  function drawTiles(){
   const needed=new Set();
   if(enabled){
    const z=Math.max(0,Math.min(18,Math.round(18+Math.log2(scale))));
    const count=2**z,size=unit*scale/count;
    const x0=cx*scale-width/2,y0=cy*scale-height/2;
    for(let x=Math.floor(x0/size);x<Math.ceil((x0+width)/size);x++){
     for(let y=Math.max(0,Math.floor(y0/size));y<Math.min(count,Math.ceil((y0+height)/size));y++){
      const id=[z,x,y].join('/');
      needed.add(id);
      let img=images.get(id);
      if(!img){
       img=new Image();img.alt='';img.draggable=false;
       img.referrerPolicy='strict-origin';
       img.onerror=()=>{img.hidden=true;showFailures();};
       images.set(id,img);
       img.src=tileHost+'/'+z+'/'+((x%count+count)%count)+'/'+y+'.png';
       tiles.append(img);
      }
      const px=Math.round(x*size-x0),py=Math.round(y*size-y0);
      img.style.left=px+'px';img.style.top=py+'px';
      img.width=Math.round((x+1)*size-x0)-px;img.height=Math.round((y+1)*size-y0)-py;
     }
    }
   }
   for(const [id,img] of images)if(!needed.has(id)){img.remove();images.delete(id);}
   showFailures();
  }
  function draw(){
   const w=width/scale,h=height/scale;
   svg.setAttribute('viewBox',[cx-originX-w/2,cy-originY-h/2,w,h].join(' '));
   if(marker)marker.setAttribute('r',6/scale);
   get('[data-zoom="1"]').disabled=scale>=1;
   get('[data-zoom="-1"]').disabled=scale<=fit;
   viewport.classList.toggle('can-pan',scale>fit);
   viewport.tabIndex=scale>fit?0:-1;
   drawTiles();
  }
  function reset(){
   width=viewport.clientWidth;height=viewport.clientHeight;
   if(!width||!height)return;
   fit=Math.min(0.5,Math.max(1,width-48)/Math.max(1,right-left),Math.max(1,height-62)/Math.max(1,bottom-top));
   cx=originX;cy=originY;scale=fit;
   draw();
  }
  function updateChoice(){
   toggle.textContent=enabled?'Hide street map':'Show street map';
   get('.drive-privacy').hidden=enabled;
   get('.drive-credit').hidden=!enabled;
  }
  toggle.onclick=()=>{
   enabled=!enabled;
   try{if(enabled)localStorage.setItem(key,'on');else localStorage.removeItem(key);}catch{/* Use this view only. */}
   updateChoice();drawTiles();
  };
  warning.querySelector('button').onclick=()=>{
   for(const [id,img] of images)if(img.hidden){img.remove();images.delete(id);}
   drawTiles();
  };
  get('.drive-controls').onclick=e=>{
   if(!e.target.matches('button'))return;
   const step=Number(e.target.dataset.zoom);
   if(!step||scale*2**step<=fit){reset();return;}
   scale=Math.min(1,scale*2**step);draw();
  };
  function pan(dx,dy){
   cx=Math.max(left,Math.min(right,cx-dx/scale));
   cy=Math.max(top,Math.min(bottom,cy-dy/scale));
   draw();
  }
  let drag;
  viewport.onpointerdown=e=>{
   if(scale<=fit||e.button!==0||!e.isPrimary||e.target.closest('button,a'))return;
   drag=e;viewport.setPointerCapture(e.pointerId);
  };
  viewport.onpointermove=e=>{
   if(drag?.pointerId===e.pointerId)layer.style.transform='translate('+(e.clientX-drag.clientX)+'px,'+(e.clientY-drag.clientY)+'px)';
  };
  viewport.onpointerup=viewport.onpointercancel=e=>{
   if(drag?.pointerId!==e.pointerId)return;
   layer.style.transform='';
   if(e.type==='pointerup')pan(e.clientX-drag.clientX,e.clientY-drag.clientY);
   drag=null;
  };
  viewport.onkeydown=e=>{
   const delta={ArrowUp:[0,60],ArrowDown:[0,-60],ArrowLeft:[60,0],ArrowRight:[-60,0]}[e.key];
   if(scale>fit&&delta){e.preventDefault();pan(...delta);}
  };
  updateChoice();reset();
  const resize=new ResizeObserver(()=>{
   if(width!==viewport.clientWidth||height!==viewport.clientHeight)reset();
  });
  resize.observe(viewport);
  root.closest('dialog')?.addEventListener('close',()=>resize.disconnect(),{once:true});
  if(marker)return point=>{
   const [x,y]=project(point,anchor);
   marker.setAttribute('cx',x-originX);marker.setAttribute('cy',y-originY);
   if(Math.abs(x-cx)*scale>width/2-16||Math.abs(y-cy)*scale>height/2-16)reset();
  };
 }
 return {mount};
})();
