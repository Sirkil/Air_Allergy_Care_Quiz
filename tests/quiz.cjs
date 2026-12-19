const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {send,rows,key}=require('./sheet.cjs');
const url=pathToFileURL(require('node:path').resolve('index.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 const errors=[];
 try{
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  const endpoint='https://example.invalid/exec';
  // Never submit test data to a deployed sheet.
  let configured=false;
  await page.route('**/config.js',r=>r.fulfill({
    contentType:'text/javascript',
    body:"const SUBMISSION_URL = '"+(configured?endpoint:'')+"';"
  }));
  const requests=[];
  const checks=[];
  let failCheck=true;
  await page.route(endpoint,async route=>{
    const data=JSON.parse(route.request().postData());
    if(data.action==='checkEmail'){
     checks.push(data);
     if(failCheck) return route.abort();
    } else {
     requests.push(data);
     if(requests.length===1){
      send(data); // Saved, but the response never reached this tab.
      return route.abort();
     }
    }
    const result=send(data);
    await route.fulfill({json:result,headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  page.setDefaultTimeout(4000);
  const text=selector=>page.locator(selector).textContent();
  const sizeList=[[320,568],[360,740],[375,667],[390,844],[412,915],[768,1024],[844,390],[1024,768],[1366,768],[1440,900],[1920,1080]];
  const overflow=[];
  async function layouts(screen){
   for(const [width,height] of sizeList){
    await page.setViewportSize({width,height});
    const [w,h]=await page.evaluate(async()=>{
     await document.fonts.ready;
     return [document.documentElement.scrollWidth,document.documentElement.scrollHeight];
    });
    assert.equal(w,width,screen+' horizontal overflow at '+width);
    if(h>height+1)overflow.push(screen+'@'+width+'x'+height+' +'+(h-height));
   }
  }
  async function begin(email='sara@example.com'){
   await page.goto(url);
   assert.equal(await page.isDisabled('.primary'),true);
   await page.fill('#name','   ');
   await page.fill('#email','sara@example.com');
   assert.equal(await page.isDisabled('.primary'),true);
   await page.fill('#name',' Sara Hassan ');
   await page.fill('#email','bad@invalid');
   assert.equal(await page.isDisabled('.primary'),true);
   await page.fill('#email',email);
   assert.equal(await page.isEnabled('.primary'),true);
   await page.locator('.primary').evaluate(b=>{b.click();b.click()});
  }
  async function pick(letter){
   await page.locator('#options button').nth('ABCD'.indexOf(letter)).evaluate(b=>{b.click();b.click()});
  }
  await page.goto(url);
  await layouts('start');
  await begin();
  for(let i=0;i<7;i++){
   assert.equal(await text('#number'),String(i+1));
   assert.equal(await text('#seconds'),'20');
   await layouts('Q'+(i+1));
   await pick(key[i]);
   assert.equal(await text('#feedback'),'Correct! +30 points');
   await page.clock.runFor(1150);
  }
  await layouts('end');
  assert.equal(await text('#total'),'210');
  assert.match(await text('#notice'),/Preview only/);
  assert.equal(requests.length,0);
  assert.equal(checks.length,0);
  configured=true;
  await begin();
  await page.getByText(/Couldn’t check/).waitFor();
  assert.equal(await page.isHidden('#question'),true);
  assert.deepEqual(checks,[{action:'checkEmail',email:'sara@example.com'}]);
  assert.equal(await page.isEnabled('.primary'),true);
  failCheck=false;
  await page.locator('.primary').evaluate(b=>b.click());
  await page.locator('#question').waitFor();
  assert.equal(checks.length,2);
  assert.equal(rows.length,1);
  await page.clock.runFor(8000);
  await pick('A');
  assert.equal(await text('#feedback'),'Correct! +22 points');
  await page.clock.runFor(1150);
  await pick('A');
  assert.match(await text('#feedback'),/Incorrect.*0 points/);
  await page.clock.runFor(1150);
  await page.clock.fastForward(20000);
  assert.match(await text('#feedback'),/Time.*0 points/);
  await page.clock.runFor(1150);
  for(const choice of key.slice(3)){
   await pick(choice);
   await page.clock.runFor(1150);
  }
  assert.equal(await text('#total'),'142');
  assert.equal(await text('#base'),'50');
  assert.equal(await text('#bonus'),'+92');
  await page.locator('#retry').waitFor({state:'visible'});
  await page.locator('#retry').evaluate(b=>b.click());
  await page.getByText('Result saved.').waitFor();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(rows.length,2);
  assert.deepEqual(rows[1].slice(1),['Sara Hassan','sara@example.com','A',22,'A',0,'Timed out',0,'C',30,'C',30,'B',30,'C',30,142]);
  await begin('SARA@Example.com');
  await page.getByText(/already been completed/).waitFor();
  assert.equal(await page.isHidden('#question'),true);
  await page.fill('#name','Someone Else');
  assert.equal(await page.isDisabled('.primary'),true);
  await layouts('duplicate');
  await page.fill('#email','new@example.com');
  assert.equal(await text('#email-status'),'');
  await page.locator('.primary').evaluate(b=>b.click());
  await page.locator('#question').waitFor();
  // Simulate another device finishing while this quiz is open.
  assert.equal(send({...requests[0],id:'c'.repeat(32),email:'new@example.com'}).ok,true);
  for(const choice of key){
   await pick(choice);
   await page.clock.runFor(1150);
  }
  await page.getByText(/This score was not saved/).waitFor();
  assert.equal(await page.isHidden('#retry'),true);
  assert.equal(rows.length,3);
  assert.deepEqual(errors,[]);
  console.log('PASS 11 viewport sizes, required fields, scoring, timer, retry, failed checks, repeat emails and concurrent submissions');
  console.log('Vertical scroll:',overflow.join(', '));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
