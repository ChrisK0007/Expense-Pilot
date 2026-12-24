const assert=require('node:assert/strict');

// No browser test should contact a real map provider, even for synthetic data.
async function reviewRoute(page){
 const requests=[];
 let blocked=true;
 await page.route('https://tile.openstreetmap.org/**',async request=>{
  requests.push(request.request());
  if(blocked)return request.abort();
  await request.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#eff2ec"/><path d="M0 100H256 M140 0V256" stroke="white" stroke-width="8"/></svg>'});
 });
 const map=page.locator('#modal[open] #draft-route'),toggle=map.locator('.drive-map-toggle');
 async function open(){
  await page.locator('#draft-drives [data-draft]').first().click();
  // The dialog keeps its previous DOM until the draft API request completes.
  await map.locator('svg').waitFor({state:'visible'});
  await map.locator('polyline').first().waitFor({state:'attached'});
 }
 await open();
 assert.equal(await map.locator('.drive-tiles img').count(),0);
 assert.equal(requests.length,0);
 await page.locator('#review-drive [name=purpose]').fill('Preserve this edit');
 await toggle.click();
 await map.locator('.drive-map-error').waitFor();
 assert.equal(await map.locator('svg').isVisible(),true);
 assert.equal(await map.locator('.drive-credit').isVisible(),true);
 await page.waitForFunction(()=>[...document.querySelectorAll('#modal[open] #draft-route img')].every(img=>img.hidden));
 blocked=false;
 await map.getByText('Retry',{exact:true}).click();
 const assertAligned=async()=>{
  await page.waitForFunction(()=>{
   const imgs=[...document.querySelectorAll('#modal[open] #draft-route img')];
   return imgs.length&&imgs.every(img=>img.complete&&img.naturalWidth>0);
  });
  // Compare the first GPS point against its independently calculated position
  // inside the rendered tile. Include the dialog's offset and actual CSS sizing.
  const error=await map.evaluate(root=>{
   const line=root.querySelector('polyline');
   const pt=line.getPointAtLength(0).matrixTransform(line.getScreenCTM());
   const latitude=1.2,longitude=2.3;
   let error=Infinity;
   for(const img of root.querySelectorAll('img')){
    const [z,x,y]=new URL(img.src).pathname.slice(1,-4).split('/').map(Number);
    const u=(longitude+180)/360*2**z-x,lat=latitude*Math.PI/180;
    const v=(1-Math.log(Math.tan(Math.PI/4+lat/2))/Math.PI)*2**(z-1)-y;
    if(u<0||u>1||v<0||v>1)continue;
    const box=img.getBoundingClientRect();
    error=Math.hypot(pt.x-box.left-u*box.width,pt.y-box.top-v*box.height);
   }
   return error;
  });
  assert.ok(error<1.5,'Street and GPS positions differ by '+error+' px');
 };
 await assertAligned();
 const original=page.viewportSize();
 await page.setViewportSize({width:390,height:844});
 await page.waitForFunction(()=>document.querySelector('#draft-route svg').getBoundingClientRect().width<390);
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await assertAligned();
 assert.equal(await map.evaluate(root=>root.scrollWidth>root.clientWidth+1),false);
 await map.getByRole('button',{name:'Zoom in'}).click();
 await map.locator('.drive-viewport.can-pan').press('ArrowDown');
 await map.getByRole('button',{name:'Fit route'}).click();
 await assertAligned();
 assert.equal(await page.locator('#review-drive [name=purpose]').inputValue(),'Preserve this edit');
 await page.setViewportSize(original);
 await page.locator('#close-modal').click();
 await open();
 await assertAligned();
 await toggle.click();
 assert.equal(await map.locator('img').count(),0);
 assert.equal(await map.locator('.drive-credit').isVisible(),false);
 assert.ok(requests.length>0);
 for(const request of requests){
  assert.match(request.url(),/^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  assert.equal(request.headers().referer,new URL(page.url()).origin+'/');
 }
 const result=await page.evaluate(()=>{
  const box=document.createElement('div');
  document.getElementById('modal').append(box);
  const points=[179.98,179.99,-179.99,-179.98].map(longitude=>({latitude:1,longitude}));
  const mark=DriveMap.mount(box,{recorded:[points.slice(0,2),points.slice(2)],planned:[{points:points.slice(1,3)}]},{split:true});
  mark(points[1]);
  const svg=box.querySelector('svg'),marker=svg.querySelector('circle'),p=svg.querySelector('polyline').points[1];
  const values={colours:[...svg.querySelectorAll('polyline')].map(line=>line.getAttribute('stroke')),
   marker:Math.abs(marker.cx.baseVal.value-p.x)<0.1,
   wrapped:svg.viewBox.baseVal.width<100000,private:!box.querySelector('img')};
  box.remove();
  const empty=document.createElement('div');
  DriveMap.mount(empty,{recorded:[],planned:[]});
  values.empty=empty.textContent.includes('No route recorded');
  return values;
 });
 assert.deepEqual(result,{colours:['#6350e8','#6350e8','#d97706'],marker:true,wrapped:true,private:true,empty:true});
 console.log('PASS: opt-in street map, route alignment, gap and split marker, mobile resize, blocked tiles and retry.');
};

// All application assets and API replies live in this disposable browser context.
// Exercise the actual dialog, stylesheet and scripts without a login or network.
const fs=require('node:fs'),path=require('node:path');
const assets=path.resolve(__dirname,'../../server/static');
const base='https://expense-pilot.example';
const csp=fs.readFileSync(path.join(assets,'../app.py'),'utf8').match(/\['Content-Security-Policy'\]="([^"]+)"/)[1];
const recorded=[[1.2,1.21,1.22,1.23].map(latitude=>({latitude,longitude:2.3}))];
const draft={id:8,client_ref:'sample',version:'sample-v',date:'2026-10-08',origin:'Depot',destination:'Office',
 distance_m:3456,scope:'personal',percent:0,vehicle_id:1,vehicle:'Test',check_route:true,
 route:{version:1,recorded,planned:[],interrupted:false},
 route_summary:{recorded_sections:1,recorded_points:4,estimated_sections:0,interrupted:false}};
