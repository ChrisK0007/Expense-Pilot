// Run with Playwright and Chromium. All assets and API responses are local.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const assets=path.resolve(__dirname,'../../server/static');
const base='https://expense-pilot.example';

async function run(){
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage({viewport:{width:1400,height:980}});
  page.setDefaultTimeout(10000);
  const errors=[],lookups=[],saves=[];
  page.on('pageerror',error=>errors.push(error.message));
  const session={user:{id:1,role:'owner',name:'Test owner'},features:{banks:false},
   categories:['Other','Meals'],timezone:'Australia/Brisbane',capabilities:{}};
  const receipt=(id,kind)=>({id,filename:id+'.png',mime:'image/png',user_id:1,owner:'Test owner',
   extraction:{},draft:{document_kind:kind,merchant:id,date:'2026-12-01',amount:25,currency:'AUD',
    scope:'work',category:'Other',home_office_kind:'internet',bank_choice:'42',bank_version:3}});
  const docs=[receipt('stationery','expense'),receipt('broadband','home_office')];
  await page.route('**/*',async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!==base){errors.push(url.origin);return route.abort();}
   if(p==='/')return route.fulfill({path:path.join(assets,'index.html')});
   if(/^\/static\/[\w.-]+$/.test(p))return route.fulfill({path:path.join(assets,p.slice(8))});
   if(p.endsWith('/preview'))return route.fulfill({path:path.join(assets,'expense-pilot-logo.png')});
   if(p==='/api/session')return route.fulfill({json:session});
   if(p==='/api/receipts')return route.fulfill({json:docs});
   if(p.endsWith('/bank-matches')){
    lookups.push(p);
    return route.fulfill({json:{status:'none',candidates:[]}});
   }
   if(p.endsWith('/draft')||p.endsWith('/expense')){
    saves.push({path:p,data:req.postDataJSON()});
    if(p.endsWith('/expense'))docs.splice(0,1);
    return route.fulfill({json:{id:1}});
   }
   if(p.startsWith('/api/workflows/attention/')||p==='/api/workspace-notifications'||p==='/api/merchants')
    return route.fulfill({json:{items:[]}});
   return route.fulfill({json:[]});
  });

  const open=id=>page.locator('.review-receipt[data-rid="'+id+'"]').click();
  const checkHidden=async id=>{
   await page.locator('dialog[open][data-receipt-id="'+id+'"] #receipt-review').waitFor();
   assert.equal(await page.locator('#receipt-bank-match,#receipt-bank-choice,#receipt-bank-refresh,#receipt-bank-status').count(),0);
  };
  await page.goto(base+'/#/receipts');
  await open('stationery');
  await checkHidden('stationery');
  await page.locator('#receipt_merchant').fill('Stationery edited');
  await page.locator('#receipt_amount').focus();
  await page.getByRole('button',{name:'Save & next',exact:true}).click();
  await checkHidden('broadband');
  await page.setViewportSize({width:390,height:844});
  await page.locator('#save-receipt-draft').click();
  await page.getByText('Inbox changes saved.',{exact:true}).waitFor();
  assert.deepEqual(saves.map(s=>s.path),['/api/receipts/stationery/expense','/api/receipts/broadband/draft']);
  assert.equal(saves[0].data.merchant,'Stationery edited');
  for(const {data} of saves){
   for(const key of ['bank_choice','bank_version','account_id'])assert.ok(!(key in data),key);
  }
  assert.deepEqual(lookups,[]);

  session.features.banks=true;
  await page.reload();
  await open('broadband');
  await page.locator('#receipt-bank-status').filter({hasText:'No clear match'}).waitFor();
  assert.equal(await page.locator('#receipt-bank-choice').isVisible(),true);
  assert.deepEqual(lookups,['/api/receipts/broadband/bank-matches']);
  assert.deepEqual(errors,[]);
  console.log('PASS: bank preference, receipt filing, Save & next, bill draft and restored matching');
 }finally{await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
