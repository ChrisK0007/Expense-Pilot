const {chromium,webkit}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const url=process.env.APP_URL||'http://127.0.0.1:8792',out=process.env.UI_OUTPUT||'/tmp/expense-pilot-ui';
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true}),context=await browser.newContext(),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const post=async(path,data,method='POST')=>{const session=await(await context.request.get(url+'/api/session')).json(),r=await context.request.fetch(url+'/api/'+path,{method,data,headers:{'X-CSRF-Token':session.csrf}});assert.equal(r.status(),200,await r.text());return r.json();};
 const expenses=async()=>await(await context.request.get(url+'/api/expenses')).json();
 const convert=async()=>{
  await page.locator('#fx-enabled').check();await page.locator('#fx-currency').fill('USD');await page.locator('#fx-original').fill('10');await page.locator('#fx-date').fill('08/10/2026');await page.locator('#fx-basis').fill('Expense incurred before card settlement');await page.locator('#fx-bank').fill('16.25');await page.locator('#fx-preview').click();await page.locator('#fx-result').filter({hasText:'Source: Reserve Bank of Australia'}).waitFor();assert.match(await page.locator('#fx-result').textContent(),/observation 2026-10-08/);await page.locator('#fx-confirm').check();
 };
 const created=[],trips=[];
 try{
  await post('login',{email:'owner@example.test',password:'Browser-test-password-123'});await page.goto(url);
  // The real expense editor is reached through an existing ordinary expense row.
  const raw={date:'2026-10-08',merchant:'FX browser '+engine.name(),amount:'10',scope:'business',percent:100,category:'Other',status:'review'};
  const first=await post('expenses',raw);created.push(first.id);await page.reload();await page.locator('nav [data-page=expenses]').click();await page.getByRole('button',{name:'Edit '+raw.merchant,exact:true}).click();
  assert.equal(await page.locator('#fx-enabled').isChecked(),false);assert.equal(await page.locator('#amount').inputValue(),'10.00');await convert();await page.locator('#fx-reason').fill('Add original currency');await page.getByRole('button',{name:'Save expense',exact:true}).click();await page.locator('#modal').waitFor({state:'hidden'});
  let row=(await expenses()).find(e=>e.id===first.id),snapshot=JSON.parse(row.fx_json);assert.equal(row.amount_cents,1600);assert.equal(snapshot.bank_aud_cents,1625);assert.equal(snapshot.currency,'USD');
  await page.getByRole('button',{name:'Edit '+raw.merchant,exact:true}).click();await page.locator('#fx-saved').waitFor();await page.locator('#fx-history').click();assert.match(await page.locator('#fx-history-output').textContent(),/USD/);await page.locator('#close-modal').click();
  // Domestic and overseas manual entry both use the same conversion control.
  for(const location of ['Brisbane','Singapore']){
   const t=await post('trips',{location:location+' FX '+engine.name(),start:'2026-10-07',end:'2026-10-09',scope:'work',purpose:'Synthetic work'});trips.push(t.id);await page.reload();await page.locator('nav [data-page=trips]').click();await page.locator('.card.trip').filter({hasText:location+' FX '+engine.name()}).getByRole('button',{name:'+ Log actual cost (no receipt)',exact:true}).click();await page.locator('#manual_merchant').fill(location+' FX meal');await page.locator('#manual_date').fill('08/10/2026');await convert();await page.getByRole('button',{name:'Save actual cost',exact:true}).click();await page.locator('#modal').waitFor({state:'hidden'});row=(await expenses()).find(e=>e.trip_id===t.id);created.push(row.id);assert.equal(JSON.parse(row.fx_json).original_amount,'10');assert.equal(row.status,'review');
  }
  // Receipt review uses the actual Document inbox action, with a synthetic PNG.
  const session=await(await context.request.get(url+'/api/session')).json();const receipt=await context.request.post(url+'/api/receipts',{headers:{'X-CSRF-Token':session.csrf},multipart:{file:{name:'fx-receipt.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8//8/AwMDEwMDAwMDAwAkBgMB/DXemwAAAABJRU5ErkJggg==','base64')}}});assert.equal(receipt.status(),200,await receipt.text());const rid=(await receipt.json()).id;
  await post('receipts/'+rid+'/draft',{merchant:'FX receipt '+engine.name(),date:'2026-10-08',amount:10,currency:'USD',category:'Other',scope:'business',work_percent:0,business_percent:100},'PUT');
  await page.reload();await page.locator('nav [data-page=receipts]').click();
  // Open the same public UI entry used by inbox cards; no direct save API is substituted.
  await page.getByText('FX receipt '+engine.name(),{exact:true}).first().click();await page.locator('#receipt-review').waitFor();await convert();await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Inbox changes saved.',{exact:true}).waitFor();await page.getByText('FX receipt '+engine.name(),{exact:true}).first().click();await page.locator('#receipt-review').waitFor();assert.equal(await page.locator('#fx-confirm').isChecked(),true);await page.getByRole('button',{name:'Save expense',exact:true}).click();await page.getByText('Expense saved.',{exact:true}).waitFor();row=(await expenses()).find(e=>e.receipt_id===rid);created.push(row.id);assert.equal(JSON.parse(row.fx_json).provider,'rba');
  fs.mkdirSync(out,{recursive:true});await page.screenshot({path:out+'/currency-'+engine.name()+'.png',fullPage:true});assert.deepEqual(errors,[]);console.log('PASS '+engine.name()+': AUD default, official conversion, bank amount separation, frozen reopen/history, domestic/overseas manual costs and receipt draft/file persistence.');
 }catch(e){fs.mkdirSync(out,{recursive:true});await page.screenshot({path:out+'/currency-failure-'+engine.name()+'.png',fullPage:true});throw e;}finally{for(const id of created)await post('expenses/'+id,{},'DELETE');for(const id of trips)await post('trips/'+id,{},'DELETE');await browser.close();}
}})().catch(e=>{console.error(e);process.exitCode=1;});
