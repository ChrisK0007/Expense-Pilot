const {navigate}=require('./ui_navigation.cjs');
// Extended workflows against the same disposable container as ui_smoke.cjs.
// AI responses are mocked; no email is sent and no real model is called.
const { chromium }=require('playwright');
const fs=require('node:fs');
const assert=require('node:assert/strict');
const url=process.env.APP_URL||'http://127.0.0.1:8788',output=process.env.UI_OUTPUT||'/tmp/expense-pilot-ui';
async function main(){
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']}),page=await browser.newPage({viewport:{width:1440,height:1050}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 try{
  await page.goto(url);await page.getByLabel('Email address').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Browser-test-password-123');await page.getByRole('button',{name:'Sign in',exact:false}).click();
  await navigate(page,'settings');
  assert.equal(await page.locator('.brand small').innerText(),'A clearer view of every dollar');
  await page.locator('[data-settings-jump=receipts]').click();await page.getByRole('button',{name:'Expense categories',exact:false}).click();await page.getByLabel('New category name').fill('Aircraft parking');await page.getByRole('button',{name:'Create category',exact:true}).click();
  await page.locator('#modal').getByText('Aircraft parking',{exact:true}).waitFor();await page.locator('#close-modal').click();
  await page.locator('[data-settings-jump=receipts]').click();await page.getByRole('button',{name:'Home base & receipt sorting',exact:false}).click();await page.getByLabel('Home base (city or suburb)').fill('Sunshine Coast');await page.getByRole('button',{name:'Sunshine Coast, QLD (area centre)',exact:true}).click();await page.getByText(/suburbs recognised as local/).waitFor();await page.getByLabel('Default receipt workspace').selectOption('business');await page.getByRole('button',{name:'Save receipt preferences'}).click();await page.getByText('Receipt preferences saved.',{exact:true}).waitFor();
  // Vehicle actions stay disabled until their data and click handlers are ready.
  let releaseVehicles;const vehicleGate=new Promise(resolve=>{releaseVehicles=resolve;});
  await page.route('**/api/vehicles',async route=>{await vehicleGate;await route.continue();});
  await navigate(page,'vehicles');await page.getByRole('heading',{name:'Vehicles',exact:true}).waitFor();
  assert.equal(await page.locator('.vehicle-tabs [aria-current=page]').innerText(),'Drives');assert.equal(await page.locator('#log-journey').isDisabled(),true);
  releaseVehicles();await page.locator('#drive-date').waitFor();await page.unroute('**/api/vehicles');
  await page.getByRole('link',{name:'Vehicle details & costs',exact:true}).click();
  await page.getByRole('button',{name:'Add vehicle',exact:false}).click();await page.getByLabel('Vehicle name').fill('Kia Cerato');await page.getByLabel('Registration',{exact:true}).fill('TEST123');await page.getByRole('button',{name:'Save vehicle'}).click();await page.getByRole('heading',{name:'Kia Cerato',exact:true}).waitFor();
  // Exercise the same wire format sent by the phone and leave no extra mileage.
  const draftRef=await page.evaluate(async()=>{
   const id=crypto.randomUUID(),vehicle=(await api('vehicles')).find(v=>v.name==='Kia Cerato');
   await api('journey-drafts/'+id,{client_ref:id,vehicle_id:vehicle.id,version:crypto.randomUUID(),date:'2026-10-08',
    origin:'Drive backup test',destination:'Airport',scope:'personal',percent:0,distance:'3.456',check_route:true,
    route:{version:1,recorded:[[{latitude:-26.6,longitude:153.1},{latitude:-26.61,longitude:153.1}]],planned:[],interrupted:true}},'PUT');
   return id;
  });
  await page.getByRole('link',{name:'Drives',exact:true}).click();
  await page.locator('#draft-drives [data-draft]').first().click();
  await page.locator('#review-drive [name=scope]').selectOption('business');
  await page.locator('#review-drive [name=purpose]').fill('Review fixture');
  await page.locator('#review-drive [name=checked]').check();
  await page.getByRole('button',{name:'Confirm drive'}).click();
  await page.getByText('Drive confirmed.',{exact:true}).waitFor();
  await page.evaluate(async id=>{
   const rows=(await api('vehicle-journeys')).filter(j=>j.client_ref===id);
   if(rows.length!==1||!rows[0].has_route||rows[0].distance_m!==3456||(await api('journey-drafts')).some(d=>d.client_ref===id))throw Error('Drive draft did not finalise exactly once');
   await api('vehicle-journeys/'+rows[0].id,{},'DELETE');
  },draftRef);
  await page.getByRole('link',{name:'Vehicle details & costs',exact:true}).click();
  await page.getByRole('heading',{name:'Kia Cerato',exact:true}).waitFor();
  await page.getByRole('link',{name:'Drives',exact:true}).click();
  await page.getByRole('button',{name:'Log journey',exact:false}).first().click();await page.getByLabel('Journey date').fill('08/10/2026');await page.getByLabel('From location').fill('Sunshine Coast');await page.getByLabel('To location').fill('Airport');await page.getByLabel('Journey purpose').fill('Flight test visit');await page.getByLabel('Odometer start (km)').fill('50000');await page.getByLabel('Odometer end (km)').fill('50062.5');await page.getByRole('button',{name:'Save journey'}).click();await page.getByText('Journey saved.',{exact:true}).waitFor();
  assert.match(await page.locator('#workflow-body').innerText(),/62.5 km/);
  await page.locator('.drive-route-button').filter({hasText:'Sunshine Coast → Airport'}).first().click();
  await page.locator('#drive-edit-detail').click();assert.equal(await page.getByLabel('Vehicle',{exact:true}).locator('option:checked').innerText(),'Kia Cerato');await page.locator('#close-modal').click();
  await page.getByText('Journey history',{exact:true}).click();await page.getByLabel('Search journeys').fill('Flight test visit');await page.locator('#vehicle-results .edit-journey').first().waitFor();
  await page.getByRole('link',{name:'Vehicle details & costs',exact:true}).click();
  await page.getByRole('button',{name:'Vehicle expense',exact:false}).click();await page.getByLabel('Merchant / payee').fill('Vehicle service');await page.getByLabel('Amount paid (AUD)').fill('179.99');assert.equal(await page.getByLabel('Employment (%)').inputValue(),'100');await page.getByLabel('Category',{exact:true}).selectOption('Vehicle expenses');await page.getByRole('button',{name:'Save expense',exact:true}).click();await page.getByText('Vehicle service',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Vehicle actions for Kia Cerato'}).click();await page.getByRole('button',{name:'Edit vehicle',exact:true}).waitFor();const menuBox=await page.locator('.action-popup:popover-open').boundingBox(),triggerBox=await page.getByRole('button',{name:'Vehicle actions for Kia Cerato'}).boundingBox();assert.ok(Math.abs(menuBox.x+menuBox.width-triggerBox.x-triggerBox.width)<3,'Menu is anchored beside its trigger');assert.ok(menuBox.y>=triggerBox.y,'Menu opens beneath the trigger');await page.screenshot({path:output+'/vehicle-menu-light.png',fullPage:true});await page.keyboard.press('Escape');await page.locator('#theme-choice').selectOption('dark');await page.screenshot({path:output+'/vehicles-dark.png',fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+'/vehicles-mobile.png',fullPage:true});await page.setViewportSize({width:1440,height:1050});await page.locator('#theme-choice').selectOption('light');
  const session=await (await page.request.get(url+'/api/session')).json(),headers={'X-CSRF-Token':session.csrf};
  const base=fs.readFileSync(output+'/invoice.pdf');
  const upload=async name=>{const r=await page.request.post(url+'/api/receipts',{headers,multipart:{file:{name,mimeType:'application/pdf',buffer:Buffer.concat([base,Buffer.from('\n%'+name)])}}});assert.ok(r.ok());return (await r.json()).id;};
  const putDraft=async(id,data)=>{const r=await page.request.put(url+'/api/receipts/'+id+'/draft',{headers,data});assert.ok(r.ok(),await r.text());};
  const first=await upload('meal-townsville-1.pdf'),second=await upload('meal-townsville-2.pdf'),correction=await upload('price-correction.pdf');
  await putDraft(first,{merchant:'Townsville dinner',date:'2026-10-10',amount:100,currency:'AUD',category:'Meals',meal:'Dinner',merchant_city:'Townsville',scope:'business'});
  await putDraft(second,{merchant:'Townsville breakfast',date:'2026-10-11',amount:22,currency:'AUD',category:'Meals',meal:'Breakfast',merchant_city:'Townsville',scope:'business'});
  await putDraft(correction,{merchant:'Incorrect price',date:'2026-10-08',amount:100,currency:'AUD',category:'Aircraft parking',scope:'business'});
  await navigate(page,'receipts');await page.getByRole('searchbox',{name:'Search Inbox'}).waitFor();await page.getByRole('button',{name:'Review draft trip',exact:true}).waitFor();
  let card=page.locator('.receipt-card').filter({has:page.getByRole('heading',{name:'Incorrect price',exact:true})});await card.getByRole('button',{name:'Review & categorise',exact:false}).click();assert.equal(await page.getByLabel('Business (%)').inputValue(),'100');assert.equal(await page.getByText('I have reviewed the details',{exact:true}).count(),0);await page.getByLabel('Amount paid (AUD)').fill('179.99');await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Inbox changes saved.',{exact:true}).waitFor();
  await page.reload();await navigate(page,'receipts');card=page.locator('.receipt-card').filter({has:page.getByRole('heading',{name:'Incorrect price',exact:true})});assert.match(await card.innerText(),/179.99/);await card.getByRole('button',{name:'Review & categorise',exact:false}).click();assert.equal(await page.getByLabel('Amount paid (AUD)').inputValue(),'179.99');await page.getByRole('button',{name:'Save expense',exact:true}).click();await page.getByText('Expense saved.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'All receipts',exact:false}).count(),0);
  assert.equal(await page.locator('.receipt-card').filter({has:page.getByRole('heading',{name:'Incorrect price',exact:true})}).count(),0);
  await navigate(page,'expenses');await page.getByLabel('Search expenses').fill('Incorrect price');
  let expenseRow=page.locator('#expense-table tbody tr').filter({hasText:'Incorrect price'});assert.match(await expenseRow.innerText(),/179.99/);
  await expenseRow.getByRole('button',{name:'Edit Incorrect price',exact:true}).click();await page.getByLabel('Amount paid (AUD)').fill('189.99');await page.getByRole('button',{name:'Save expense',exact:true}).click();await page.getByText('Expense saved',{exact:true}).waitFor();
  assert.match(await page.locator('#expense-table').innerText(),/189.99/);
  await navigate(page,'receipts');await page.screenshot({path:output+'/receipt-trip-drafts.png',fullPage:true});await page.getByRole('button',{name:'Review draft trip',exact:true}).click();await page.getByLabel('Trip purpose').fill('Flight testing overnight');await page.locator('#proposal_amount_0').fill('179.99');await page.screenshot({path:output+'/review-draft-trip.png',fullPage:true});await page.getByRole('button',{name:'Accept trip & meals',exact:true}).click();await page.getByText('Trip and meals saved.',{exact:true}).waitFor();
  const trips=await (await page.request.get(url+'/api/trips')).json(),trip=trips.find(t=>t.location.startsWith('Townsville, QLD'));assert.ok(trip);const expenses=await (await page.request.get(url+'/api/expenses')).json();const meals=expenses.filter(e=>e.trip_id===trip.id);assert.equal(meals.length,2);assert.equal(meals.reduce((n,e)=>n+e.amount_cents,0),20199);
  // Bulk action is a snapshot of unfiled receipts only, with per-receipt failures.
  const bulk1=await upload('bulk-one.pdf'),bulk2=await upload('bulk-two.pdf');await page.evaluate(()=>{S.ai_configured=true;});await navigate(page,'receipts');const all=await (await page.request.get(url+'/api/receipts')).json(),pending=all.filter(r=>!r.expense_id).map(r=>r.id),scanned=[];
  await page.route('**/api/receipts/*/extract',async route=>{const id=route.request().url().split('/').at(-2);scanned.push(id);assert.equal(route.request().postDataJSON().unfiled_only,true);await route.fulfill({status:id===bulk2?503:200,json:id===bulk2?{error:'Test temporary failure'}:{ok:true}});});
  await page.getByRole('button',{name:'Reprocess all with AI',exact:false}).click();await page.getByText(new RegExp('Processed '+pending.length+' draft receipt')).waitFor();assert.deepEqual([...scanned].sort(),pending.sort());assert.ok(!scanned.includes(correction)&&!scanned.includes(first)&&!scanned.includes(second));await page.screenshot({path:output+'/bulk-reprocess.png',fullPage:true});await page.unroute('**/api/receipts/*/extract');
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:output+'/draft-inbox-mobile.png',fullPage:true});assert.deepEqual(errors,[]);
  console.log('PASS: custom categories, preferences, vehicle journeys/costs/menus, draft persistence, corrected filed amounts, grouped overnight approval, and bulk AI retries without filed receipts.');
 }catch(e){await page.screenshot({path:output+'/tracking-failure.png',fullPage:true});throw e;}finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
