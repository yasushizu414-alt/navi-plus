const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const http=require('node:http');
const fs=require('node:fs');
const mock=`
class MapMock {
 constructor(el,o){
  this.el=el;this.o=o;this.type=o.mapTypeId;this.z=o.zoom;this.p=o.center;this.listeners={};window.testInstances=(window.testInstances||[]).concat(this);
  this.down=false;
  el.addEventListener('pointerdown',()=>{this.down=true;this.emit('dragstart')});
  el.addEventListener('pointermove',()=>{if(!this.down)return;this.p={lat:this.p.lat,lng:this.p.lng+.001};this.emit('drag')});
  el.addEventListener('pointerup',()=>{this.down=false;this.emit('dragend')});
  setTimeout(()=>this.emit('tilesloaded'),20)
 }
 addListener(n,f){const list=this.listeners[n]||(this.listeners[n]=[]);list.push(f);return{remove:()=>{const pos=list.indexOf(f);if(pos>=0)list.splice(pos,1)}}}
 emit(n){[...(this.listeners[n]||[])].forEach(f=>f())}
 getCenter(){return{lat:()=>this.p.lat,lng:()=>this.p.lng}}
 getMapTypeId(){return this.type}
 setMapTypeId(type){this.type=type;this.emit('maptypeid_changed')}
 getZoom(){return this.z}
 setZoom(z){this.z=z;this.emit('zoom_changed')}
}
window.google={maps:{Map:MapMock,event:{clearInstanceListeners(){}}}};
window.naviMapCheckReady();
`;
(async()=>{
 const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync('google-map-check.html'))}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}: {})});
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  let requests=0;
  await ctx.route('https://maps.googleapis.com/maps/api/js?**',r=>{requests++;return r.fulfill({contentType:'application/javascript',body:mock})});
  const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(base);await p.evaluate(()=>{localStorage.setItem('lroute-new-v1','original');localStorage.setItem('lroute-history-v1','history')});
  assert.equal(requests,0);const key='AIza'+'x'.repeat(35);
  await p.locator('#key').fill(key);await p.locator('#start').click();assert.equal(requests,0);
  await p.locator('#confirmed').check();await p.locator('#start').click();
  await p.waitForFunction(()=>document.querySelector('#tile').textContent==='合格');
  assert.equal(requests,1);assert.equal(await p.locator('#key').inputValue(),'');
  assert.equal(await p.evaluate(()=>window.testInstances[0].o.gestureHandling),'greedy');
  await p.locator('#road').click();await p.locator('#sat').click();assert.equal(await p.locator('#layers').textContent(),'合格');
  await p.locator('#plus').click();await p.locator('#minus').click();assert.equal(await p.locator('#zoom').textContent(),'合格');
  await p.locator('#map').scrollIntoViewIfNeeded();const b=await p.locator('#map').boundingBox();
  const x=Math.round(b.x+b.width/2),y=Math.round(b.y+b.height/2);
  const cdp=await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  for(let i=1;i<=5;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+i*14,y}]});
  await p.waitForFunction(()=>document.querySelector('#drag').textContent==='合格');
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  assert.equal(await p.evaluate(()=>window.testInstances.length),1);
  assert.equal(requests,1);
  assert.deepEqual(await p.evaluate(()=>Object.fromEntries(Object.entries(localStorage))),{'lroute-new-v1':'original','lroute-history-v1':'history'});
  assert.equal(await p.locator('#status').textContent(),'専用テスト：すべて合格。Navi＋本体の確認は別途必要です。');
  await p.evaluate(()=>{window.copied='';Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>window.copied=t}})});
  await p.locator('#report').click();const report=await p.evaluate(()=>window.copied);assert.ok(report.includes('地図作成回数: 1'));assert.ok(!report.includes(key));
  await p.evaluate(()=>window.gm_authFailure());assert.equal(await p.locator('#tile').textContent(),'未検証');assert.equal(await p.locator('#mapSection').isVisible(),false);
  assert.deepEqual(errors,[]);console.log('PASS: no requests before approval; one instance; single touch; two layers; zoom; no stored key or modified app data; no key in report; auth failure');
 }finally{if(browser)await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)});
