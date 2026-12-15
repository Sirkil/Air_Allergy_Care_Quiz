const {chromium}=require('playwright');
const sharp=require('sharp');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
const page=await browser.newPage();
const url=pathToFileURL(path.resolve('design/screens.html')).href;
for(const [device,width,height] of [['desktop',1440,900],['mobile',390,844],['compact',360,740],['laptop',1366,768]]){
 await page.setViewportSize({width,height});
 const board=[];
 for(const [name,hash] of [['start',device==='mobile'?'?filled#start':'#start'],['question','?q=1#question'],['end','?result#end'],['long','?q=6#question'],['long7','?q=7#question']]){
  await page.goto(url+hash);
  const sizes=await page.evaluate(async()=>{await document.fonts.ready;return [document.documentElement.scrollWidth,document.documentElement.scrollHeight,[...document.fonts].map(f=>f.status).join(',')]});
  console.log(device,name,sizes)
  if(device==='compact'||device==='laptop') continue;
  const capture=await page.screenshot({fullPage:true});
  if(name.startsWith('long'))continue;
  require('fs').writeFileSync('design/'+device+'-'+name+'.png',capture)
  board.push({input:capture,left:device==='mobile'?board.length*(width+22):0,top:device==='mobile'?0:board.length*(height+26)});
 }
 if(board.length)await sharp({create:{width:device==='mobile'?width*3+44:width,height:device==='mobile'?height:height*3+52,channels:3,background:'#f7eff7'}}).composite(board).png().toFile('design/'+device+'.png')
}
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
