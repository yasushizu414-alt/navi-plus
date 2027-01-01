const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
for(const file of (fs.existsSync('ready/index.html')?['ready/index.html','ready/location-save-ui.html']:['traffic-index.html','traffic-location.html'])){
 const s=fs.readFileSync(file,'utf8'),start=s.indexOf('// Optional standalone traffic reference;'),end=s.indexOf('function roadWarning(){',start);
 assert.ok(start>=0&&end>start);
 const nodes=new Map(),store=new Map(),calls=[];let response=200;
 const $=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',checked:false,querySelectorAll:()=>[]});return nodes.get(id)};
 const ctx=vm.createContext({console,AbortController,AbortSignal,URL,setTimeout,clearTimeout,$,localStorage:{getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},fetch:async(url,opts)=>{calls.push({url:String(url),opts});return {status:response,ok:response===200,json:async()=>({incidents:[]})}}});
 vm.runInContext('let plan=[],watch=null;'+s.slice(start,end)+';globalThis.test={closureCells,closureBox,closureNear,closureParse,reserveClosureRequest,closureFetch,closureLabel,closureNeeded};',ctx);
 const t=ctx.test,shape=[[43.061,141.35],[43.061,141.36]];
 assert.deepEqual(Array.from(t.closureCells(shape)),['86_282']);
 const boundary=Array.from(t.closureCells([[43.001,141.001],[42.999,140.999]])).sort();
 assert.deepEqual(boundary,['85_281','85_282','86_281','86_282']);
 assert.equal(t.closureBox('86_282'),'140.99,42.99,141.51,43.51');
 const make=(name,coords,type='LineString',category='roadClosed')=>({type:'Feature',properties:{id:name,iconCategory:category,timeValidity:'present',startTime:null,endTime:null,roadNumbers:[name]},geometry:{type,coordinates:coords}});
 const near=make('高速試験',[[141.351,43.061],[141.359,43.061]]),far=make('別道路',[[141.351,43.071],[141.359,43.071]]),point=make('点',[141.355,43.061],'Point'),lane=make('車線規制',[[141.351,43.061],[141.359,43.061]],'LineString','laneClosed');
 const parsed=t.closureParse({incidents:[near,far,point,lane]});
 assert.equal(parsed.entries.length,3);assert.equal(parsed.incomplete,false);
 assert.equal(t.closureNear(shape,parsed.entries[0]),true);assert.equal(t.closureNear(shape,parsed.entries[1]),false);assert.equal(t.closureNear(shape,parsed.entries[2]),true);
 const cross=t.closureParse({incidents:[make('cross',[[141.355,43.06],[141.355,43.062]])]}).entries[0];assert.equal(t.closureNear(shape,cross),true);
 assert.equal(t.closureParse({incidents:[{properties:{iconCategory:'roadClosed',timeValidity:'present'},geometry:{type:'LineString',coordinates:[]}}]}).incomplete,true);
 assert.equal(t.closureParse({incidents:[{...near,properties:{...near.properties,timeValidity:'future'}}]}).entries.length,0);
 assert.throws(()=>t.closureParse({}),/形式/);
 assert.equal(t.closureLabel({highway:true,toll:false}),' / 最新通行止め未確認');assert.equal(t.closureLabel({highway:false,toll:false}),'');
 const ctl=new AbortController();await t.closureFetch('fixture-key-1234567890','86_282',ctl.signal);assert.equal(calls.length,1);
 assert.ok(!calls[0].url.includes('fixture-key'));assert.equal(calls[0].opts.headers['TomTom-Api-Key'],'fixture-key-1234567890');assert.equal(new URL(calls[0].url).searchParams.get('bbox'),'140.99,42.99,141.51,43.51');
 const day=new Date().toISOString().slice(0,10),quota='navi-tomtom-freemium-requests-v1';store.set(quota,JSON.stringify({month:day.slice(0,7),days:{[day]:60}}));await assert.rejects(t.closureFetch('fixture-key-1234567890','86_282',ctl.signal),/上限/);assert.equal(calls.length,1);
 store.set(quota,JSON.stringify({month:day.slice(0,7),days:{past:1800}}));await assert.rejects(t.closureFetch('fixture-key-1234567890','86_282',ctl.signal),/上限/);assert.equal(calls.length,1);
 store.delete(quota);response=429;await assert.rejects(t.closureFetch('fixture-key-1234567890','86_282',ctl.signal),/TomTom無料枠/);assert.equal(calls.length,2);await assert.rejects(t.closureFetch('fixture-key-1234567890','86_282',ctl.signal),/停止中/);assert.equal(calls.length,2);
 console.log(file,'cell boundary, proximity, malformed/future/line/point, request security, day/month cap and 429 stop PASS');
}
})().catch(e=>{console.error(e);process.exit(1)})