const responses={session:{user:null,setup:false},vehicles:[{id:1,user_id:1,name:'Test'}],
 'journey-drafts':[draft],'journey-drafts/sample':draft,'workflows/journeys':{journeys:[draft],history:[]},'vehicle-journeys/8':draft};
async function run(engine){
 const browser=await engine.launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:980}});
  page.setDefaultTimeout(10000);
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
  await page.route('**/*',async request=>{
   const url=new URL(request.request().url()),p=url.pathname;
   if(url.origin!==base){errors.push('Unexpected request to '+url.origin);return request.abort();}
   if(p==='/')return request.fulfill({path:path.join(assets,'index.html'),
    headers:{'Content-Security-Policy':csp,'Referrer-Policy':'same-origin'}});
   if(/^\/static\/[\w.-]+$/.test(p))return request.fulfill({path:path.join(assets,p.slice(8))});
   if(p.startsWith('/api/')&&responses[p.slice(5)])return request.fulfill({json:responses[p.slice(5)]});
   return request.fulfill({status:404,json:{}});
  });
  await page.goto(base+'/');
  await page.locator('#login-form').waitFor();
  await page.evaluate(async()=>{
   S={user:{id:1,role:'owner'},features:{},instance_id:'sample',capabilities:{journey_drafts:true}};
   page='vehicles';
   document.querySelector('#root').innerHTML='<main id="content"></main>';
   await Tracking.vehicles();
  });
  await reviewRoute(page);
  await page.locator('#close-modal').click();
  await page.locator('#drive-view-route').click();
  await page.locator('#saved-route polyline').waitFor({state:'attached'});
  assert.equal(await page.locator('#saved-route img').count(),0);
  await page.locator('#close-modal').click();
  await page.locator('.drive-check').first().check();
  await page.getByRole('button',{name:'Split selected'}).click();
  const marker=page.locator('#route-split-marker');
  await marker.waitFor({state:'attached'});
  const original=await marker.getAttribute('cy');
  await page.locator('#route-split-slider').fill('1');
  assert.notEqual(await marker.getAttribute('cy'),original);
  assert.equal(await page.locator('#point_index').inputValue(),'1');
  assert.deepEqual(errors,[]);
  console.log('PASS: saved route and split boundary in '+engine.name());
 }finally{await browser.close();}
}
(async()=>{
 const {chromium,webkit}=require('playwright');
 for(const engine of [chromium,webkit])await run(engine);
})().catch(error=>{console.error(error);process.exitCode=1;});
