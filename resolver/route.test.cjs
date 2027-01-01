const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const points=[{id:'a',name:'試験現場A',p:[43.01,141.01]},{id:'b',name:'試験現場B',p:[43.02,141.02]},{id:'home',name:'試験帰着',p:[43.03,141.03]}];
const origin=[43,141], fixedHistory=[{name:'既存履歴',at:'2026-01-01T00:00:00Z'}];
function encode(points){let out='',pa=0,pb=0;function part(v){v=v<0?~(v<<1):v<<1;while(v>=32){out+=String.fromCharCode((32|(v&31))+63);v>>=5}out+=String.fromCharCode(v+63)}for(const [a,b] of points){const la=Math.round(a*1e6),lo=Math.round(b*1e6);part(la-pa);part(lo-pb);pa=la;pb=lo}return out}
let failure='';
function response(req){
 const [a,b]=req.locations;const x=[a.lat-.0001,a.lon],y=[b.lat-.0001,b.lon];
 if(failure==='right-departure')x[0]=a.lat+.0001;
 if(failure==='right-arrival')y[0]=b.lat+.0001;
 const shape=encode([x,[x[0],x[1]+.0003],[y[0],y[1]-.0003],y]);
 const pos=points.findIndex(p=>p.p[0]===b.lat);
 const opts=req.costing_options.auto,highway=failure==='forced-highway'||opts.use_highways===1;
 const summary={time:[90,125,185][pos]??90,length:[3.2,5.8,7][pos]??3.2,has_highway:highway,has_toll:false};
 if(failure==='missing-flags'){delete summary.has_highway;delete summary.has_toll}
 if(failure==='bad-distance')summary.length=-1;
 return {trip:{status:0,locations:[{side_of_street:'left'},{side_of_street:'left'}],summary,legs:[{shape,summary,maneuvers:[{instruction:'試験経路',begin_shape_index:0,highway:highway,toll:false}]}]}};
}
(async()=>{
 const server=http.createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/main'||path==='/new'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync((process.env.NAVI_TEST_READY==='yes'?'ready/':'')+(path==='/main'?'index.html':'location-save-ui.html')))}
  else{res.statusCode=404;res.end('not found')}
 }).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const browser=await chromium.launch({headless:true});
 try{
  for(const version of ['main','new']){
   failure='';const calls=[];
   const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
   await ctx.route('https://www.google.com/maps?**',r=>r.fulfill({contentType:'text/html',body:'Google map fixture'}));
   await ctx.route('https://valhalla1.openstreetmap.de/route?**',async r=>{
    const req=JSON.parse(new URL(r.request().url()).searchParams.get('json'));calls.push(req);
    await r.fulfill({json:response(req)});
   });
   const page=await ctx.newPage();page.setDefaultTimeout(20000);const unexpected=[];page.on('pageerror',e=>unexpected.push(e.message));
   await page.goto('http://127.0.0.1:'+server.address().port+'/'+version);
   await page.evaluate(([points,history])=>{localStorage.setItem('lroute-new-v1',JSON.stringify(points));localStorage.setItem('lroute-history-v1',JSON.stringify(history))},[points,fixedHistory]);
   await page.reload();
   await page.locator('[data-tab=places]').evaluate(b=>b.click());
   for(const p of points.slice(0,2))await page.locator('#places>div').filter({hasText:p.name}).getByRole('button',{name:'巡回追加'}).click();
   await page.locator('[data-tab=nav]').evaluate(b=>b.click());
   await page.locator('#queue li').nth(1).getByRole('button',{name:'高速使用可'}).click();
   await page.locator('#returnPlace').selectOption('home');
   await page.locator('#origin').evaluate((el,p)=>{el.value=p.join(',');el.dispatchEvent(new Event('input'))},origin);
   await page.locator('#calc').click();
   await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('最終到着予定'));
   assert.equal(calls.length,3);
   assert.equal(calls[0].locations[0].preferred_side,undefined);
   assert.equal(calls[1].locations[0].preferred_side,'same');
   assert.equal(calls[2].locations[0].preferred_side,'same');
   assert.ok(calls.every(x=>x.locations[1].preferred_side==='same'));
   assert.equal(calls[0].costing_options.auto.use_highways,1);
   assert.equal(calls[1].costing_options.auto.use_highways,0);
   assert.equal(calls[1].costing_options.auto.exclude_highways,true);
   assert.equal(calls[2].costing_options.auto.use_highways,1);
   assert.match(await page.locator('#status').textContent(),/16\.0 km \/ 約 7 分/);
   const steps=await page.locator('#steps').textContent();
   assert.match(steps,/試験現場A：区間 3\.2 km \/ 2 分 \/ 到着予定 .*高速・有料道路あり/);
   assert.match(steps,/試験現場B：区間 5\.8 km \/ 3 分 \/ 到着予定 .*高速・有料道路なし/);
   assert.match(steps,/試験帰着：区間 7\.0 km \/ 4 分/);
   assert.equal(await page.locator('#queue li').count(),3);
   const totals=await page.evaluate(()=>({start:planStart,times:schedule(plan,planStart).map(v=>v.eta.getTime())}));
   assert.deepEqual(totals.times,[totals.start+90000,totals.start+215000,totals.start+400000]);
   // Verify the actual candidate engine fails closed when server ignores preferences.
   const candidate=()=>page.evaluate(([a,b])=>routeCandidate(a,b,null,false,true),[points[0].p,points[1].p]);
   failure='forced-highway';await assert.rejects(candidate(),/高速未使用/);
   failure='missing-flags';await assert.rejects(candidate(),/高速未使用/);
   failure='right-departure';await assert.rejects(candidate(),/左側退場/);
   failure='right-arrival';await assert.rejects(candidate(),/左側到着/);
   failure='bad-distance';await assert.rejects(candidate(),/距離・時間データ不正/);
   failure='';const good=await candidate();assert.equal(good.highway,false);assert.equal(good.requireDeparture,true);
   // Check route-order optimization respects impossible legs and return costs.
   const optimized=await page.evaluate(()=>optimize([[Infinity,2,4],[Infinity,Infinity,3],[Infinity,1,Infinity]],2,[Infinity,2,10]));
   assert.deepEqual(optimized,{time:7,order:[2,1]});
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-new-v1'))),points);
   assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-history-v1'))),fixedHistory);
   assert.deepEqual(unexpected,[]);
   console.log(version+': simulated three-leg route, left-side departure and arrival, strict highway avoidance, per-leg and total time/distance/ETA, optimization, preserved data PASS');
   await ctx.close();
  }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})
