// Explicitly run ONLY with a Google Maps Demo Key with no linked billing account.
// Never put the key into source, logs, URLs in reports, or GitHub public files.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const key=process.env.NAVI_MAPS_DEMO_KEY;
if(process.env.NAVI_MAPS_DEMO_NO_BILLING!=='yes'||!key){
 console.log('SKIP: no explicitly authorized, no-billing Maps Demo Key configured.');
 process.exit(0);
}
(async()=>{
 const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/main'||p==='/new'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(p==='/main'?'ready/index.html':'ready/location-save-ui.html'))}
  res.statusCode=404;res.end('not found');
 }).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true});
 try{
  for(const version of ['main','new']){
   const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   try{
    // Only the fallback embed is stubbed. The official Maps JS API and map tiles are live.
    await ctx.route('https://www.google.com/maps?**',r=>r.fulfill({contentType:'text/html',body:'Fallback embed fixture'}));
    const page=await ctx.newPage();page.setDefaultTimeout(20000);
    await page.goto('http://127.0.0.1:'+server.address().port+'/'+version);
    await page.locator('[data-tab=map]').evaluate(b=>b.click());
    await page.locator('#googleApiSetup summary').click();
    await page.locator('#googleApiApproved').check();
    await page.locator('#googleApiKey').fill(key);
    await page.locator('#googleApiEnable').click();
    await page.waitForFunction(()=>document.querySelector('#googleApiStatus').textContent.includes('接続済み'),{},{timeout:30000});
    assert.equal(await page.locator('#googleMapNative').isVisible(),true);
    assert.equal(await page.locator('#googleMapFrame').isVisible(),false);
    assert.equal(await page.locator('#mapPanSurface').isVisible(),false);
    const el=page.locator('#googleMapNative');
    await el.scrollIntoViewIfNeeded();
    const box=await el.boundingBox();
    assert.ok(box&&box.width>220&&box.height>140);
    await page.evaluate(()=>{window.__testedMap=nativeGoogleMap});
    const initial=await page.evaluate(()=>nativeGoogleMap.getCenter().toJSON());
    const cdp=await ctx.newCDPSession(page);
    const x=Math.round(box.x+box.width*.35),y=Math.round(box.y+box.height*.45);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
    for(let i=1;i<=8;i++){
     await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+i*10,y:y+i*2}]});
     await new Promise(r=>setTimeout(r,35));
    }
    // This is the actual Google map center WHILE the finger is still down.
    // A release-only iframe workaround would fail this check.
    await page.waitForFunction(initial=>Math.abs(nativeGoogleMap.getCenter().lng()-initial.lng)>0.001,initial,{timeout:4000});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await cdp.detach();
    assert.equal(await page.evaluate(()=>nativeGoogleMap===window.__testedMap),true);
    const initialType=await page.evaluate(()=>nativeGoogleMap.getMapTypeId());
    assert.equal(initialType,'hybrid','default satellite layer');
    await page.locator(version==='main'?'#mapModeTop':'#mapMode').click();
    await page.waitForFunction(()=>nativeGoogleMap.getMapTypeId()==='roadmap');
    // A supported vector map must use real map rotation (not a transformed image).
    await page.waitForFunction(()=>nativeGoogleMap.getRenderingType()==='VECTOR',{},{timeout:10000});
    await page.evaluate(()=>showPosition({coords:{latitude:43.06,longitude:141.35,accuracy:5,heading:90,speed:8}}));
    await page.waitForFunction(()=>Math.abs(nativeGoogleMap.getHeading()-90)<1);
    assert.equal(await page.evaluate(()=>nativeGoogleMap.getTilt()),0);

    await page.locator(version==='main'?'#mapModeTop':'#mapMode').click();
    await page.waitForFunction(()=>nativeGoogleMap.getMapTypeId()==='hybrid');
    const initialZoom=await page.evaluate(()=>nativeGoogleMap.getZoom());
    await page.locator('#mapPanZoomIn').click();
    await page.waitForFunction(z=>nativeGoogleMap.getZoom()===z+1,initialZoom);
    assert.equal(await page.evaluate(()=>nativeGoogleMap===window.__testedMap),true);
    assert.equal(await page.locator('#googleMapFrame').isVisible(),false);
    // The same real map must accept a sustained single-touch point selection.
    await el.scrollIntoViewIfNeeded();
    const pressBox=await el.boundingBox();
    const selectSession=await ctx.newCDPSession(page);
    const selectX=Math.round(pressBox.x+pressBox.width*.5),selectY=Math.round(pressBox.y+pressBox.height*.5);
    const beforeCoord=await page.locator('#coord').inputValue();
    await selectSession.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:selectX,y:selectY}]});
    await page.waitForFunction(before=>document.querySelector('#coord').value!==before,beforeCoord,{timeout:4000});
    await selectSession.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await selectSession.detach();
    assert.match(await page.locator('#coord').inputValue(),/^-?\d+\.\d+,-?\d+\.\d+$/);
    const loads=await page.evaluate(()=>Object.values(JSON.parse(localStorage.getItem('navi-google-map-loads-v1')).days).reduce((a,b)=>a+b,0));
    assert.equal(loads,1,'panning, layer changes and zoom must not construct another billable map instance');
    console.log(version+': LIVE Google Maps continuous one-finger drag, satellite/roadmap, zoom, and single instance PASS');
   }finally{await ctx.close()}
  }
 }finally{await browser.close();server.close()}
})().catch(e=>{
 // Error messages from browser automation can contain the entered key, so redact it.
 const message=String(e?.message||e).split(key).join('[REDACTED]');
 console.error(message);process.exit(1);
});
