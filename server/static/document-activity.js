'use strict';
(()=>{
 const target=document.querySelector('[data-view-endpoint]');
 if(!target||document.prerendering)return;
 let sent=false,ready=false;
 addEventListener('load',()=>{ready=true;},{once:true});
 async function observed(event){
  if(sent||!ready||!event.isTrusted||document.visibilityState!=='visible'||!document.hasFocus())return;
  sent=true;
  try{const response=await fetch(target.dataset.viewEndpoint,{method:'POST',credentials:'same-origin',keepalive:true,
   headers:{'Content-Type':'application/json'},body:JSON.stringify({nonce:target.dataset.viewNonce,interaction:true})});
   if(!response.ok)sent=false;
  }catch{sent=false;}
 }
 for(const name of ['pointerdown','keydown','touchstart'])addEventListener(name,observed,{passive:true});
})();
