const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const old=[{id:'old',name:'既存地点',p:[43.1,141.2],reading:'きそん',region:'札幌市',memo:'保存済み',color:'#ff8800',address:'札幌市',createdAt:1,link:'https://www.google.com/maps?q=43.1,141.2'}], history=[{name:'既存履歴',at:'2025-01-01T00:00:00Z'}];
const url='https://www.google.com/maps/place/%E6%A0%AA%E5%BC%8F%E4%BC%9A%E7%A4%BE%E3%83%86%E3%82%B9%E3%83%88/@43.333,141.333,17z/data=!3d43.123!4d141.456?address=%E6%9C%AD%E5%B9%8C%E5%B8%82';
const short='https://maps.app.goo.gl/TestFixture';
(async()=>{
 const server=http.createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/main'||path==='/new'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(fs.readFileSync(path==='/main'?'ready/index.html':'ready/location-save-ui.html'))}
  else {res.statusCode=404;res.end('not found')}
 }).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true});
 try {
 for (const version of ['main','new']){
  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  let holdMapLoad=false, heldRoutes=[];
  await ctx.route('https://www.google.com/maps?**',r=>{
   if(holdMapLoad){heldRoutes.push(r);return}
   return r.fulfill({contentType:'text/html',body:'<html><body>Google Maps iframe test fixture</body></html>'})
  });
  const page=await ctx.newPage();page.setDefaultTimeout(12000);
  const unexpected=[];page.on('pageerror',e=>unexpected.push(e.message));
  await page.goto(base+'/'+version);
  await page.evaluate(([old,history])=>{localStorage.setItem('lroute-new-v1',JSON.stringify(old));localStorage.setItem('lroute-history-v1',JSON.stringify(history))},[old,history]);
  await page.reload();
  const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-new-v1')));
  assert.deepEqual(await read(),old);
  await page.locator('[data-tab=map]').evaluate(b=>b.click());
  const frame=page.locator('#googleMapFrame');
  assert.equal(new URL(await frame.getAttribute('src')).hostname,'www.google.com');
  assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('t'),'k');
  // Actual mobile touch input, not a direct call to the pan function.
  const surface=page.locator('#mapPanSurface');
  assert.equal(await page.locator('#map').getAttribute('data-pan'),'single');
  await surface.scrollIntoViewIfNeeded();
  const box=await surface.boundingBox();
  assert.ok(box&&box.width>220&&box.height>80);
  const cdp=await ctx.newCDPSession(page);
  const before=new URL(await frame.getAttribute('src')).searchParams.get('q').split(',').map(Number);
  const x=Math.round(box.x+box.width*.4),y=Math.round(box.y+box.height*.5);
  assert.equal(await page.locator('#panToggle,#mapPanStatus').count(),0);
  assert.ok(!(/1本指|指1本/.test(await page.locator('body').innerText())));
  const oldSrc=await frame.getAttribute('src');
  holdMapLoad=true;
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+100,y:y+25}]});
  assert.equal(await frame.getAttribute('src'),oldSrc);
  assert.equal(await page.locator('.map-standby').count(),0);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await page.waitForFunction(()=>!!document.querySelector('.map-standby'));
  assert.equal(await frame.getAttribute('src'),oldSrc);
  assert.equal(await frame.isVisible(),true);
  assert.equal(await page.locator('.map-standby').isVisible(),false);
  const deadline=Date.now()+5000;
  while(!heldRoutes.length&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
  assert.equal(heldRoutes.length,1);
  holdMapLoad=false;
  await heldRoutes.shift().fulfill({contentType:'text/html',body:'<html><body>Google Maps new fixture</body></html>'});
  await page.waitForFunction(old=>document.querySelector('#googleMapFrame').getAttribute('src')!==old,oldSrc);
  assert.equal(await page.locator('.map-standby').count(),0);
  const after=new URL(await frame.getAttribute('src')).searchParams.get('q').split(',').map(Number);
  assert.ok(after[1]<before[1]-.005,'single-finger drag should move west');
  assert.ok(after[0]>before[0],'downward drag should move north');
  assert.deepEqual(await read(),old);
  assert.equal(await surface.isVisible(),true);
  await cdp.detach();
  console.log(version+': mobile touch gesture, no toggle/label, buffered frame and saved data passed');

  if(version==='main')await page.locator('#pinEntry').click();
  await page.locator('#mapMode').click();
  assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('t'),'m');
  await page.locator('#mapMode').click();
  assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('t'),'k');
  if(version==='main')await page.locator('#pinEntry').click();
  await page.locator('#pinLink').fill(url);
  await page.locator('#pinImport').click();
  await page.waitForFunction(()=>document.querySelector('#pinStatus').textContent.includes('登録完了'));
  let entries=await read();assert.equal(entries.length,2);assert.deepEqual(entries[0],old[0]);assert.equal(entries[1].name,'株式会社テスト');assert.deepEqual(entries[1].p,[43.123,141.456]);assert.equal(entries[1].address,'札幌市');assert.equal(entries[1].link,url);assert.equal(new URL(await frame.getAttribute('src')).searchParams.get('q'),'43.123,141.456');
  assert.match(await page.locator('#queue').textContent(),/株式会社テスト/);
  await page.locator('#pinLink').fill(url);await page.locator('#pinImport').click();await page.waitForFunction(()=>document.querySelector('#pinStatus').textContent.includes('登録完了'));assert.equal((await read()).length,2);
  await page.locator('#pinLink').fill(short);await page.locator('#pinImport').click();await page.waitForFunction(()=>document.querySelector('#pinStatus').textContent.includes('未接続'));assert.equal((await read()).length,2);assert.equal(await page.locator('#pinOpen').isVisible(),true);
  await page.locator('#pinLink').fill('不正な地点 https://evil.example/maps?query=43,141');await page.locator('#pinImport').click();await page.waitForFunction(()=>document.querySelector('#pinStatus').textContent.includes('登録できません'));assert.equal((await read()).length,2);
  await page.reload();assert.equal((await read()).length,2);assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-history-v1'))),history);
  await page.goto(base+'/'+version+'?'+new URLSearchParams({share_text:'共有会社\n〒001-0001 北海道札幌市\n43.2,141.2\n'+short}));
  await page.waitForFunction(()=>!document.querySelector('#shareRegister').disabled);
  assert.equal(await page.locator('#name').inputValue(),'共有会社');assert.equal(await page.locator('#coord').inputValue(),'43.2,141.2');
  await page.locator('#shareRegister').click();assert.equal((await read()).length,3);
  assert.equal((await read())[2].address,'〒001-0001 北海道札幌市');
  assert.equal(await page.locator('body').getAttribute('data-view'),'nav');
  assert.deepEqual(unexpected,[]);
  // mock the authorized resolver's response, not a live short-link test
  await ctx.route('**/resolver-config.json',r=>r.fulfill({json:{endpoint:'https://resolver.test/lookup'}}));
  await ctx.route('https://resolver.test/**',r=>r.fulfill({json:{coordinates:[43.5,141.6],name:'短縮リンク試験会社',address:'北海道札幌市'}}));
  await page.goto(base+'/'+version);
  await page.locator('[data-tab=map]').evaluate(b=>b.click());if(version==='main')await page.locator('#pinEntry').click();
  await page.locator('#pinLink').fill(short);
  await page.locator('#pinImport').click();await page.waitForFunction(()=>document.querySelector('#pinStatus').textContent.includes('登録完了'));
  assert.equal((await read())[3].name,'短縮リンク試験会社');assert.deepEqual((await read())[3].p,[43.5,141.6]);
  assert.deepEqual(unexpected,[]);console.log(version+': PASS (direct pin, exact coordinates, duplicate prevention, missing resolver, non-Google rejection, reload, history preservation, share-text registration, mocked resolver)');
  // Official Maps integration: stub ONLY the external Maps JS API.
  await ctx.route('https://maps.googleapis.com/maps/api/js?**',r=>r.fulfill({contentType:'application/javascript',body:`
     window.nativeMapInstances=[];window.nativePolylines=[];window.nativeTrafficLayers=[];
     class MockMap{
       constructor(el,options){this.el=el;this.options=options;this.center=options.center;this.zoom=options.zoom;this.type=options.mapTypeId;this.listeners={};window.nativeMapInstances.push(this);
         setTimeout(()=>this.fire('tilesloaded'),30);}
       addListener(n,cb){(this.listeners[n]||=[]).push(cb);return {remove(){}}}
       fire(n){(this.listeners[n]||[]).forEach(f=>f())}
       getCenter(){return {lat:()=>this.center.lat,lng:()=>this.center.lng}}
       setCenter(c){this.center=c;this.fire('idle')}
       getZoom(){return this.zoom}
       setZoom(z){this.zoom=z;this.fire('idle')}
       getMapTypeId(){return this.type}
       getRenderingType(){return 'VECTOR'}
       setHeading(h){this.heading=h}
       setTilt(t){this.tilt=t}
       setMapTypeId(t){this.type=t;this.fire('maptypeid_changed');this.fire('idle')}
     }
     window.google={maps:{Map:MockMap,TrafficLayer:class{constructor(){this.map=null;window.nativeTrafficLayers.push(this)}setMap(m){this.map=m}},Marker:class{constructor(o){this.position=o.position}setPosition(p){this.position=p}},Polyline:class{constructor(o){this.options=o;this.map=o.map;window.nativePolylines.push(this)}setMap(m){this.map=m}},OverlayView:class{setMap(m){this.map=m}getProjection(){return {fromContainerPixelToLatLng(){return{lat:()=>43.31111,lng:()=>141.41111}}}}},Point:class{constructor(x,y){this.x=x;this.y=y}},event:{clearInstanceListeners(){}}}};
     window.naviGoogleNativeReady();
  `}));
  const savedBefore=await read(),iframeBefore=await frame.getAttribute('src');
  await page.locator('#googleApiSetup summary').click();
  await page.locator('#googleApiKey').fill('AIza'+'a'.repeat(35));
  await page.locator('#googleApiEnable').click();
  assert.match(await page.locator('#googleApiStatus').textContent(),/確認してから/);
  assert.equal(await page.evaluate(()=>window.nativeMapInstances?.length||0),0);
  await page.locator('#googleApiApproved').check();
  await page.locator('#googleApiEnable').click();
  await page.waitForFunction(()=>document.querySelector('#googleApiStatus').textContent.includes('接続済み'));
  assert.equal(await page.locator('#googleMapNative').isVisible(),true);
  assert.equal(await frame.isVisible(),false);
  assert.equal(await surface.isVisible(),false);
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].options.gestureHandling),'greedy');
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].options.renderingType),'VECTOR');
  assert.equal(await page.locator('#heading').isEnabled(),true);
  await page.evaluate(()=>showPosition({coords:{latitude:43.06,longitude:141.35,accuracy:5,heading:123,speed:8}}));
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].heading),123);
  await page.locator('#heading').evaluate(b=>b.click());
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].heading),0);
  await page.locator('#heading').evaluate(b=>b.click());
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].heading),123);
  assert.equal(await page.evaluate(()=>window.nativeMapInstances[0].tilt),0);
  await page.evaluate(()=>{
    plan=[{name:'テストルート',shape:[[43.1,141.1],[43.2,141.2]],length:2,time:120,steps:[],highway:false,toll:false}];
    planStart=Date.now();renderPlanSummary();
  });
  assert.equal(await page.evaluate(()=>window.nativePolylines.filter(x=>x.map).length),1);
  assert.deepEqual(await page.evaluate(()=>window.nativePolylines.at(-1).options.path),[{lat:43.1,lng:141.1},{lat:43.2,lng:141.2}]);
  await page.evaluate(()=>invalidate());
  assert.equal(await page.evaluate(()=>window.nativePolylines.filter(x=>x.map).length),0);
  await page.evaluate(()=>{plan=[{name:'高速試験',shape:[[43.1,141.1],[43.2,141.2]],length:2,time:120,steps:[],highway:true,toll:false}];planStart=Date.now();renderPlanSummary()});
  assert.equal(await page.evaluate(()=>window.nativeTrafficLayers.filter(x=>x.map).length),1);
  await page.locator('#trafficLayerToggle').evaluate(b=>b.click());assert.equal(await page.evaluate(()=>window.nativeTrafficLayers.filter(x=>x.map).length),0);
  await page.locator('#trafficLayerToggle').evaluate(b=>b.click());assert.equal(await page.evaluate(()=>window.nativeTrafficLayers.filter(x=>x.map).length),1);
  await page.evaluate(()=>invalidate());assert.equal(await page.evaluate(()=>window.nativeTrafficLayers.filter(x=>x.map).length),0);
  const nativeHost=page.locator('#googleMapNative');
  await nativeHost.scrollIntoViewIfNeeded();
  const nativeBox=await nativeHost.boundingBox();const session=await ctx.newCDPSession(page);
  const px=Math.round(nativeBox.x+nativeBox.width*.4),py=Math.round(nativeBox.y+nativeBox.height*.4);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:px,y:py}]});
  await page.waitForFunction(()=>document.querySelector('#coord').value==='43.3111100,141.4111100');
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await session.detach();
  assert.deepEqual(await read(),savedBefore,'long press must not save until user confirms');
  console.log(version+': heading-up, route overlay, long-press coordinate selection without automatic registration PASS');

  await page.locator('#mapPanZoomIn').click();
  await page.locator('#mapMode').evaluate(b=>b.click());
  await page.evaluate(()=>{const m=window.nativeMapInstances[0];m.fire('dragstart');m.setCenter({lat:43.7,lng:141.7})});
  assert.match(await page.locator('#googleMapOpen').getAttribute('href'),/43.7%2C141.7/);
  assert.equal(await page.evaluate(()=>window.nativeMapInstances.length),1);
  assert.equal(await frame.getAttribute('src'),iframeBefore);
  assert.deepEqual(await read(),savedBefore);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-history-v1'))),history);
  assert.deepEqual(unexpected,[]);
  console.log(version+': mocked official Maps greedy gestures, one instance reused and preserved data PASS');
  await page.evaluate(()=>{const today=new Date().toISOString().slice(0,10);localStorage.setItem('navi-google-map-loads-v1',JSON.stringify({month:today.slice(0,7),days:{[today]:90}}))});
  await page.reload();
  await page.locator('[data-tab=map]').evaluate(b=>b.click());
  await page.waitForFunction(()=>document.querySelector('#googleApiStatus').textContent.includes('上限に達しました'));
  assert.equal(await page.evaluate(()=>window.nativeMapInstances?.length||0),0);
  assert.equal(await frame.isVisible(),true);
  assert.deepEqual(await read(),savedBefore);
  assert.deepEqual(unexpected,[]);
  console.log(version+': local daily cap blocks map load before any official API call PASS');
  await page.evaluate(()=>{const today=new Date().toISOString().slice(0,10);localStorage.setItem('navi-google-map-loads-v1',JSON.stringify({month:today.slice(0,7),days:{previous:3000}}))});
  await page.reload();
  await page.locator('[data-tab=map]').evaluate(b=>b.click());
  await page.waitForFunction(()=>document.querySelector('#googleApiStatus').textContent.includes('上限に達しました'));
  assert.equal(await page.evaluate(()=>window.nativeMapInstances?.length||0),0);
  assert.equal(await frame.isVisible(),true);
  await page.evaluate(()=>localStorage.removeItem('navi-google-map-loads-v1'));
  await page.reload();
  await page.locator('[data-tab=map]').evaluate(b=>b.click());
  await page.waitForFunction(()=>document.querySelector('#googleApiStatus').textContent.includes('接続済み'));
  await page.evaluate(()=>window.gm_authFailure());
  assert.equal(await frame.isVisible(),true);
  assert.equal(await page.locator('#googleMapNative').isVisible(),false);
  assert.equal(await page.locator('#mapPanSurface').isVisible(),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('navi-google-map-api-key-v1')),null);
  assert.deepEqual(await read(),savedBefore);
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-history-v1'))),history);
  assert.deepEqual(unexpected,[]);
  console.log(version+': monthly cap and authentication failure safely return to original map, data intact PASS');
  // Requested specification regressions. Run only after all existing assertions.
  await page.evaluate(()=>{places=[{id:'one',name:'北工事',p:[43,141],region:'札幌市',reading:'きた',category:'現場',color:'#aa0000',memo:'旧メモ'},{id:'two',name:'ABC商事',p:[43.1,141.1],region:'帯広市',category:'取引先',color:'#00aa00'},{id:'three',name:'無分類',p:[43.2,141.2]}];save();queue=[];render();document.querySelector('[data-tab=places]').click();document.querySelector('#placeFilters').open=true});
  assert.equal(await page.locator('#placeCount').textContent(),'3 / 3 件');
  await page.locator('#categoryFilter').selectOption('現場');
  assert.equal(await page.locator('#placeCount').textContent(),'1 / 3 件');
  assert.match(await page.locator('#places').textContent(),/北工事/);
  await page.locator('#categoryFilter').selectOption('');
  await page.locator('#regionFilter').selectOption('帯広市');
  assert.match(await page.locator('#places').textContent(),/ABC商事/);
  await page.locator('#regionFilter').selectOption('');
  for(const [tab,name] of [['か','北工事'],['ABC','ABC商事'],['その他','無分類']]){await page.locator('#kanaTabs').getByRole('button',{name:tab,exact:true}).click();assert.equal(await page.locator('#placeCount').textContent(),'1 / 3 件');assert.match(await page.locator('#places').textContent(),new RegExp(name))}
  await page.locator('#kanaTabs').getByRole('button',{name:'すべて'}).click();
  await page.locator('#places>div').filter({hasText:'北工事'}).getByRole('button',{name:'編集'}).click();
  await page.locator('#editMemo').fill('更新メモ');await page.locator('#editCategory').selectOption('協力会社');await page.locator('#editAddress').fill('札幌市の試験住所');
  await page.locator('#editPlaceForm').getByRole('button',{name:'保存',exact:true}).click();
  let edited=(await read()).find(x=>x.id==='one');assert.equal(edited.memo,'更新メモ');assert.equal(edited.category,'協力会社');assert.equal(edited.address,'札幌市の試験住所');assert.equal(edited.reading,'きた');assert.equal(edited.color,'#aa0000');
  await page.locator('#places>div').filter({hasText:'北工事'}).getByRole('button',{name:'編集'}).click();await page.locator('#editName').fill('取消テスト');await page.locator('#editCancel').click();assert.equal((await read()).find(x=>x.id==='one').name,'北工事');
  await page.evaluate(()=>{document.querySelector('[data-tab=map]').click();if(document.querySelector('#mapMore'))document.querySelector('#mapMore').open=true;document.querySelector('#placeFields').open=true});
  await page.locator('#name').fill('新登録');await page.locator('#coord').fill('43.5,141.5');await page.locator('#placeReading').fill('しんとうろく');await page.locator('#placeCategory').selectOption('資材置場');await page.locator('#placeRegion').fill('北広島市');await page.locator('#placeMemo').fill('メモ');await page.locator('#add').click();
  const added=(await read()).find(p=>p.name==='新登録');assert.equal(added.category,'資材置場');assert.equal(added.reading,'しんとうろく');assert.equal(added.region,'北広島市');assert.equal(added.memo,'メモ');
  let data=await page.evaluate(()=>backupData());assert.equal(data.version,2);assert.ok(data.savedPlaces.some(x=>x.name==='新登録'));assert.deepEqual(data.history,history);
  await page.locator('#file').setInputFiles({name:'restore.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({version:2,savedPlaces:[],history:[{name:'復元履歴',at:'2026-12-31T00:00:00Z'}]}))});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('lroute-history-v1')).some(x=>x.name==='復元履歴'));assert.ok((await page.evaluate(()=>JSON.parse(localStorage.getItem('lroute-history-v1')))).some(x=>x.name==='既存履歴'));
  const sim=await page.evaluate(async()=>{const oldRoute=route,oldTimeout=window.setTimeout;route=async(a,b,allow,departure)=>({shape:[[a[0],a[1]],[b[0],b[1]]],steps:[],length:1,time:60,highway:allow,toll:false,departure});window.setTimeout=(f,ms,...args)=>oldTimeout(f,ms===1100?0:ms,...args);try{const pts=Array.from({length:7},(_,i)=>({id:'test'+i,name:'試験'+i,p:[43+i*.01,141+i*.01]}));const result=await approximateOrder([42.99,140.99],pts,revision,false);return {order:result.order,departures:result.result.map(x=>x.departure)}}finally{route=oldRoute;window.setTimeout=oldTimeout}});
  assert.equal(new Set(sim.order).size,7);assert.equal(sim.departures[0],false);assert.ok(sim.departures.slice(1).every(Boolean));
  await page.evaluate(()=>{plan=[{name:'仮の経路',length:10,time:600,shape:[[43,141],[43,141.1]],steps:[{instruction:'左折',street_names:['試験道路']}],highway:true,toll:false}];planStart=Date.now();renderPlanSummary();showRemaining({coords:{latitude:43,longitude:141.05,accuracy:5}})});
  assert.equal(await page.locator('#trafficWarning').getAttribute('hidden'),null);assert.match(await page.locator('#steps').textContent(),/試験道路/);assert.match(await page.locator('#remainingSummary').textContent(),/5\.0 km/);
  assert.deepEqual(unexpected,[]);console.log(version+': category, region, kana, edit/cancel, registration metadata, history backup, 7-stop approximate order, highway warning and remaining summary PASS');
  let nameCalls=0,unavailable=false;
  await ctx.route('**/junction-data/manifest.json',r=>r.fulfill({json:{format:1,license:'ODbL-1.0',snapshot:'2026-12-31T00:00:00Z',count:3,tiles:{'43_141':3}}}));
  await ctx.route('**/junction-data/43_141.json?**',async r=>{nameCalls++;if(unavailable){await r.fulfill({status:503,body:'unavailable'});return}await r.fulfill({json:[[43.061234,141.350123,'試験信号','信号'],[43.061234,141.351023,'別交差点A','交差点'],[43.061234,141.351024,'別交差点B','交差点']]})});
  assert.deepEqual((await page.evaluate(()=>junctionTileKeys({lat:43.00001,lon:141.00001}))).sort(),['42_140','42_141','43_140','43_141']);
  const makePlan=()=>page.evaluate(()=>{plan=[{name:'交差点試験',length:1,time:60,shape:[[43.0601,141.350123],[43.061234,141.350123],[43.061234,141.351023],[43.063,141.352]],steps:[{instruction:'左折',begin_shape_index:1},{instruction:'右折',begin_shape_index:2}],highway:true,toll:false}];planStart=Date.now();renderPlanSummary()});
  await makePlan();await page.evaluate(()=>loadJunctionNames(plan));assert.equal(nameCalls,1);assert.match(await page.locator('#steps').textContent(),/信号名：試験信号/);assert.doesNotMatch(await page.locator('#steps').textContent(),/別交差点|無関係の店舗/);assert.match(await page.locator('#junctionStatus').textContent(),/1 \/ 2 箇所/);
  await page.evaluate(()=>loadJunctionNames(plan));assert.equal(nameCalls,1,'cached local public tile must not repeat');
  unavailable=true;await page.evaluate(()=>intersectionCache.clear());await makePlan();await page.evaluate(()=>loadJunctionNames(plan));assert.equal(nameCalls,2);assert.match(await page.locator('#junctionStatus').textContent(),/取得できません/);assert.doesNotMatch(await page.locator('#steps').textContent(),/試験信号/);assert.equal(await page.locator('#trafficWarning').getAttribute('hidden'),null);
  assert.equal(await page.evaluate(()=>reportedClosure({incidents:[{road_closed:true}]})),true);assert.equal(await page.evaluate(()=>reportedClosure({incidents:[{type:'road_closure'}]})),true);assert.equal(await page.evaluate(()=>reportedClosure({incidents:[]})),false);
  await ctx.route('https://valhalla1.openstreetmap.de/route?**',r=>r.fulfill({json:{trip:{incidents:[{road_closed:true}],legs:[{}]}}}));
  await assert.rejects(page.evaluate(()=>routeCandidate([43,141],[43.1,141.1],null,true)),/通行止め情報のある経路は使用できません/);
  assert.deepEqual(unexpected,[]);console.log(version+': named signal lookup, ambiguous name rejection, local static tiles, boundary, cache, unavailable tile, live-traffic layer toggle and closure flag PASS');

  // Traffic information is optional; no outbound call before consent.
  let closureCalls=0,apiMode='near';
  const key='FixtureTomTomFreeKey1234567890';
  const near={type:'Feature',properties:{id:'near',iconCategory:'roadClosed',timeValidity:'present',startTime:null,endTime:null,roadNumbers:['E試験'],from:'試験入口',to:'試験出口'},geometry:{type:'LineString',coordinates:[[141.350123,43.0601],[141.350123,43.061234]]}};
  const far={...near,properties:{...near.properties,id:'far',roadNumbers:['無関係道路'],from:'離れた入口'},geometry:{type:'LineString',coordinates:[[141.5,43.3],[141.5,43.4]]}};
  await ctx.route('https://api.tomtom.com/maps/orbis/traffic/incidents/details?**',async r=>{
   const headers={'access-control-allow-origin':'*','access-control-allow-headers':'tomtom-api-key,attributes','access-control-allow-methods':'GET,OPTIONS'};
   if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
   closureCalls++;const u=new URL(r.request().url());assert.equal(u.searchParams.get('iconCategories'),'roadClosed');assert.equal(u.searchParams.get('timeValidity'),'present');assert.equal(u.searchParams.has('key'),false);assert.equal(r.request().headers()['tomtom-api-key'],key);assert.match(u.searchParams.get('bbox'),/^-?\d+\.\d{2},-?\d+\.\d{2},-?\d+\.\d{2},-?\d+\.\d{2}$/);
   if(apiMode==='error')return r.fulfill({status:503,headers,body:'unavailable'});
   if(apiMode==='limit')return r.fulfill({status:429,headers,body:'limit'});
   return r.fulfill({headers,json:{incidents:apiMode==='near'?[near,far]:[]}});
  });
  await page.evaluate(()=>checkClosures(plan));assert.equal(closureCalls,0);assert.match(await page.locator('#steps').textContent(),/最新通行止め未確認/);
  const savedTrafficBefore=await read();await page.evaluate(()=>{document.querySelector('[data-tab=nav]').click();document.querySelector('#closureSetup').open=true});
  await page.locator('#closureApiKey').fill(key);await page.locator('#closureEnable').click();assert.equal(closureCalls,0);
  await page.locator('#closureApproved').check();await page.locator('#closureEnable').click();
  await page.waitForFunction(()=>document.querySelector('#steps').textContent.includes('区間付近に通行止め報告'));
  assert.equal(closureCalls,2);assert.match(await page.locator('#steps').textContent(),/E試験/);assert.doesNotMatch(await page.locator('#steps').textContent(),/無関係道路/);assert.match(await page.locator('#steps').textContent(),/方向は要確認/);
  assert.equal(await page.evaluate(()=>localStorage.getItem('navi-tomtom-freemium-key-v1')),key);
  apiMode='empty';await page.evaluate(()=>checkClosures(plan));assert.equal(closureCalls,3);assert.match(await page.locator('#steps').textContent(),/報告なし（取得時点・通行可の保証なし）/);
  apiMode='error';await page.evaluate(()=>checkClosures(plan));assert.equal(closureCalls,4);assert.match(await page.locator('#steps').textContent(),/未確認/);assert.doesNotMatch(await page.locator('#steps').textContent(),/報告なし/);
  apiMode='limit';await page.evaluate(()=>checkClosures(plan));assert.equal(closureCalls,5);await page.evaluate(()=>checkClosures(plan));assert.equal(closureCalls,5);
  await page.locator('#closureDisable').click();assert.equal(await page.evaluate(()=>localStorage.getItem('navi-tomtom-freemium-key-v1')),null);assert.match(await page.locator('#steps').textContent(),/最新通行止め未確認/);
  assert.deepEqual(await read(),savedTrafficBefore);assert.deepEqual(unexpected,[]);console.log(version+': optional closure API consent, rounded area, proximity, no false clearance, limit stop and saved data PASS');
  await ctx.close();
 }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exit(1)})





